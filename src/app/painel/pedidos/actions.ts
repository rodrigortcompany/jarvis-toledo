'use server'

// Server actions do módulo PEDIDOS — PLANO §1.3 (PEDIDO), §2.4 (gate de
// pagamento), §3.4 (motor de validação) e §3.8 (importador ponte).
// Regras: exigirPapel no topo; auditar() em toda mutação; transição de status
// via registrarEventoStatus + domain/status; override sempre com motivo.

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { extractText } from 'unpdf'
import { AcessoNegado, auditar, contextoAlcada, db, exigirPapel, registrarEventoStatus } from '@/lib/data'
import {
  dataERPParaISO,
  gerarOrdensProducao,
  inserirPedidoCompleto,
  prepararItens,
} from '@/app/painel/pedidos/shared'
import { somaPagamentos, statusPagamento, saldoAReceber, liberaComORecebimento } from '@/domain/pagamento'
import { dispararNotificacao } from '@/app/painel/notificacoes/enviar'
import { rotuloDocumento } from '@/domain/numeracao'
import { podeLiberarProducao } from '@/domain/fechamento-venda'
import { etapaAoOrcar, type EtapaFunil } from '@/domain/crm'
import { bloqueiaLiberacao, decidirAprovacao, podeAprovarDesconto } from '@/domain/aprovacao-desconto'
import { normalizarForma, validarFormaEConta } from '@/domain/forma-pagamento'
import { AVISO_CARTAO_SEM_PAPEL, cartaoAceitaTabela } from '@/domain/taxa-cartao'
import { tabelaDe } from '@/domain/tabela-preco'
import { quantidadeDoItemDoPedido } from '@/domain/unidade-de-venda'
import { validarContatoMinimo } from '@/domain/contato-obrigatorio'
import { podeLancarNota, validarNotaFiscal, STATUS_DIGITACAO_MANUAL } from '@/domain/nota-fiscal'
import { num } from '@/app/painel/cadastros/shared'
import { diaSP } from '@/app/painel/estoque/apoio'
import type {
  EnderecoPayload,
  ImportacaoPayload,
  NovoPedidoPayload,
  ResultadoAcao,
} from '@/app/painel/pedidos/tipos'
import { usuarioAtual, type Perfil } from '@/lib/supabase/server'

const ROTA_LISTA = '/painel/pedidos'

function limpo(s: string | null | undefined): string | null {
  const t = String(s ?? '').trim()
  return t || null
}

function enderecoTemDados(e: EnderecoPayload | null): boolean {
  if (!e) return false
  return Boolean(limpo(e.logradouro) || limpo(e.cidade) || limpo(e.cep) || limpo(e.bairro))
}

async function inserirEndereco(cliente_id: string, e: EnderecoPayload): Promise<string | null> {
  const { data } = await db()
    .from('toledo_enderecos')
    .insert({
      cliente_id,
      logradouro: limpo(e.logradouro),
      numero: limpo(e.numero),
      bairro: limpo(e.bairro),
      cidade: limpo(e.cidade),
      uf: limpo(e.uf)?.toUpperCase() ?? null,
      cep: limpo(e.cep),
      geocode_status: 'PENDENTE',
    })
    .select('id')
    .maybeSingle()
  return (data?.id as string | undefined) ?? null
}

/**
 * Piso de preço (R$/metro) por produto, vindo do ORÇAMENTO do CRM.
 *
 * `toledo_negocio_produtos.preco_piso` é o snapshot que a cascata calculou pela
 * matriz na faixa de metragem daquele item. Reler do banco (em vez de aceitar
 * pela tela) é o que impede o vendedor de escolher o próprio mínimo.
 *
 * Pedido MANUAL sem negócio devolve mapa vazio: não existe orçamento de onde
 * tirar o piso, e inventar um seria pior que não ter. Quem segura esse caso é
 * a alçada de desconto da vendedora.
 *
 * Quando o mesmo produto aparece em mais de uma linha do orçamento, vence o
 * MAIOR piso — o mínimo mais protetor.
 */
async function pisosDoOrcamento(negocioId: string | null): Promise<Map<string, number>> {
  const mapa = new Map<string, number>()
  if (!negocioId) return mapa
  const { data } = await db()
    .from('toledo_negocio_produtos')
    .select('produto_id, preco_piso')
    .eq('negocio_id', negocioId)
  for (const r of (data ?? []) as { produto_id: string | null; preco_piso: number | string | null }[]) {
    if (!r.produto_id || r.preco_piso == null) continue
    const piso = Number(r.preco_piso)
    if (!Number.isFinite(piso) || piso <= 0) continue
    mapa.set(r.produto_id, Math.max(mapa.get(r.produto_id) ?? 0, piso))
  }
  return mapa
}

// ── Criar pedido MANUAL (PLANO 1.3 origem MANUAL) ───────────────────────────

export async function criarPedidoManual(payload: NovoPedidoPayload): Promise<ResultadoAcao> {
  let perfil: Perfil
  try {
    perfil = (await exigirPapel('pcp', 'financeiro', 'vendedor')).perfil
  } catch (e) {
    return { ok: false, erro: e instanceof AcessoNegado ? e.message : 'Sem permissão para criar orçamentos.' }
  }

  try {
    // Ponte CRM (idempotência): se veio de um negócio, ele precisa existir e
    // ainda NÃO ter virado pedido — senão confirmar 2x criaria pedido duplicado
    // e deixaria o primeiro órfão do funil. Leitura reaproveitada p/ o evento
    // de status + auditoria da transição VENDIDO ao final.
    let negocioEtapaAnterior: string | null = null
    let negocioDestinoEtapa: EtapaFunil | null = null
    if (payload.negocio_id) {
      const { data: neg } = await db()
        .from('toledo_negocios')
        .select('etapa, pedido_id, vendedor_id')
        .eq('id', payload.negocio_id)
        .maybeSingle()
      if (!neg) return { ok: false, erro: 'Negócio não encontrado.' }
      // CARTEIRA: vendedora não cria documento no negócio de outra. Toda mutação
      // de negócio em `crm/actions` já passa por esta checagem; este caminho
      // ficou de fora e permitia contornar o isolamento por outra porta.
      // A mensagem é a mesma de "não encontrado" de propósito — dizer "sem
      // permissão" confirmaria que o negócio existe.
      if (perfil.papel === 'vendedor' && neg.vendedor_id !== perfil.user_id) {
        return { ok: false, erro: 'Negócio não encontrado.' }
      }
      if (neg.pedido_id) {
        const { data: ped } = await db().from('toledo_pedidos').select('numero, criado_em, liberado_em').eq('id', neg.pedido_id).maybeSingle()
        return {
          ok: false,
          erro: ped?.numero != null ? `Este negócio já virou o ${rotuloDocumento(ped)}.` : 'Este negócio já virou um documento.',
        }
      }
      negocioEtapaAnterior = neg.etapa as string
      negocioDestinoEtapa = etapaAoOrcar(neg.etapa as EtapaFunil) ?? (neg.etapa as EtapaFunil)
    }

    // Cliente: existente ou cadastro rápido
    let cliente_id: string
    if ('id' in payload.cliente) {
      const { data } = await db().from('toledo_clientes').select('id').eq('id', payload.cliente.id).maybeSingle()
      if (!data) return { ok: false, erro: 'Cliente não encontrado.' }
      cliente_id = data.id
    } else {
      // CONTATO MÍNIMO (Rodrigo, 04/08/2026): "NOME, TELEFONE (WHATSAPP), CIDADE
      // são obrigatórios, até mesmo para Orçamento". Vale para o cadastro NOVO;
      // cliente já na carteira passa com o que está gravado.
      const vc = validarContatoMinimo({
        nome: payload.cliente.novo.nome,
        telefone: payload.cliente.novo.telefone,
        cidade: payload.endereco?.cidade,
      })
      if (!vc.ok) return { ok: false, erro: vc.erro }
      const nome = limpo(payload.cliente.novo.nome)!
      const telefone = vc.telefone
      const { data, error } = await db()
        .from('toledo_clientes')
        .insert({ nome, telefones: telefone ? [telefone] : [] })
        .select('id')
        .maybeSingle()
      if (error || !data) return { ok: false, erro: `Erro ao cadastrar cliente: ${error?.message ?? 'sem retorno'}` }
      cliente_id = data.id
      await auditar({ usuario_id: perfil.user_id, acao: 'cliente.criar', entidade: 'toledo_clientes', entidade_id: cliente_id, depois: { nome, origem: 'pedido_manual' } })
    }

    // Endereço de entrega (Fase 1: geocode fica PENDENTE; fila manual é Fase 2)
    let endereco_entrega_id: string | null = null
    if (!payload.cliente_retira && enderecoTemDados(payload.endereco)) {
      endereco_entrega_id = await inserirEndereco(cliente_id, payload.endereco!)
    }

    // PISO por produto, lido do ORÇAMENTO no banco — nunca do payload. O
    // preco_piso foi calculado pela matriz na faixa de metragem quando a
    // vendedora montou o orçamento; é ele que segura o preço aqui.
    const pisoPorProduto = await pisosDoOrcamento(payload.negocio_id ?? null)
    const prep = await prepararItens(payload.itens, [], await contextoAlcada(perfil), pisoPorProduto)
    if (!prep.ok) return { ok: false, erro: prep.erro }

    // DESCONTO ABAIXO DO MÍNIMO — não barra mais o orçamento: vira pedido de
    // aprovação para o Kaique/Jefferson e trava a LIBERAÇÃO (o ato que manda
    // produzir). Quem já tem alçada aprova no próprio salvamento.
    const decisao = decidirAprovacao(prep.estouros, podeAprovarDesconto(perfil))

    const previsao = payload.previsao_entrega && /^\d{4}-\d{2}-\d{2}$/.test(payload.previsao_entrega) ? payload.previsao_entrega : null

    const ins = await inserirPedidoCompleto({
      perfil,
      pedido: {
        cliente_id,
        endereco_entrega_id,
        cliente_retira: payload.cliente_retira,
        vendedor_id: perfil.user_id,
        origem: 'MANUAL',
        valor_frete: Number.isFinite(payload.valor_frete) ? payload.valor_frete : 0,
        previsao_entrega: previsao,
        observacoes: limpo(payload.observacoes),
      },
      itens: prep.itens,
      aprovacao: decisao,
    })
    if (!ins.ok) return ins

    // Ponte CRM → produção: fecha o funil (VENDIDO), vincula o pedido e deixa
    // rastro de status + auditoria (CONVENTIONS #2 — este é o fechamento
    // comercial; a transição de etapa não pode ficar sem evento/auditoria).
    if (payload.negocio_id) {
      // 🔴 NÃO REPONTA UM NEGÓCIO QUE JÁ TEM ORÇAMENTO PARA UM SEGUNDO
      // DOCUMENTO. Desde que o orçamento nasce junto com o primeiro produto
      // (11/08/2026), passar por aqui com um negócio já orçado criava um segundo
      // pedido e ORFANAVA o orçamento: o número que a vendedora mandou ao
      // cliente deixava de ser o documento da venda, e ninguém era avisado.
      //
      // Também pulava a forma de pagamento e a entrada, que o Ganho no funil
      // passou a exigir — a venda entrava na produção sem ninguém ter dito como
      // o cliente paga.
      const { data: jaTem } = await db().from('toledo_negocios').select('pedido_id').eq('id', payload.negocio_id).maybeSingle()
      if (jaTem?.pedido_id && jaTem.pedido_id !== ins.id) {
        return {
          ok: false,
          erro: 'Este negócio já tem orçamento. Marque Ganho no funil (informando pagamento e entrada) em vez de gerar um segundo documento.',
        }
      }
      // 🔴 ESTE CAMINHO CRIA ORÇAMENTO, NÃO VENDA GANHA.
      //
      // Ele marcava `etapa: 'VENDIDO'` com `ganho_em`, pulando a forma de
      // pagamento e a entrada que o Ganho passou a exigir (11/08/2026) — dois
      // jeitos de ganhar uma venda, um deles sem registrar como o cliente paga.
      // E o documento que nasce aqui tem `liberado_em` nulo: é orçamento por
      // definição. Marcar a venda como ganha porque o papel foi emitido é
      // adiantar um fato que ainda não aconteceu.
      //
      // Agora há UM caminho para ganhar: o Ganho no funil, com os dados.
      const destinoEtapa = negocioDestinoEtapa ?? 'ORCAMENTO'
      await db()
        .from('toledo_negocios')
        .update({ pedido_id: ins.id, etapa: destinoEtapa, atualizado_em: new Date().toISOString() })
        .eq('id', payload.negocio_id)
      await registrarEventoStatus({
        entidade: 'negocio',
        entidade_id: payload.negocio_id,
        de: negocioEtapaAnterior,
        para: destinoEtapa,
        usuario_id: perfil.user_id,
      })
      await auditar({
        usuario_id: perfil.user_id,
        acao: 'negocio.vendido',
        entidade: 'negocio',
        entidade_id: payload.negocio_id,
        antes: { etapa: negocioEtapaAnterior },
        depois: { etapa: 'VENDIDO', pedido_id: ins.id },
      })
      await db().from('toledo_atividades_crm').insert({
        negocio_id: payload.negocio_id,
        tipo: 'ORCAMENTO_ENVIADO',
        texto: `Venda confirmada — Orçamento Nº ${ins.numero} gerado (vira pedido na liberação do financeiro).`,
        usuario_id: perfil.user_id,
      })
      revalidatePath('/painel/crm')
      revalidatePath(`/painel/crm/${payload.negocio_id}`)
    } else {
      // ORÇAMENTO AVULSO ENTRA NO FUNIL (Rodrigo, 04/08/2026: "todo orçamento
      // criado deve criar um LEAD novo em Funil de Vendas automático").
      //
      // Nasce na etapa ORCAMENTO, não em LEAD: o orçamento JÁ existe, então
      // colocá-lo em "Novo lead" faria a vendedora refazer um caminho que já
      // andou — e o funil mentiria sobre onde a negociação está.
      //
      // Best-effort: o orçamento já foi gravado. Se o funil falhar, o documento
      // não pode ser perdido por causa disso.
      try {
        const { data: neg } = await db()
          .from('toledo_negocios')
          .insert({
            cliente_id,
            vendedor_id: perfil.user_id,
            etapa: 'ORCAMENTO',
            tipo_funil: 'NOVO',
            origem: 'Orçamento direto',
            cidade: limpo(payload.endereco?.cidade ?? null),
            pedido_id: ins.id,
            valor_estimado: prep.itens.reduce((a, i) => a + i.valor, 0),
          })
          .select('id')
          .maybeSingle()
        if (neg?.id) {
          await db().from('toledo_atividades_crm').insert({
            negocio_id: neg.id,
            tipo: 'ORCAMENTO_ENVIADO',
            texto: `Lead aberto automaticamente pelo ${rotuloDocumento({ numero: ins.numero, criado_em: new Date().toISOString(), liberado_em: null })}.`,
            usuario_id: perfil.user_id,
          })
          revalidatePath('/painel/crm')
        }
      } catch {
        // funil é consequência, não requisito: o orçamento está salvo.
      }
    }

    revalidatePath(ROTA_LISTA)
    revalidatePath('/painel/orcamentos')
    return { ok: true, id: ins.id }
  } catch {
    return { ok: false, erro: 'Erro inesperado ao criar o pedido. Tente novamente.' }
  }
}

// ── Importador PONTE (PLANO 3.8): extração de texto + confirmação ───────────

/** Extrai o texto do PDF do ERP (unpdf) — o parse roda no client (domain puro). */
export async function extrairTextoPdf(formData: FormData): Promise<{ ok: true; texto: string } | { ok: false; erro: string }> {
  try {
    await exigirPapel('pcp', 'financeiro')
  } catch {
    return { ok: false, erro: 'Sem permissão para importar pedidos.' }
  }
  try {
    const arquivo = formData.get('arquivo')
    if (!(arquivo instanceof File) || arquivo.size === 0) return { ok: false, erro: 'Escolha o arquivo PDF do pedido de venda.' }
    if (arquivo.size > 10 * 1024 * 1024) return { ok: false, erro: 'PDF muito grande (máximo 10 MB).' }
    const buf = new Uint8Array(await arquivo.arrayBuffer())
    const { text } = await extractText(buf, { mergePages: true })
    const texto = String(text ?? '').trim()
    if (!texto) return { ok: false, erro: 'Não foi possível ler texto deste PDF (pode ser digitalizado/imagem). Cole o texto manualmente.' }
    return { ok: true, texto }
  } catch {
    return { ok: false, erro: 'Falha ao extrair o texto do PDF. Confira o arquivo ou cole o texto manualmente.' }
  }
}

/** Confirma o preview editado → cria PEDIDO com origem IMPORTADO_PDF. */
export async function importarPedido(payload: ImportacaoPayload): Promise<ResultadoAcao> {
  let perfil: Perfil
  try {
    perfil = (await exigirPapel('pcp', 'financeiro')).perfil
  } catch (e) {
    return { ok: false, erro: e instanceof AcessoNegado ? e.message : 'Sem permissão para importar pedidos.' }
  }

  try {
    const nome = limpo(payload.cliente.nome)
    if (!nome) return { ok: false, erro: 'Informe o nome do cliente.' }
    const telefone = limpo(payload.cliente.telefone)

    // Dedupe por telefone (carteira — PLANO 2.2); sem telefone, cria novo
    let cliente_id: string | null = null
    if (telefone) {
      const { data } = await db().from('toledo_clientes').select('id').contains('telefones', [telefone]).limit(1).maybeSingle()
      cliente_id = (data?.id as string | undefined) ?? null
    }
    if (!cliente_id) {
      const { data, error } = await db()
        .from('toledo_clientes')
        .insert({ nome, cpf_cnpj: limpo(payload.cliente.cpf_cnpj), telefones: telefone ? [telefone] : [] })
        .select('id')
        .maybeSingle()
      if (error || !data) return { ok: false, erro: `Erro ao cadastrar cliente: ${error?.message ?? 'sem retorno'}` }
      cliente_id = data.id
      await auditar({ usuario_id: perfil.user_id, acao: 'cliente.criar', entidade: 'toledo_clientes', entidade_id: cliente_id, depois: { nome, origem: 'importador_pdf' } })
    }

    let endereco_entrega_id: string | null = null
    if (!payload.cliente_retira && enderecoTemDados(payload.endereco)) {
      endereco_entrega_id = await inserirEndereco(cliente_id!, payload.endereco!)
    }

    // Vendedor do ERP → perfil Toledo pelo nome (se houver); senão fica sem
    let vendedor_id: string | null = null
    const vendedorNome = limpo(payload.vendedor_nome)
    if (vendedorNome) {
      const { data } = await db().from('toledo_profiles').select('user_id').ilike('nome', `${vendedorNome}%`).limit(1).maybeSingle()
      vendedor_id = (data?.user_id as string | undefined) ?? null
    }

    // IMPORTAÇÃO do ERP antigo: SEM alçada de propósito. O desconto já foi concedido
    // lá atrás; aplicar o teto aqui rejeitaria histórico legítimo na migração.
    const prep = await prepararItens(payload.itens, payload.complementos ?? [])
    if (!prep.ok) return { ok: false, erro: prep.erro }

    const vendidoISO = dataERPParaISO(payload.data_venda)
    const numeroERP = payload.usar_numero_erp && payload.numero_erp && /^\d+$/.test(payload.numero_erp) ? Number(payload.numero_erp) : null

    const ins = await inserirPedidoCompleto({
      perfil,
      pedido: {
        numero: numeroERP,
        cliente_id,
        endereco_entrega_id,
        cliente_retira: payload.cliente_retira,
        vendedor_id,
        origem: 'IMPORTADO_PDF',
        valor_frete: 0,
        previsao_entrega: dataERPParaISO(payload.data_prevista),
        vendido_em: vendidoISO ? `${vendidoISO}T12:00:00-03:00` : null,
        observacoes: limpo(payload.observacoes),
      },
      itens: prep.itens,
    })
    if (!ins.ok) return ins

    await auditar({
      usuario_id: perfil.user_id,
      acao: 'pedido.importar_pdf',
      entidade: 'toledo_pedidos',
      entidade_id: ins.id,
      depois: { numero: ins.numero, numero_erp: payload.numero_erp, vendedor_erp: vendedorNome },
    })

    revalidatePath(ROTA_LISTA)
    return { ok: true, id: ins.id }
  } catch {
    return { ok: false, erro: 'Erro inesperado ao importar o pedido. Tente novamente.' }
  }
}

// ── Detalhe: pagamento e envio para produção (forms com redirect) ───────────

function irCom(id: string, tipo: 'ok' | 'erro', msg: string): never {
  redirect(`${ROTA_LISTA}/${id}?${tipo}=${encodeURIComponent(msg)}`)
}

/** Financeiro marca PENDENTE/PARCIAL/PAGO — gate do PCP (PLANO 2.4). */
export async function marcarPagamento(formData: FormData): Promise<void> {
  const pedido_id = String(formData.get('pedido_id') ?? '')
  const para = String(formData.get('status') ?? '')
  if (!pedido_id) redirect(ROTA_LISTA)

  let perfil: Perfil
  try {
    perfil = (await exigirPapel('financeiro', 'pcp')).perfil
  } catch {
    irCom(pedido_id, 'erro', 'Sem permissão: só financeiro/PCP marcam pagamento.')
  }

  if (!['PENDENTE', 'PARCIAL', 'PAGO'].includes(para)) irCom(pedido_id, 'erro', 'Status de pagamento inválido.')

  const { data: pedido } = await db().from('toledo_pedidos').select('id, numero, status_pagamento, producao_gerada_em').eq('id', pedido_id).maybeSingle()
  if (!pedido) irCom(pedido_id, 'erro', 'Pedido não encontrado.')
  if (pedido.status_pagamento === para) irCom(pedido_id, 'erro', `Pagamento já está ${para}.`)

  const { error } = await db().from('toledo_pedidos').update({ status_pagamento: para }).eq('id', pedido_id)
  if (error) irCom(pedido_id, 'erro', `Erro ao gravar: ${error.message}`)

  await registrarEventoStatus({
    entidade: 'pedido_pagamento',
    entidade_id: pedido_id,
    de: pedido.status_pagamento,
    para,
    usuario_id: perfil.user_id,
  })
  await auditar({
    usuario_id: perfil.user_id,
    acao: 'pedido.marcar_pagamento',
    entidade: 'toledo_pedidos',
    entidade_id: pedido_id,
    antes: { status_pagamento: pedido.status_pagamento },
    depois: { status_pagamento: para },
  })

  // AUTOMAÇÃO: pedido PAGO → gera as OPs sozinho (elimina o clique "enviar para
  // produção"). Best-effort — se faltar receita, avisa e deixa pro envio manual.
  let extra = ''
  if (para === 'PAGO') {
    const r = await gerarOrdensProducao(pedido_id, perfil, {})
    if (r.ok) {
      revalidatePath('/painel/pcp')
      extra = r.semProducao
        ? ' Só peças de revenda: sem produção, liberado direto para a expedição.'
        : ` Produção iniciada automaticamente (${r.opIds.length} OP${r.opIds.length > 1 ? 's' : ''}).`
    } else if (!r.jaExiste) {
      extra =
        r.tipo === 'gate'
          ? ' ⚠️ Produção não iniciou sozinha (falta receita/cadastro) — ajuste e envie manualmente.'
          : ` ⚠️ Falha ao iniciar a produção: ${r.motivo}`
    }
  }
  // Rebaixar o pagamento de um pedido já em produção não para a produção sozinho.
  if (para !== 'PAGO' && pedido.producao_gerada_em) {
    extra += ' ⚠️ Atenção: a produção deste pedido já foi iniciada — reverter o pagamento não para a produção automaticamente.'
  }

  revalidatePath(ROTA_LISTA)
  revalidatePath(`${ROTA_LISTA}/${pedido_id}`)
  irCom(pedido_id, 'ok', `Pagamento do Pedido Nº ${pedido.numero} marcado como ${para}.${extra}`)
}

/**
 * Enviar para produção (botão manual / override). Delega a criação das OPs para
 * gerarOrdensProducao (gate pagamento PAGO + receita). O disparo AUTOMÁTICO
 * acontece em marcarPagamento quando o pedido é pago.
 */
export async function enviarParaProducao(formData: FormData): Promise<void> {
  const pedido_id = String(formData.get('pedido_id') ?? '')
  const override = formData.get('override') === '1'
  const motivoOverride = String(formData.get('motivo') ?? '').trim()
  if (!pedido_id) redirect(ROTA_LISTA)

  let perfil: Perfil
  try {
    perfil = (await exigirPapel('pcp', 'financeiro')).perfil
  } catch {
    irCom(pedido_id, 'erro', 'Sem permissão: só PCP/financeiro enviam para produção.')
  }

  // 🔴 OVERRIDE É LIBERAÇÃO, E LIBERAÇÃO NÃO É DO PCP.
  //
  // `gerarOrdensProducao` com `override` carimba `liberado_em`/`liberado_por`
  // sozinha — ou seja, este botão LIBERA o pedido. O guard acima aceita `pcp`,
  // então o PCP mandava produzir pedido não pago, e com desconto ainda pendente
  // de aprovação, sem passar pelo financeiro. É o que o comentário da própria
  // liberação diz que não pode: "seria o mesmo setor conferindo o próprio gate".
  //
  // Sem override o PCP continua podendo empurrar a produção de um pedido que já
  // cumpriu os gates — isso é trabalho dele. Furar o gate, não.
  if (override && !podeLiberarProducao(perfil)) {
    irCom(pedido_id, 'erro', 'Só o financeiro (ou quem tem a liberação) pode mandar produzir sem o pedido estar liberado.')
  }

  // O desconto pendente barra aqui também. Antes só `liberarPedido` checava, e
  // este caminho passava por fora — a aprovação de desconto seria decorativa
  // para quem tivesse o botão de override na tela.
  const { data: docDesc } = await db()
    .from('toledo_pedidos')
    .select('desconto_aprovacao, desconto_solicitado_pct')
    .eq('id', pedido_id)
    .maybeSingle()
  if (override && docDesc && bloqueiaLiberacao(docDesc.desconto_aprovacao as Parameters<typeof bloqueiaLiberacao>[0])) {
    irCom(
      pedido_id,
      'erro',
      `Este pedido tem desconto de ${docDesc.desconto_solicitado_pct ?? '—'}% aguardando aprovação. Aprove antes de mandar produzir.`,
    )
  }

  const r = await gerarOrdensProducao(pedido_id, perfil, { override, motivoOverride })
  if (!r.ok) {
    if (r.permiteOverride) {
      irCom(pedido_id, 'erro', `${r.motivo}. Para liberar mesmo assim, informe o motivo do override.`)
    }
    irCom(pedido_id, 'erro', r.motivo)
  }

  revalidatePath('/painel/pcp')
  revalidatePath(ROTA_LISTA)
  revalidatePath(`${ROTA_LISTA}/${pedido_id}`)
  const n = r.opIds.length
  if (r.semProducao) irCom(pedido_id, 'ok', 'Pedido só com peças de revenda: sem produção, liberado direto para a expedição.')
  irCom(pedido_id, 'ok', `Pedido enviado para produção (${n} OP${n > 1 ? 's' : ''})${r.overrideUsado ? ' com override registrado' : ''}.`)
}

/**
 * Registra um PAGAMENTO (entrada/parcela) do pedido. Recalcula o total pago, deriva
 * o status_pagamento (PENDENTE/PARCIAL/PAGO) e, quando QUITA agora, dispara a
 * produção sozinho (mesma cascata do PAGO). Financeiro/PCP.
 */
export async function registrarPagamento(formData: FormData): Promise<void> {
  const pedido_id = String(formData.get('pedido_id') ?? '')
  const valor = num(formData.get('valor')) ?? NaN
  const tipo = String(formData.get('tipo') ?? 'PARCELA') === 'ENTRADA' ? 'ENTRADA' : 'PARCELA'
  const dataPg = String(formData.get('data') ?? '').trim()
  const obs = String(formData.get('observacoes') ?? '').trim()
  // COMO o dinheiro entrou (dinheiro/pix/cartão) — eixo diferente de `tipo`,
  // que é QUANDO (entrada × parcela). Rodrigo, 31/07/2026.
  const forma = normalizarForma(formData.get('forma'))
  const contaEscolhida = String(formData.get('conta_bancaria_id') ?? '').trim() || null
  if (!pedido_id) redirect(ROTA_LISTA)

  let perfil: Perfil
  try {
    perfil = (await exigirPapel('financeiro', 'pcp')).perfil
  } catch {
    irCom(pedido_id, 'erro', 'Sem permissão: só financeiro/PCP registram pagamento.')
  }
  if (!Number.isFinite(valor) || valor <= 0) irCom(pedido_id, 'erro', 'Informe um valor de pagamento maior que zero.')
  const vf = validarFormaEConta(forma, contaEscolhida)
  if (!vf.ok) irCom(pedido_id, 'erro', vf.erro)

  // 🔴 CARTÃO É SEMPRE COM PAPEL — também no dinheiro que entra (Rodrigo,
  // 11/09/2026: o ORC 10003 era S/ Papel e o formulário aceitava Cartão). A tela
  // desabilita a opção; esta é a porta que não se contorna, e cobre também o
  // registro pelo Financeiro → A receber. Pedido avulso, sem negócio, não tem
  // tabela a conferir e passa.
  if (forma === 'CARTAO') {
    const { data: negDoPedido } = await db()
      .from('toledo_negocios')
      .select('com_nf, tabela_preco')
      .eq('pedido_id', pedido_id)
      .maybeSingle()
    if (
      negDoPedido &&
      !cartaoAceitaTabela(tabelaDe(negDoPedido.com_nf as boolean | null, negDoPedido.tabela_preco as string | null))
    ) {
      irCom(pedido_id, 'erro', AVISO_CARTAO_SEM_PAPEL)
    }
  }

  const { data: pedido } = await db().from('toledo_pedidos').select('id, numero, status_pagamento, valor_total').eq('id', pedido_id).maybeSingle()
  if (!pedido) irCom(pedido_id, 'erro', 'Pedido não encontrado.')

  const total = Number(pedido.valor_total)
  const antes = pedido.status_pagamento as string
  // Guardas do dinheiro: pedido quitado não recebe mais pagamento; e o valor não pode
  // passar do saldo (um typo — R$ 5000 no lugar de R$ 500 — quitaria e dispararia a
  // produção de forma irreversível pela tela).
  if (antes === 'PAGO') irCom(pedido_id, 'erro', 'Pedido já está quitado — não há saldo a registrar.')
  const { data: pgsAntes } = await db().from('toledo_pedido_pagamentos').select('valor').eq('pedido_id', pedido_id)
  const pagoAntes = somaPagamentos((pgsAntes ?? []).map((p) => ({ valor: Number(p.valor) })))
  const saldoAtual = saldoAReceber(pagoAntes, total)
  if (total > 0 && valor > saldoAtual + 0.005) {
    irCom(pedido_id, 'erro', `Valor (R$ ${valor.toFixed(2)}) maior que o saldo a receber (R$ ${saldoAtual.toFixed(2)}). Confira o valor.`)
  }

  const dataCaixa = /^\d{4}-\d{2}-\d{2}$/.test(dataPg) ? dataPg : diaSP()
  const { data: baixaPed, error: eIns } = await db()
    .from('toledo_pedido_pagamentos')
    .insert({
      pedido_id,
      valor,
      tipo,
      data: /^\d{4}-\d{2}-\d{2}$/.test(dataPg) ? dataPg : null,
      observacoes: obs || null,
      forma,
      conta_bancaria_id: contaEscolhida,
      usuario_id: perfil.user_id,
    })
    .select('id')
    .maybeSingle()
  if (eIns || !baixaPed) irCom(pedido_id, 'erro', `Erro ao registrar pagamento: ${eIns?.message ?? 'sem retorno'}`)

  // Tesouraria: o recebimento ENTRA no caixa (conta padrão = 1ª conta ativa). Sem
  // conta cadastrada, o valor ainda entra na projeção pelo recebível (ledger).
  // A conta ESCOLHIDA manda sobre a padrão: se o pix caiu no Itaú, o caixa do
  // Itaú é que tem que crescer — senão o extrato do banco nunca bate com o
  // sistema e a conciliação vira caça ao tesouro.
  const { data: contaPadrao } = await db().from('toledo_fin_contas_bancarias').select('id').eq('ativo', true).order('created_at').limit(1).maybeSingle()
  const contaDoCaixa = contaEscolhida ?? (contaPadrao?.id as string | undefined) ?? null
  if (contaDoCaixa) {
    await db().from('toledo_fin_movimentos_caixa').insert({
      conta_bancaria_id: contaDoCaixa,
      tipo: 'ENTRADA',
      valor,
      data: dataCaixa,
      origem_tipo: 'AR',
      origem_id: baixaPed.id as string,
      descricao: `Recebimento Pedido Nº ${pedido.numero}`,
      usuario_id: perfil.user_id,
    })
  }

  const pago = somaPagamentos([...(pgsAntes ?? []), { valor }].map((p) => ({ valor: Number(p.valor) })))
  const novoStatus = statusPagamento(pago, total)

  if (novoStatus !== antes) {
    await db().from('toledo_pedidos').update({ status_pagamento: novoStatus }).eq('id', pedido_id)
    await registrarEventoStatus({ entidade: 'pedido_pagamento', entidade_id: pedido_id, de: antes, para: novoStatus, usuario_id: perfil.user_id })
  }
  await auditar({
    usuario_id: perfil.user_id,
    acao: 'pedido.registrar_pagamento',
    entidade: 'toledo_pedidos',
    entidade_id: pedido_id,
    depois: { valor, tipo, pago, status: novoStatus },
  })

  // 🔴 O RECEBIMENTO LIBERA A PRODUÇÃO — não só a quitação.
  //
  // Rodrigo, 19/08/2026: "o financeiro tem que liberar somente mediante
  // pagamento". Antes só o QUITADO disparava, e como quase toda venda é entrada
  // + saldo, na prática NADA liberava pelo caminho normal — sobrava só o botão
  // vermelho "Liberar mesmo assim", que é o caminho de exceção do dono.
  //
  // A régua é a entrada combinada na venda (`liberaComORecebimento` em
  // domain/pagamento). Cobriu a entrada, a condição do negócio está cumprida e a
  // fábrica pode cortar.
  let extra = ''
  const { data: acordo } = await db()
    .from('toledo_negocios')
    .select('entrada_valor')
    .eq('pedido_id', pedido_id)
    .maybeSingle()

  const decisao = liberaComORecebimento({
    combinada: acordo?.entrada_valor != null ? Number(acordo.entrada_valor) : null,
    pago,
    total,
  })

  if (decisao.libera) {
    const porque =
      decisao.motivo === 'QUITADO' ? 'Pedido quitado'
      : decisao.motivo === 'ENTRADA_COBERTA' ? 'Entrada acordada recebida'
      : 'Recebimento parcial'
    const r = await liberarEProduzir(
      pedido_id,
      perfil,
      `${porque} — R$ ${pago.toFixed(2)} de R$ ${total.toFixed(2)} (registrado por ${perfil.nome}).`,
    )
    revalidatePath('/painel/financeiro')
    revalidatePath('/painel/financeiro/a-receber')
    revalidatePath('/painel/crm')
    if (r.liberou) extra = ` ${porque} → virou PEDIDO e foi para o PCP.${r.extra}`
    else if (r.jaEstava) extra = ' (já estava liberado)'
  }

  revalidatePath(ROTA_LISTA)
  revalidatePath(`${ROTA_LISTA}/${pedido_id}`)
  const saldo = Math.max(0, Math.round((total - pago) * 100) / 100)
  irCom(
    pedido_id,
    'ok',
    `Pagamento de R$ ${valor.toFixed(2)} registrado. Pago R$ ${pago.toFixed(2)} de R$ ${total.toFixed(2)}${saldo > 0 ? ` · saldo R$ ${saldo.toFixed(2)}` : ' · QUITADO'}.${extra}`,
  )
}

/**
 * LIBERAR DE VERDADE — o miolo, sem tela nem redirecionamento.
 *
 * 🔴 POR QUE ISTO EXISTE (19/08/2026): eu tinha feito o recebimento "liberar"
 * chamando só `gerarOrdensProducao`, e o Rodrigo testou: registrou R$ 5.000 no
 * ORC 10076/26, a tela disse "entrada acordada recebida", e o documento
 * continuou ORÇAMENTO e o PCP continuou vazio. Dois erros na mesma linha:
 *
 *  1. `gerarOrdensProducao` NÃO carimba `liberado_em` — e é esse carimbo que
 *     transforma ORÇAMENTO em PEDIDO (`rotuloDocumento` lê ele). Sem o carimbo,
 *     o número nunca vira PED;
 *  2. sem `override: true`, o portão automático (`podeEntrarFilaPCP`) exige
 *     PAGO. Com PARCIAL ele recusou calado, e a recusa foi para uma variável
 *     `extra` que ninguém leu.
 *
 * As duas pontas — o botão do financeiro e o recebimento automático — passam a
 * chamar ESTA função. Liberação é o momento em que o dinheiro vira ordem de
 * corte: ter duas implementações disso é como ter dois cofres com a mesma chave
 * e regras diferentes.
 */
async function liberarEProduzir(
  pedido_id: string,
  perfil: Perfil,
  motivo: string,
): Promise<{ liberou: boolean; jaEstava: boolean; extra: string }> {
  // CLAIM ATÔMICO — só quem sair de `liberado_em` NULL libera de fato. Fecha a
  // corrida entre o financeiro clicando e um recebimento chegando junto.
  const { data: claim } = await db()
    .from('toledo_pedidos')
    .update({ liberado_em: new Date().toISOString(), liberado_por: perfil.user_id })
    .eq('id', pedido_id)
    .is('liberado_em', null)
    .select('id')
  if (!claim || claim.length === 0) return { liberou: false, jaEstava: true, extra: '' }

  await registrarEventoStatus({
    entidade: 'pedido_liberacao',
    entidade_id: pedido_id,
    de: 'AGUARDANDO_LIBERACAO',
    para: 'LIBERADO',
    usuario_id: perfil.user_id,
  })
  await auditar({
    usuario_id: perfil.user_id,
    acao: 'pedido.liberar',
    entidade: 'toledo_pedidos',
    entidade_id: pedido_id,
    antes: { liberado_em: null },
    depois: { liberado_em: 'agora', por: perfil.user_id, motivo },
  })

  // 🔴 O CLIENTE SABE QUE A COMPRA ESTÁ CONFIRMADA (Rodrigo, 31/08/2026).
  //
  // Aqui, e não no Ganho: Ganho é a vendedora dizendo que fechou; liberação é o
  // dinheiro tendo entrado. "Pedido aprovado" mandado antes do pagamento é
  // promessa que a empresa não tem como sustentar.
  //
  // ⚠️ DEPOIS DO CLAIM ATÔMICO, de propósito — só quem de fato liberou avisa, e
  // o cliente nunca recebe a mensagem duas vezes numa corrida entre o botão do
  // financeiro e um recebimento chegando junto.
  //
  // ⚠️ ANTES de gerar as OPs, e best-effort: `dispararNotificacao` nunca lança
  // (ver a nota no topo de notificacoes/enviar). Um WhatsApp fora do ar não pode
  // impedir a fábrica de produzir uma venda já paga.
  await dispararNotificacao('VENDA_FECHADA', pedido_id, { usuarioId: perfil.user_id })

  // ⚠️ `override: true` NÃO É ATALHO. O portão automático do PCP exige PAGO; a
  // liberação É a autorização que dispensa isso — pelo botão do financeiro ou
  // pelo dinheiro que entrou. O motivo fica gravado com quem/por quê.
  const r = await gerarOrdensProducao(pedido_id, perfil, { override: true, motivoOverride: motivo })
  if (r.ok) {
    revalidatePath('/painel/pcp')
    if (r.semProducao) return { liberou: true, jaEstava: false, extra: ' Só peças de revenda: sem produção, direto para a expedição.' }
    return { liberou: true, jaEstava: false, extra: ` Produção iniciada (${r.opIds.length} OP${r.opIds.length > 1 ? 's' : ''}).` }
  }
  if (r.jaExiste) return { liberou: true, jaEstava: false, extra: '' }
  // 🔴 NUNCA ENGOLIR: o pedido foi liberado e a produção NÃO começou. Quem
  // clicou precisa saber agora — foi assim que o 10076 ficou parado sem sinal.
  return { liberou: true, jaEstava: false, extra: ` ⚠️ Liberado, mas a produção NÃO iniciou: ${r.motivo}` }
}

// ── LIBERAÇÃO FINANCEIRA (mapa mental 1.2) ─────────────────────────────────
// "Após chegar em VENDIDO, ir para Financeiro e aguardar LIBERAÇÃO."
// Kaique: "às vezes o cara manda o PDF fake. Cliente que compra e paga depois, ou
// está esperando cair na conta — não vou liberar a produção."
// Quem libera: financeiro, ou Kaique/Jefferson (que são admin).

/**
 * Libera o pedido para a fila do PCP. Idempotente: liberar duas vezes não
 * duplica nada nem re-dispara a produção (claim atômico em `liberado_em`).
 * NÃO existe "des-liberar": o mapa mental diz que o card fica "AMARELO sem volta".
 */
export async function liberarPedido(formData: FormData): Promise<void> {
  const pedido_id = String(formData.get('pedido_id') ?? '')
  if (!pedido_id) redirect(ROTA_LISTA)

  // 🔴 QUEM LIBERA É QUEM TEM A PERMISSÃO, NÃO UM NOME NO CÓDIGO.
  //
  // O Rodrigo (11/08/2026) descreveu a aprovação como "do Kaique ou do Jefferson
  // ou do financeiro". O Jefferson não existe como usuário — e escrever nome de
  // gente em código obriga a mexer em código toda vez que alguém entra, sai ou
  // muda de função. Vale admin, papel `financeiro`, OU a flag `libera_producao`
  // do perfil: cadastrar a pessoa e marcar a flag basta.
  //
  // ⚠️ FLAG PRÓPRIA (`libera_producao`), não a do desconto. Aprovar desconto é
  // decisão comercial sobre margem; liberar é dizer que o dinheiro entrou.
  // Reusar a flag do desconto daria a quem aprova preço, de carona, o poder de
  // mandar a fábrica produzir antes do pagamento cair.
  const sessao = await usuarioAtual()
  const eu = sessao?.perfil
  if (!eu || !podeLiberarProducao(eu)) {
    irCom(pedido_id, 'erro', 'Sem permissão para liberar. Fale com o Kaique, com o financeiro, ou com quem tem a liberação.')
  }
  const perfil: Perfil = eu

  const { data: pedido } = await db()
    .from('toledo_pedidos')
    .select('id, numero, status_pagamento, liberado_em, valor_total, desconto_aprovacao, desconto_solicitado_pct')
    .eq('id', pedido_id)
    .maybeSingle()
  if (!pedido) irCom(pedido_id, 'erro', 'Pedido não encontrado.')
  if (pedido.liberado_em) irCom(pedido_id, 'erro', 'Pedido já estava liberado.')

  // DESCONTO PENDENTE trava a liberação. É aqui que a aprovação tem dente: sem
  // isto o pedido de aprovação seria decorativo, porque o orçamento viraria
  // pedido e iria para a fábrica antes de alguém olhar o desconto.
  if (bloqueiaLiberacao(pedido.desconto_aprovacao)) {
    irCom(
      pedido_id,
      'erro',
      `Este orçamento tem desconto de ${pedido.desconto_solicitado_pct ?? '—'}% aguardando aprovação. Aprove o desconto antes de liberar para produção.`,
    )
  }

  // O claim, o evento, a auditoria e a geração de OP moram em
  // `liberarEProduzir` — o MESMO caminho que o recebimento automático usa.
  // Enquanto eram dois códigos, um deles esquecia de carimbar `liberado_em`.
  const feito = await liberarEProduzir(
    pedido_id,
    perfil,
    `Liberado pelo financeiro (${perfil.nome}) — pagamento ${pedido.status_pagamento}.`,
  )
  if (feito.jaEstava) irCom(pedido_id, 'erro', 'Pedido já estava liberado.')

  // LIBERAR É A DECISÃO HUMANA — e ela manda.
  //
  // Antes só disparava a produção `if (status_pagamento === 'PAGO')`, e isso
  // contradizia o próprio desenho: a liberação existe porque "só PAGO não
  // basta", ou seja, é a pessoa do financeiro confirmando que o dinheiro
  // entrou. Exigir PAGO EM CIMA disso inverte o sentido — quem recebe entrada
  // e decide produzir ficava travado sem entender por quê (caso real do Rodrigo
  // com o pedido 10007: R$ 1.000 de entrada, liberado, e nada caiu no PCP).
  //
  // O gate automático continua: quitar o pedido dispara a produção sozinho.
  // Aqui é o caminho manual, e quem liberou assume — fica no log.
  let extra = feito.extra
  if (pedido.status_pagamento !== 'PAGO' && feito.liberou) {
    extra += ` Atenção: o pagamento está ${pedido.status_pagamento} — você liberou assumindo o saldo.`
  }

  // Pedido de valor ZERO é erro de cadastro (item sem preço), não caso de uso:
  // ele nunca fica PAGO (statusPagamento exige total > 0), então some do
  // financeiro e trava. Produz, mas avisa alto — senão a fábrica entrega e
  // ninguém sabe quanto cobrar.
  if (Number(pedido.valor_total ?? 0) <= 0) {
    extra += ' ⚠️ Este pedido está com VALOR ZERO — preencha o preço dos itens, senão ele não fecha no financeiro.'
  }

  revalidatePath('/painel/crm')
  revalidatePath(ROTA_LISTA)
  irCom(pedido_id, 'ok', `Pedido ${pedido.numero} liberado.${extra}`)
}

// ── Completar preço que faltou (resgate do pedido de valor zero) ────────────
//
// NÃO é "editar pedido" (que continua fora de escopo por imutabilidade): só
// PREENCHE um preço que nasceu vazio. A guarda em prepararItens impede novos
// casos, mas os que já existem — como o 10007 — ficariam presos pra sempre:
// valor 0 nunca fica PAGO, então não fecha no financeiro nem sai do lugar.
//
// Só age quando o preço está REALMENTE ausente. Item com preço já definido não
// é tocado por aqui — mudar preço de pedido fechado é outra conversa, e passa
// por alçada.
export async function definirPrecoItem(formData: FormData): Promise<void> {
  const pedido_id = String(formData.get('pedido_id') ?? '')
  const item_id = String(formData.get('item_id') ?? '')
  const preco = num(formData.get('preco_metro'))
  if (!pedido_id || !item_id) redirect(ROTA_LISTA)

  let perfil: Perfil
  try {
    perfil = (await exigirPapel('financeiro', 'pcp')).perfil
  } catch {
    irCom(pedido_id, 'erro', 'Sem permissão: só financeiro ou PCP definem preço.')
  }
  if (preco == null || !Number.isFinite(preco) || preco <= 0) {
    irCom(pedido_id, 'erro', 'Informe um preço por metro maior que zero.')
  }

  const { data: item } = await db()
    .from('toledo_itens_pedido')
    .select('id, pedido_id, preco_m2, desconto_pct')
    .eq('id', item_id)
    .eq('pedido_id', pedido_id)
    .maybeSingle()
  if (!item) irCom(pedido_id, 'erro', 'Item não encontrado neste pedido.')
  if (item.preco_m2 != null && Number(item.preco_m2) > 0) {
    irCom(pedido_id, 'erro', 'Este item já tem preço. Alterar preço de pedido existente não é feito por aqui.')
  }

  // NÃO grava custo junto, ao contrário dos outros pontos que escrevem preço.
  // É de propósito: este é um UPDATE de reparo num item que nasceu SEM preço
  // (MANUAL/IMPORTADO_PDF, que não têm orçamento de onde copiar o custo). Item
  // com matriz já nasce com o custo congelado, e o guard acima recusa mexer em
  // item que já tem preço — então aqui nunca há custo a preservar. Um update
  // parcial também não apaga o que já estiver gravado. Ver `custo-historico.ts`.
  const { error: eUp } = await db().from('toledo_itens_pedido').update({ preco_m2: preco }).eq('id', item_id)
  if (eUp) {
    console.error('[pedido] falha ao definir preço do item:', eUp.message)
    irCom(pedido_id, 'erro', 'Não consegui salvar o preço.')
  }

  // Recalcula o pedido inteiro a partir dos itens — metro linear × preço ×
  // (1 - desconto), a mesma conta de prepararItens. Recalcular tudo (e não só
  // somar o item novo) evita divergência se outro item também for corrigido.
  const { data: itens } = await db()
    .from('toledo_itens_pedido')
    .select('preco_m2, desconto_pct, unidade, quantidade_un, medidas:toledo_medidas(quantidade, comprimento_m)')
    .eq('pedido_id', pedido_id)
  const valorProdutos =
    Math.round(
      ((itens ?? []) as unknown as { preco_m2: number | null; desconto_pct: number | null; unidade: string | null; quantidade_un: number | null; medidas: { quantidade: number; comprimento_m: number }[] }[]).reduce((acc, i) => {
        if (i.preco_m2 == null) return acc
        // Peça (15/09/2026) não tem medida: sem isto, o parafuso sumia do total
        // quando outro item do pedido recebia preço.
        const metros =
          i.unidade === 'UN'
            ? quantidadeDoItemDoPedido(i)
            : (i.medidas ?? []).reduce((a, m) => a + Number(m.quantidade) * Number(m.comprimento_m), 0)
        return acc + metros * Number(i.preco_m2) * (1 - Number(i.desconto_pct ?? 0) / 100)
      }, 0) * 100,
    ) / 100

  const { data: ped } = await db().from('toledo_pedidos').select('numero, valor_frete').eq('id', pedido_id).maybeSingle()
  const frete = Number(ped?.valor_frete ?? 0)
  const valorTotal = Math.round((valorProdutos + frete) * 100) / 100
  await db().from('toledo_pedidos').update({ valor_produtos: valorProdutos, valor_total: valorTotal }).eq('id', pedido_id)

  // O status de pagamento é DERIVADO do que já foi recebido: com o valor certo,
  // um pedido já quitado precisa refletir isso na hora.
  const { data: pgs } = await db().from('toledo_pedido_pagamentos').select('valor').eq('pedido_id', pedido_id)
  const pago = somaPagamentos((pgs ?? []).map((p) => ({ valor: Number(p.valor) })))
  const novoStatus = statusPagamento(pago, valorTotal)
  await db().from('toledo_pedidos').update({ status_pagamento: novoStatus }).eq('id', pedido_id)

  await auditar({
    usuario_id: perfil.user_id,
    acao: 'pedido.definir_preco_item',
    entidade: 'toledo_itens_pedido',
    entidade_id: item_id,
    antes: { preco_m2: null },
    depois: { preco_m2: preco, valor_total: valorTotal, status_pagamento: novoStatus },
  })
  revalidatePath(`${ROTA_LISTA}/${pedido_id}`)
  revalidatePath(ROTA_LISTA)
  revalidatePath('/painel/financeiro')
  irCom(pedido_id, 'ok', `Preço definido. Pedido Nº ${ped?.numero} agora vale R$ ${valorTotal.toFixed(2)} · pagamento ${novoStatus}.`)
}

// ── Aprovação de desconto (Kaique / Jefferson) ──────────────────────────────
//
// REGRA (Rodrigo, 31/07/2026): "quando a vendedora quiser dar desconto abaixo do
// mínimo, tem que pedir aprovação do Kaique ou do Jefferson."
//
// O pedido de aprovação nasce sozinho no salvamento do orçamento (ver
// criarPedidoManual → decidirAprovacao). Aqui é a DECISÃO.

/** Aprova ou recusa o desconto pendente do orçamento. */
export async function decidirDescontoPedido(formData: FormData): Promise<void> {
  const pedido_id = String(formData.get('pedido_id') ?? '')
  const decisao = String(formData.get('decisao') ?? '')
  const obs = String(formData.get('obs') ?? '').trim()
  if (!pedido_id) redirect(ROTA_LISTA)
  if (decisao !== 'APROVADO' && decisao !== 'RECUSADO') irCom(pedido_id, 'erro', 'Decisão inválida.')

  let perfil: Perfil
  try {
    // Papel amplo aqui de propósito: quem decide é `podeAprovarDesconto`, logo
    // abaixo. O `exigirPapel` só garante que é gente de dentro; a alçada de
    // aprovar não é papel, é a flag do perfil (o Jefferson pode não ser admin).
    perfil = (await exigirPapel('financeiro', 'pcp', 'vendedor')).perfil
  } catch {
    irCom(pedido_id, 'erro', 'Sem permissão.')
  }
  if (!podeAprovarDesconto(perfil)) {
    irCom(pedido_id, 'erro', 'Só o Kaique ou o Jefferson aprovam desconto acima da alçada.')
  }

  const { data: pedido } = await db()
    .from('toledo_pedidos')
    .select('id, numero, criado_em, liberado_em, desconto_aprovacao, desconto_solicitado_pct')
    .eq('id', pedido_id)
    .maybeSingle()
  if (!pedido) irCom(pedido_id, 'erro', 'Orçamento não encontrado.')
  if (pedido.desconto_aprovacao !== 'PENDENTE') {
    irCom(pedido_id, 'erro', 'Este desconto já foi decidido.')
  }

  // CLAIM ATÔMICO — dois aprovadores clicando junto não geram duas decisões
  // (mesmo padrão da liberação e do claim de produção).
  const { data: claim } = await db()
    .from('toledo_pedidos')
    .update({
      desconto_aprovacao: decisao,
      desconto_decidido_em: new Date().toISOString(),
      desconto_decidido_por: perfil.user_id,
      desconto_decisao_obs: obs || null,
    })
    .eq('id', pedido_id)
    .eq('desconto_aprovacao', 'PENDENTE')
    .select('id')
  if (!claim || claim.length === 0) irCom(pedido_id, 'erro', 'Este desconto já foi decidido.')

  await registrarEventoStatus({
    entidade: 'pedido_desconto',
    entidade_id: pedido_id,
    de: 'PENDENTE',
    para: decisao,
    usuario_id: perfil.user_id,
  })
  await auditar({
    usuario_id: perfil.user_id,
    acao: decisao === 'APROVADO' ? 'pedido.desconto_aprovar' : 'pedido.desconto_recusar',
    entidade: 'toledo_pedidos',
    entidade_id: pedido_id,
    antes: { desconto_aprovacao: 'PENDENTE' },
    depois: { desconto_aprovacao: decisao, pct: pedido.desconto_solicitado_pct, obs: obs || null },
  })

  revalidatePath(`${ROTA_LISTA}/${pedido_id}`)
  revalidatePath('/painel/orcamentos')
  revalidatePath(ROTA_LISTA)

  const nome = rotuloDocumento(pedido)
  irCom(
    pedido_id,
    'ok',
    decisao === 'APROVADO'
      ? `Desconto de ${pedido.desconto_solicitado_pct ?? '—'}% aprovado. ${nome} já pode ser liberado para produção.`
      : `Desconto de ${pedido.desconto_solicitado_pct ?? '—'}% recusado. Ajuste o preço do ${nome} antes de liberar.`,
  )
}

// ── Nota fiscal lançada à mão (domain/nota-fiscal) ──────────────────────────

/**
 * REGISTRA o número de uma NF emitida FORA do sistema.
 *
 * Rodrigo (04/08/2026): "em breve vai tirar NF pelo sistema (pode ir deixando
 * pronto tbm), com chave api e tudo certinho." Enquanto isso a nota sai no
 * emissor da contabilidade e o número volta para cá na mão — é o que faz o
 * pedido ser achável pela NF e mostra o que ainda não foi faturado.
 *
 * ⚠️ NÃO EMITE NADA. Grava `nf_status = 'MANUAL'`, nunca `AUTORIZADA`: essa
 * fica para quando o próprio sistema emitir e a SEFAZ devolver protocolo.
 * Igualar os dois apagaria a diferença no dia em que ela passar a importar.
 */
export async function registrarNotaFiscal(formData: FormData): Promise<void> {
  const pedido_id = String(formData.get('pedido_id') ?? '')
  if (!pedido_id) redirect(ROTA_LISTA)

  let perfil: Perfil
  try {
    perfil = (await exigirPapel('financeiro')).perfil
  } catch {
    irCom(pedido_id, 'erro', 'Sem permissão: só o financeiro (ou um administrador) lança nota.')
  }

  const { data: pedido } = await db()
    .from('toledo_pedidos')
    .select('id, numero, criado_em, liberado_em, nf_numero, nf_status')
    .eq('id', pedido_id)
    .maybeSingle()
  if (!pedido) irCom(pedido_id, 'erro', 'Pedido não encontrado.')

  // COM PAPEL × SEM PAPEL vive no NEGÓCIO (domain/tabela-preco). Um pedido
  // vendido sem nota não pode receber número de nota: seriam dois campos
  // contando histórias diferentes sobre a mesma venda.
  const { data: neg } = await db().from('toledo_negocios').select('com_nf').eq('pedido_id', pedido_id).maybeSingle()
  if (!podeLancarNota({ liberadoEm: pedido.liberado_em, comNf: neg?.com_nf as boolean | null })) {
    irCom(
      pedido_id,
      'erro',
      pedido.liberado_em
        ? 'Esta venda foi fechada SEM PAPEL — não tem nota para lançar. Se saiu nota, corrija a tabela no orçamento antes.'
        : 'Ainda é orçamento. Libere o pedido antes de lançar a nota.',
    )
  }

  const v = validarNotaFiscal({
    numero: String(formData.get('numero') ?? ''),
    serie: String(formData.get('serie') ?? ''),
    chave: String(formData.get('chave') ?? ''),
    emitida_em: String(formData.get('emitida_em') ?? ''),
  })
  if (!v.ok) irCom(pedido_id, 'erro', v.motivo)

  // Mesma nota em dois pedidos é erro de digitação — e some no relatório do
  // contador, onde os dois aparecem faturados. Barrar aqui é barato.
  if (v.numero) {
    const { data: jaUsada } = await db()
      .from('toledo_pedidos')
      .select('id, numero')
      .eq('nf_numero', v.numero)
      .neq('id', pedido_id)
      .maybeSingle()
    if (jaUsada) {
      irCom(pedido_id, 'erro', `A nota ${v.numero} já está lançada no pedido ${jaUsada.numero}. Confira o número.`)
    }
  }

  const antes = { nf_numero: pedido.nf_numero, nf_status: pedido.nf_status }
  const { error } = await db()
    .from('toledo_pedidos')
    .update({
      nf_numero: v.numero,
      nf_serie: v.serie,
      nf_chave: v.chave,
      nf_emitida_em: v.emitida_em ? `${v.emitida_em}T12:00:00-03:00` : new Date().toISOString(),
      nf_status: STATUS_DIGITACAO_MANUAL,
      nf_origem: 'MANUAL',
    })
    .eq('id', pedido_id)
  if (error) irCom(pedido_id, 'erro', `Erro ao gravar a nota: ${error.message}`)

  await auditar({
    usuario_id: perfil.user_id,
    acao: 'pedido.nf_lancar',
    entidade: 'toledo_pedidos',
    entidade_id: pedido_id,
    antes,
    depois: { nf_numero: v.numero, nf_serie: v.serie, nf_chave: v.chave, nf_status: STATUS_DIGITACAO_MANUAL },
  })

  revalidatePath(`${ROTA_LISTA}/${pedido_id}`)
  revalidatePath(ROTA_LISTA)
  irCom(pedido_id, 'ok', `Nota ${v.numero}${v.serie ? `/${v.serie}` : ''} lançada no ${rotuloDocumento(pedido)}.`)
}

/** Remove a nota lançada — digitou no pedido errado, cancelou no emissor. */
export async function removerNotaFiscal(formData: FormData): Promise<void> {
  const pedido_id = String(formData.get('pedido_id') ?? '')
  if (!pedido_id) redirect(ROTA_LISTA)

  let perfil: Perfil
  try {
    perfil = (await exigirPapel('financeiro')).perfil
  } catch {
    irCom(pedido_id, 'erro', 'Sem permissão: só o financeiro (ou um administrador) mexe na nota.')
  }

  const { data: pedido } = await db()
    .from('toledo_pedidos')
    .select('id, nf_numero, nf_serie, nf_chave, nf_status')
    .eq('id', pedido_id)
    .maybeSingle()
  if (!pedido) irCom(pedido_id, 'erro', 'Pedido não encontrado.')
  if (!pedido.nf_numero) irCom(pedido_id, 'erro', 'Este pedido não tem nota lançada.')

  // ⚠️ Só desfaz o que foi digitado À MÃO. Nota AUTORIZADA pela SEFAZ não se
  // apaga por aqui — ela se CANCELA, com protocolo, e isso é o módulo fiscal.
  if (pedido.nf_status !== 'MANUAL') {
    irCom(pedido_id, 'erro', 'Esta nota não foi lançada à mão — não dá para removê-la por aqui.')
  }

  const { error } = await db()
    .from('toledo_pedidos')
    .update({ nf_numero: null, nf_serie: null, nf_chave: null, nf_emitida_em: null, nf_status: 'SEM_NF', nf_origem: null })
    .eq('id', pedido_id)
  if (error) irCom(pedido_id, 'erro', `Erro ao remover a nota: ${error.message}`)

  await auditar({
    usuario_id: perfil.user_id,
    acao: 'pedido.nf_remover',
    entidade: 'toledo_pedidos',
    entidade_id: pedido_id,
    antes: { nf_numero: pedido.nf_numero, nf_serie: pedido.nf_serie, nf_chave: pedido.nf_chave },
    depois: { nf_numero: null, nf_status: 'SEM_NF' },
  })

  revalidatePath(`${ROTA_LISTA}/${pedido_id}`)
  revalidatePath(ROTA_LISTA)
  irCom(pedido_id, 'ok', `Nota ${pedido.nf_numero} removida do pedido.`)
}
