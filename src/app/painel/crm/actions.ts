'use server'

// CRM (Fase 2) — server actions. Criar negócio, mover etapa do funil (com gate
// de perda/venda), atividades e tarefas. A conversão VENDIDO → pedido → PCP vive
// no fluxo de pedidos (pedidos/novo?negocio=<id>), que já tem calculadora + gate.
// CONVENTIONS #1/#2: exigirPapel no topo, auditar() em mutação, evento em transição.

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { AcessoNegado, auditar, contextoAlcada, db, exigirPapel, registrarEventoStatus } from '@/lib/data'
import { validarDesconto } from '@/domain/alcada'
import { motivoDaTrava } from '@/domain/venda-travada'
import { descontoEquivalente, precoPraticado } from '@/domain/desconto-orcamento'
import { carregarCatalogo, precoPorInsumos } from '@/lib/precificacao-insumos'
import {
  adicionalEletrostaticoPorMetro,
  precoComPintura,
  precoDoItem,
  validarPrecoPraticado,
} from '@/domain/precificacao'
import { baseNaTabela, comNfDe, ROTULO_TABELA, tabelaDe, type TabelaPreco } from '@/domain/tabela-preco'
import { facesPintaveis, motivoBloqueio } from '@/domain/eletrostatica'
import { facesPintaveisDoTipo, tipoPorId } from '@/domain/composicao-telha'
import { validarFechamento } from '@/domain/fechamento-venda'
import { linhasDoEndereco, linhasDoPagamentoAcordado, normalizarEndereco, validarDataPrevista, validarEntregaDoGanho, validarMeiosDoGanho } from '@/domain/acordo-do-ganho'
import { normalizarCadastroParaNota, validarCadastroParaNota, type CadastroNormalizado } from '@/domain/cadastro-do-cliente'
import { conflitoDeDocumento, gravarCadastroParaNota, gravarEnderecoDoCliente } from '@/lib/cadastro-do-cliente'
import { normalizarForma } from '@/domain/forma-pagamento'
import { AVISO_CARTAO_SEM_PAPEL, AVISO_PARCELAMENTO_FORA_DA_TABELA, cartaoAceitaTabela, condicaoCartao, interpretarEntradaPct } from '@/domain/taxa-cartao'
import { margemDoCartao, somarCustoCongelado, somarPrecoCheio } from '@/domain/margem-do-cartao'
import { podeMoverEtapa, MOTIVOS_PERDA, subtotalProdutoCRM, somaSubtotais, type EtapaFunil, type MotivoPerda } from '@/domain/crm'
import { validarContatoMinimo } from '@/domain/contato-obrigatorio'
import { sincronizarOrcamentoDoNegocio } from '@/app/painel/crm/sincronizar-orcamento'
import { aplicarCadenciaDaEtapa } from '@/app/painel/crm/cadencia-da-etapa'
import { contatoNoCrm } from '@/lib/roleta-whatsapp'
import { conflitoDeCarteira, type ContatoNoCrm } from '@/domain/roleta-whatsapp'
import { comprimentoTotal, motivoDoComprimento, validarComprimento } from '@/domain/area'
import { precoFixoDoProduto, unidadeDe, validarQuantidadePecas } from '@/domain/unidade-de-venda'
import { custoEfetivo } from '@/app/painel/estoque/apoio'
import { gerarTarefasCadencia, escolherCadencia, proximoDaEtapa, tarefaDoPasso, type PassoEtapa } from '@/domain/cadencia'
import { hojeSP } from '@/domain/kanban'
import type { DadosConhecidosDoGanho, NovoNegocioPayload, NovaAtividadePayload, MoverEtapaPayload, ProdutoNegocioPayload, EditarNegocioPayload, ResultadoCRM, RespostaCRM } from './tipos'
import type { Perfil } from '@/lib/supabase/server'

const ROTA = '/painel/crm'

function limpo(s: string | null | undefined): string | null {
  const t = String(s ?? '').trim()
  return t || null
}
function erro(e: unknown, fallback: string): ResultadoCRM {
  if (e instanceof AcessoNegado) return { ok: false, erro: e.message }
  return { ok: false, erro: `${fallback}: ${e instanceof Error ? e.message : 'erro'}` }
}

async function guard(): Promise<Perfil> {
  return (await exigirPapel('vendedor', 'pcp', 'financeiro')).perfil
}

/**
 * Escopo de ESCRITA: a vendedora só mexe na PRÓPRIA carteira; gestão
 * (admin/pcp/financeiro) passa. Espelha na mutação o filtro que as leituras já
 * aplicam (escopoVendedor) — sem isso, db() service-role deixa uma vendedora
 * alterar/sabotar o funil de outra (IDOR).
 */
function ehDono(perfil: Perfil, vendedorId: string | null): boolean {
  return perfil.papel !== 'vendedor' || vendedorId === perfil.user_id
}

/** Toca atualizado_em (= ts_ultima_atividade, alimenta o esfriamento). */
async function tocar(negocioId: string) {
  await db().from('toledo_negocios').update({ atualizado_em: new Date().toISOString() }).eq('id', negocioId)
}

/**
 * Aplica a CADÊNCIA de entrada num lead recém-criado: gera a sequência de tarefas
 * de follow-up automaticamente (pedido do Rodrigo, estilo Pipedrive). Prioridade:
 * cadência configurada da vendedora → cadência global `padrao` que casa com o tipo
 * de funil. Best-effort — nunca derruba a criação do lead. As tarefas caem como
 * atividades tipo='TAREFA' (mesma fila "PARA HOJE" do restante do CRM).
 */
/**
 * Concluiu uma tarefa de cadência → nasce a próxima da mesma etapa.
 *
 * A data-base é HOJE, não o vencimento da anterior: se a vendedora atrasou três
 * dias para ligar, a próxima é o intervalo cheio depois da ligação de verdade.
 * Ancorar no vencimento acumularia atraso até duas tarefas caírem no mesmo dia.
 */
async function nascerProximaDaCadencia(
  negocioId: string,
  etapa: string,
  ordemAtual: number,
  usuarioId: string,
): Promise<void> {
  const { data: passos } = await db()
    .from('toledo_cadencia_passos')
    .select('ordem, etapa, offset_dias, canal, titulo, mensagem, looping, cadencia_id')
    .eq('etapa', etapa)
    .order('ordem')
  const lista = (passos ?? []) as unknown as (PassoEtapa & { cadencia_id: string })[]
  const prox = proximoDaEtapa(lista, etapa, ordemAtual)
  if (!prox) {
    // Régua acabada carimba a data — é o gancho do lead perdido automático.
    await db().from('toledo_negocios').update({ cadencia_terminou_em: new Date().toISOString() }).eq('id', negocioId)
    return
  }
  // O negócio pode ter saído da etapa entre a criação e a conclusão (o caso do
  // passo em looping de "Em orçamento"). Renovar aqui traria de volta uma régua
  // que a etapa nova já substituiu.
  const { data: neg } = await db().from('toledo_negocios').select('etapa, vendedor_id').eq('id', negocioId).maybeSingle()
  if (!neg || neg.etapa !== etapa) return

  const t = tarefaDoPasso(prox, hojeSP())
  await db().from('toledo_atividades_crm').insert({
    negocio_id: negocioId,
    tipo: 'TAREFA',
    texto: t.texto,
    data_tarefa: t.data_tarefa,
    usuario_id: (neg.vendedor_id as string | null) ?? usuarioId,
    cadencia_id: (prox as PassoEtapa & { cadencia_id?: string }).cadencia_id ?? null,
    cadencia_ordem: prox.ordem,
    cadencia_etapa: etapa,
    cadencia_ultima: proximoDaEtapa(lista, etapa, prox.ordem) === null,
  })
}

async function aplicarCadenciaEntrada(
  negocioId: string,
  tipoFunil: 'NOVO' | 'RECORRENCIA',
  vendedorId: string | null,
  usuarioId: string,
): Promise<void> {
  let cadenciaId: string | null = null
  if (vendedorId) {
    const { data: v } = await db().from('toledo_vendedores').select('cadencia_id').eq('user_id', vendedorId).maybeSingle()
    cadenciaId = (v?.cadencia_id as string | null) ?? null
  }
  if (!cadenciaId) {
    const { data: cads } = await db().from('toledo_cadencias').select('id, tipo_funil, padrao').eq('ativo', true).eq('padrao', true)
    cadenciaId = escolherCadencia((cads ?? []) as { id: string; tipo_funil: string; padrao?: boolean }[], tipoFunil)
  }
  if (!cadenciaId) return

  const { data: cad } = await db().from('toledo_cadencias').select('id, nome, ativo').eq('id', cadenciaId).maybeSingle()
  if (!cad || cad.ativo === false) return
  const { data: passos } = await db()
    .from('toledo_cadencia_passos')
    .select('ordem, offset_dias, canal, titulo')
    .eq('cadencia_id', cadenciaId)
    .order('ordem')
  const tarefas = gerarTarefasCadencia(
    (passos ?? []) as { ordem: number; offset_dias: number; canal: string; titulo: string }[],
    hojeSP(),
  )
  if (tarefas.length === 0) return

  await db()
    .from('toledo_atividades_crm')
    .insert(tarefas.map((t) => ({ negocio_id: negocioId, tipo: 'TAREFA', texto: t.texto, data_tarefa: t.data_tarefa, usuario_id: vendedorId ?? usuarioId })))
  await db().from('toledo_atividades_crm').insert({
    negocio_id: negocioId,
    tipo: 'NOTA',
    texto: `Cadência "${cad.nome}" aplicada: ${tarefas.length} tarefa(s) de follow-up agendada(s).`,
    usuario_id: usuarioId,
  })
}

// ── Criar negócio (lead) ────────────────────────────────────────────────────

export async function criarNegocio(payload: NovoNegocioPayload): Promise<ResultadoCRM> {
  try {
    const perfil = await guard()
    // vendedora cria pra si; gestão pode atribuir
    const vendedorId =
      perfil.papel === 'vendedor' ? perfil.user_id : payload.vendedor_id || perfil.user_id

    const base = {
      vendedor_id: vendedorId,
      tipo_funil: payload.tipo_funil === 'RECORRENCIA' ? 'RECORRENCIA' : 'NOVO',
      origem: limpo(payload.origem),
      cidade: limpo(payload.cidade),
      etapa: 'LEAD' as EtapaFunil,
    }

    let insert: Record<string, unknown>
    let contato: ContatoNoCrm
    if ('id' in payload.cliente) {
      const { data: cli } = await db().from('toledo_clientes').select('id, vendedor_dono_id').eq('id', payload.cliente.id).maybeSingle()
      if (!cli) return { ok: false, erro: 'Cliente não encontrado.' }
      insert = { ...base, cliente_id: payload.cliente.id }
      const { data: negs, error: eNegs } = await db()
        .from('toledo_negocios')
        .select('vendedor_id, etapa')
        .eq('cliente_id', payload.cliente.id)
        .order('criado_em', { ascending: false })
      if (eNegs) return { ok: false, erro: `Erro ao conferir a carteira: ${eNegs.message}` }
      const lista = (negs ?? []) as { vendedor_id: string | null; etapa: string }[]
      const aberto = lista.find((n) => n.etapa !== 'VENDIDO' && n.etapa !== 'PERDIDO')
      contato = {
        existe: true,
        negocioAberto: aberto ? { vendedorId: aberto.vendedor_id } : null,
        vendedoraDona: (cli.vendedor_dono_id as string | null) ?? lista.find((n) => n.vendedor_id)?.vendedor_id ?? null,
      }
    } else {
      // CONTATO MÍNIMO (Rodrigo, 04/08/2026): nome, WhatsApp e cidade passam a
      // ser obrigatórios no cadastro NOVO. Sem telefone a cadência dispara
      // tarefas para alguém que ninguém consegue ligar; sem cidade não se
      // calcula frete nem se agrupa carga.
      const v = validarContatoMinimo({
        nome: payload.cliente.contato.nome,
        telefone: payload.cliente.contato.telefone,
        cidade: payload.cidade,
      })
      if (!v.ok) return { ok: false, erro: v.erro }
      insert = {
        ...base,
        contato_nome: limpo(payload.cliente.contato.nome),
        contato_telefone: v.telefone,
      }
      contato = await contatoNoCrm(v.telefone)
    }

    // 🔴 UMA VENDEDORA NÃO ATENDE O CLIENTE DA OUTRA (Rodrigo, 14/09/2026). A
    // mesma regra da roleta do WhatsApp: telefone ou cliente com dona volta para a
    // dona — inclusive quando é a gestão atribuindo.
    const ids = [contato.negocioAberto?.vendedorId, contato.vendedoraDona].filter((x): x is string => Boolean(x))
    const { data: donas } = ids.length ? await db().from('toledo_profiles').select('user_id, nome').in('user_id', ids) : { data: [] }
    const nomes = new Map(((donas ?? []) as { user_id: string; nome: string }[]).map((d) => [d.user_id, d.nome]))
    const conflito = conflitoDeCarteira(contato, vendedorId, (id) => nomes.get(id) ?? null)
    if (conflito) return { ok: false, erro: conflito }

    const { data, error } = await db().from('toledo_negocios').insert(insert).select('id').single()
    if (error || !data) return { ok: false, erro: `Erro ao criar negócio: ${error?.message ?? 'sem retorno'}` }

    await db().from('toledo_atividades_crm').insert({
      negocio_id: data.id,
      tipo: 'NOTA',
      texto: 'Lead criado no funil.',
      usuario_id: perfil.user_id,
    })
    // A régua da etapa em que o lead NASCE. Best-effort: cadência é opcional e
    // nunca derruba a criação do lead.
    //
    // ⚠️ `aplicarCadenciaEntrada` (a régua antiga, que criava as 4 tarefas de uma
    // vez) continua no arquivo mas NÃO é chamada: a cadência "Follow-up padrão"
    // foi desligada em 13/08 justamente porque empilhava. Se um dia alguém
    // reativar uma cadência `padrao` com passos de entrada, o lead volta a
    // nascer com fila — é o que a guarda de `qa/cadencia-por-etapa.test.ts`
    // vigia.
    try {
      await aplicarCadenciaDaEtapa(data.id, String(base.etapa), vendedorId, perfil.user_id)
    } catch {
      // ignorado de propósito
    }
    await auditar({ usuario_id: perfil.user_id, acao: 'negocio.criar', entidade: 'negocio', entidade_id: data.id, depois: insert })
    revalidatePath(ROTA)
    return { ok: true, id: data.id }
  } catch (e) {
    return erro(e, 'Falha ao criar negócio')
  }
}

// ── Mover etapa do funil ────────────────────────────────────────────────────

export async function moverEtapa(payload: MoverEtapaPayload): Promise<RespostaCRM> {
  try {
    const perfil = await guard()

    const { data: neg } = await db()
      .from('toledo_negocios')
      .select('id, etapa, pedido_id, vendedor_id, com_nf, tabela_preco')
      .eq('id', payload.negocio_id)
      .maybeSingle()
    if (!neg) return { ok: false, msg: 'Negócio não encontrado.' }
    // Escopo de escrita: vendedora não mexe no funil de outra carteira.
    if (!ehDono(perfil, neg.vendedor_id)) return { ok: false, msg: 'Negócio não encontrado.' }

    // 🔴 O QUE TRAVA O FUNIL É A LIBERAÇÃO, NÃO O DOCUMENTO. `neg.pedido_id` já
    // aponta para o ORÇAMENTO assim que a vendedora anexa um produto — usar isso
    // como trava congelava o negócio em "Novo lead" (ver nota em `podeMoverEtapa`).
    let pedidoLiberado = false
    if (neg.pedido_id) {
      const { data: doc } = await db().from('toledo_pedidos').select('liberado_em').eq('id', neg.pedido_id).maybeSingle()
      pedidoLiberado = Boolean(doc?.liberado_em)
    }

    const regra = podeMoverEtapa(neg.etapa as EtapaFunil, payload.para, pedidoLiberado)
    if (!regra.ok) return { ok: false, msg: regra.motivo }

    const patch: Record<string, unknown> = { etapa: payload.para, atualizado_em: new Date().toISOString() }
    let textoAtiv = `Movido para ${payload.para}.`

    // 🔴 GANHO PEDE COMO O CLIENTE VAI PAGAR.
    //
    // Rodrigo, 11/08/2026: "quando mover para a parte de Ganho vai pedir qual é
    // a forma de pagamento, quanto que é o valor de entrada, e daí sim vai
    // ficar em amarelo, vai passar pela aprovação... após aprovado vai entrar
    // para o PCP na produção."
    //
    // Antes esta ação BARRAVA o movimento ("a venda só é confirmada gerando o
    // pedido"), porque naquela época o negócio chegava aqui sem documento. Hoje
    // o orçamento nasce junto com o primeiro produto, então a venda já tem
    // número quando é ganha — o que faltava era registrar o acordo.
    //
    // O pedido continua NÃO LIBERADO: é isso que deixa o card amarelo e põe a
    // venda na fila de quem aprova. Quem manda para o PCP é a liberação.
    if (payload.para === 'VENDIDO') {
      if (!neg.pedido_id) {
        return { ok: false, msg: 'Anexe os produtos e gere o orçamento antes de marcar Ganho.' }
      }
      const { data: doc } = await db().from('toledo_pedidos').select('valor_total, cliente_id').eq('id', neg.pedido_id).maybeSingle()
      const v = validarFechamento({
        forma_pagamento: payload.forma_pagamento,
        entrada_valor: payload.entrada_valor,
        valor_total: doc?.valor_total != null ? Number(doc.valor_total) : null,
        cartao_parcelas: payload.cartao_parcelas,
        tabela: tabelaDe(neg.com_nf as boolean | null, neg.tabela_preco as string | null),
      })
      if (!v.ok) return { ok: false, msg: v.motivo }

      // 🔴 O PEDIDO NASCE COMPLETO (Rodrigo, 15/09/2026): "dali pra frente já tem
      // que ter todos os dados". Meio da entrada, meio do saldo e entrega — o
      // servidor confere de novo, o modal é só a primeira porta.
      const totalDoc = doc?.valor_total != null ? Number(doc.valor_total) : 0
      const entradaNum = Number(payload.entrada_valor ?? 0)
      const entradaForma = normalizarForma(payload.entrada_forma)
      const saldoForma = normalizarForma(payload.forma_pagamento)
      const meios = validarMeiosDoGanho({ total: totalDoc, entrada: entradaNum, entradaForma, saldoForma })
      if (!meios.ok) return { ok: false, msg: meios.motivo }
      // 🔴 COM PAPEL, A NOTA MANDA (Rodrigo, 15/09/2026): CEP obrigatório só
      // com papel, e o cadastro do cliente — nome, CPF/CNPJ, inscrição estadual
      // e endereço — completo antes do Ganho. Sem papel, nada disso trava.
      const comPapel = comNfDe(tabelaDe(neg.com_nf as boolean | null, neg.tabela_preco as string | null))
      const entrega = validarEntregaDoGanho(payload.entrega, { exigeCep: comPapel })
      if (!entrega.ok) return { ok: false, msg: entrega.motivo }
      const prazo = validarDataPrevista(payload.data_prevista, hojeSP())
      if (!prazo.ok) return { ok: false, msg: prazo.motivo }
      if (!doc?.cliente_id) return { ok: false, msg: 'Este orçamento está sem cliente cadastrado — abra o cliente antes de marcar Ganho.' }

      let cadastro: CadastroNormalizado | null = null
      if (comPapel) {
        const vc = validarCadastroParaNota(payload.cliente, payload.entrega)
        if (!vc.ok) return { ok: false, msg: vc.motivo }
        cadastro = normalizarCadastroParaNota(payload.cliente!)
        const conflito = await conflitoDeDocumento(doc.cliente_id as string, neg.vendedor_id as string | null, cadastro)
        if (conflito) return { ok: false, msg: conflito }
      }

      // A ENTREGA vai para o PEDIDO (é de lá que romaneio, carga e folha de
      // produção leem) e o endereço mora no CLIENTE.
      let enderecoEntregaId: string | null = null
      if (payload.entrega!.retira) {
        const { error: eRet } = await db().from('toledo_pedidos').update({ cliente_retira: true, endereco_entrega_id: null }).eq('id', neg.pedido_id)
        if (eRet) return { ok: false, msg: `Erro ao gravar a retirada: ${eRet.message}` }
      } else {
        const gravado = await gravarEnderecoDoCliente(doc.cliente_id as string, normalizarEndereco(payload.entrega!.endereco), 'Entrega')
        if ('erro' in gravado) return { ok: false, msg: gravado.erro }
        enderecoEntregaId = gravado.id
        const { error: ePed } = await db()
          .from('toledo_pedidos')
          .update({ endereco_entrega_id: enderecoEntregaId, cliente_retira: false })
          .eq('id', neg.pedido_id)
        if (ePed) return { ok: false, msg: `Erro ao amarrar o endereço ao pedido: ${ePed.message}` }
      }

      if (cadastro) {
        const gravado = await gravarCadastroParaNota({
          clienteId: doc.cliente_id as string,
          cadastro,
          enderecoEntregaId,
          usuarioId: perfil.user_id,
          negocioId: neg.id as string,
        })
        if ('erro' in gravado) return { ok: false, msg: gravado.erro }
      }

      // O PRAZO vai para o pedido como a promessa do comercial (`domain/entrega`), e
      // também em `previsao_entrega`, que recebíveis e a folha de produção já leem —
      // o mesmo par que o pedido lançado à mão grava.
      const { error: ePrazo } = await db()
        .from('toledo_pedidos')
        .update({ data_maxima_entrega: payload.data_prevista, previsao_entrega: payload.data_prevista })
        .eq('id', neg.pedido_id)
      if (ePrazo) return { ok: false, msg: `Erro ao gravar a data prevista: ${ePrazo.message}` }

      const agora = new Date().toISOString()
      patch.fechamento_entrada_forma = entradaNum > 0 ? entradaForma : null
      patch.fechamento_obs_pagamento = limpo(payload.obs_pagamento)
      patch.ganho_em = agora
      // 🔴 SAIR DA PERDA AO GANHAR. Um negócio perdido e depois reaberto e ganho
      // ficaria com `ganho_em` E `perdido_em` preenchidos: contaria 1 ganho + 1
      // perdido para a MESMA venda, a conversão diria 50% onde foi 100%, e a
      // venda apareceria na lista de "por que perdemos". As duas datas são
      // estados excludentes do mesmo negócio.
      patch.perdido_em = null
      patch.motivo_perda = null
      patch.motivo_perda_obs = null
      // ⚠️ CAMPO PRÓPRIO, não `orc_forma_pagamento`. Aquele é o texto livre das
      // CONDIÇÕES comerciais que saem impressas na proposta ("50% de entrada,
      // saldo em 30/60") — gravar "PIX" ali apagaria o que a vendedora
      // negociou por escrito com o cliente. Ver migration 052.
      const formaFechamento = String(payload.forma_pagamento).trim()
      patch.fechamento_forma_pagamento = formaFechamento
      patch.entrada_valor = Number(payload.entrada_valor ?? 0)
      patch.fechado_em = agora
      patch.fechado_por = perfil.user_id
      textoAtiv = `Venda GANHA — ${formaFechamento}, entrada R$ ${Number(patch.entrada_valor).toFixed(2)}. Aguardando aprovação para produzir.`

      // 🔴 A CONDIÇÃO DE CARTÃO É CALCULADA AQUI, NUNCA RECEBIDA PRONTA.
      //
      // A tela mostra o mesmo cálculo para a vendedora conferir antes de
      // confirmar, mas quem grava é o servidor: valor de dinheiro que chega pelo
      // navegador é palpite do cliente sobre o próprio preço. O que atravessa a
      // rede é só a ESCOLHA (em quantas vezes) — o resto sai da tabela da
      // operadora e do total do orçamento, que o servidor já tem na mão.
      //
      // ⚠️ O JURO É DO COMPRADOR, MAS NÃO MEXE NO VALOR DA VENDA. O Kaique
      // confirmou em 31/08/2026 que "isso acrescenta no preço" — a versão "não
      // repassa taxas" que este comentário descrevia viveu algumas horas e
      // morreu. `toledo_pedidos.valor_total` continua intocado porque alimenta
      // receita, CMV e a base da nota; o juro cobrado fica em `cartao_acrescimo`
      // e o que a operadora retém, em `cartao_retencao`.
      //
      // A taxa fica CONGELADA na linha (migrations 064/065): quando a Pagar.me
      // repreciificar, esta venda continua registrando o custo que ela de fato
      // teve.
      const totalVenda = doc?.valor_total != null ? Number(doc.valor_total) : 0
      if (formaFechamento.toUpperCase() === 'CARTAO') {
        const entradaPct = totalVenda > 0 ? (Number(patch.entrada_valor) / totalVenda) * 100 : 0
        const cond = condicaoCartao({
          total: totalVenda,
          parcelas: Number(payload.cartao_parcelas),
          entradaPct,
        })
        // `validarFechamento` já barrou parcelamento fora da tabela; se ainda
        // assim não vier condição, é melhor gravar nada do que gravar zero —
        // zero diria "cartão sem taxa", que é uma afirmação falsa.
        if (cond) {
          patch.cartao_parcelas = cond.parcelas
          patch.cartao_taxa_pct = cond.taxaPct
          patch.cartao_acrescimo = cond.acrescimoDoCliente
          patch.cartao_saldo_no_link = cond.saldoNoLink
          patch.cartao_retencao = cond.retencaoDaOperadora
          textoAtiv =
            `Venda GANHA — Cartão, entrada R$ ${cond.entrada.toFixed(2)} em PIX ` +
            `(${cond.entradaPct.toFixed(0)}%) + R$ ${cond.saldoNoLink.toFixed(2)} no link em ${cond.parcelas}x ` +
            `(saldo R$ ${cond.saldoBase.toFixed(2)} + juro de ${cond.taxaPct.toFixed(2)}% = ` +
            `R$ ${cond.acrescimoDoCliente.toFixed(2)}, por conta do comprador). ` +
            `Retenção da operadora R$ ${cond.retencaoDaOperadora.toFixed(2)}, líquido ` +
            `R$ ${cond.liquidoTotal.toFixed(2)}. Aguardando aprovação para produzir.`

          // 🔴 A REDE DE SEGURANÇA DA MARGEM, E ELA MORA AQUI DE PROPÓSITO.
          //
          // O desconto é dado no ORÇAMENTO e a forma de pagamento só no GANHO:
          // as duas travas existentes aprovam cada uma no seu momento, e a taxa
          // entra depois das duas. Uma venda no piso em 12x entrega MENOS que o
          // piso, e até aqui nada somava os dois números.
          //
          // ⚠️ NO SERVIDOR, e não só na tela: o Ganho tem DUAS portas, e o modal
          // do kanban não carrega os produtos do negócio — lá o custo nem existe
          // para ser mostrado. Deixar a checagem só no painel do negócio faria o
          // alerta sumir justamente pelo caminho mais rápido, que é o mais usado.
          //
          // ⚠️ REGISTRA, NÃO TRAVA. Mesma escolha de `conferirEntrada`: quem
          // decide continua sendo gente, e vender no vermelho para não perder o
          // cliente é uma decisão comercial legítima. O que não pode é ser
          // tomada sem saber. O aviso vai para a atividade do negócio, que é
          // onde a aprovação vai ser lida.
          const { data: itensDaVenda } = await db()
            .from('toledo_negocio_produtos')
            .select('quantidade_m, custo_liquido_m, preco_cheio')
            .eq('negocio_id', neg.id)

          const itens = (itensDaVenda ?? []).map((i) => ({
            quantidade_m: Number(i.quantidade_m) || 0,
            custo_liquido_m: i.custo_liquido_m == null ? null : Number(i.custo_liquido_m),
            preco_cheio: i.preco_cheio == null ? null : Number(i.preco_cheio),
          }))

          const margem = margemDoCartao({
            totalVenda: totalVenda,
            liquidoRecebido: cond.liquidoTotal,
            custoTotal: somarCustoCongelado(itens),
            totalCheio: somarPrecoCheio(itens),
          })

          if (margem.nivel === 'PREJUIZO') {
            textoAtiv +=
              ` 🔴 ATENÇÃO: com a taxa de ${cond.parcelas}x, esta venda entrega ` +
              `R$ ${margem.liquidoRecebido.toFixed(2)} contra um custo de ` +
              `R$ ${margem.custoTotal!.toFixed(2)} — PREJUÍZO de ` +
              `R$ ${Math.abs(margem.sobra!).toFixed(2)}.` +
              // Só quando a retenção AUMENTA o abatimento — desde a tabela de
              // 14/09/2026, em 9x e 12x o juro cobrado supera a retenção e a
              // frase diria que "5% vira 3%" como se fosse perda.
              (margem.descontoEfetivoPct != null &&
              margem.descontoDePrecoPct != null &&
              margem.descontoEfetivoPct > margem.descontoDePrecoPct
                ? ` O abatimento sobre a tabela vira ${margem.descontoEfetivoPct.toFixed(2)}%` +
                  ` (desconto de ${margem.descontoDePrecoPct?.toFixed(2)}% + a taxa).`
                : '')
          }
        }
      } else {
        // ⚠️ LIMPA A CONDIÇÃO ANTIGA ao trocar a forma. Um negócio reaberto que
        // era cartão e virou PIX ficaria com parcelamento e taxa de uma condição
        // que não existe mais — e o financeiro cobraria um link que ninguém vai
        // enviar.
        patch.cartao_parcelas = null
        patch.cartao_taxa_pct = null
        patch.cartao_acrescimo = null
        patch.cartao_saldo_no_link = null
        patch.cartao_retencao = null
      }
    }

    if (payload.para === 'PERDIDO') {
      const motivo = payload.motivo_perda
      if (!motivo || !MOTIVOS_PERDA.some((m) => m.valor === motivo)) {
        return { ok: false, msg: 'Selecione o motivo da perda.' }
      }
      patch.motivo_perda = motivo
      patch.motivo_perda_obs = limpo(payload.motivo_perda_obs)
      patch.perdido_em = new Date().toISOString()
      // Mesma razão do lado oposto: perder um negócio que já esteve ganho tem
      // que apagar o ganho, senão ele soma nos dois indicadores.
      patch.ganho_em = null
      patch.fechado_em = null
      textoAtiv = `Marcado como PERDIDO (${motivo}${payload.motivo_perda_obs ? `: ${payload.motivo_perda_obs}` : ''}).`
    }

    if (payload.para === 'VENDIDO' && payload.entrega) {
      // O acordo inteiro no histórico — é onde a aprovação vai ler.
      const { data: docTotal } = await db().from('toledo_pedidos').select('valor_total').eq('id', neg.pedido_id as string).maybeSingle()
      const total = docTotal?.valor_total != null ? Number(docTotal.valor_total) : 0
      const pagamento = linhasDoPagamentoAcordado({
        total,
        entrada: Number(patch.entrada_valor ?? 0),
        entradaForma: (patch.fechamento_entrada_forma as string | null) ?? null,
        saldoForma: String(payload.forma_pagamento ?? '').toUpperCase() || null,
        parcelas: (patch.cartao_parcelas as number | null) ?? null,
        saldoNoLink: (patch.cartao_saldo_no_link as number | null) ?? null,
        obs: (patch.fechamento_obs_pagamento as string | null) ?? null,
      })
      const entregaTxt = payload.entrega.retira ? 'Cliente retira na fábrica' : `Entrega: ${linhasDoEndereco(normalizarEndereco(payload.entrega.endereco)).join(' · ')}`
      const [a, m, d] = String(payload.data_prevista ?? '').split('-')
      textoAtiv += ` Acordo: ${pagamento.join(' · ')}. ${entregaTxt}. Data prevista: ${d}/${m}/${a}.`
    }

    const { error } = await db().from('toledo_negocios').update(patch).eq('id', payload.negocio_id)
    if (error) return { ok: false, msg: `Erro ao mover: ${error.message}` }

    await db().from('toledo_atividades_crm').insert({ negocio_id: payload.negocio_id, tipo: 'NOTA', texto: textoAtiv, usuario_id: perfil.user_id })
    // 🔴 A RÉGUA DA ETAPA NOVA COMEÇA AQUI. Copiado do Pipedrive: entrou em
    // Prospectando, nasce o 1º toque de Prospectando; entrou em Negociação,
    // nasce o de Negociação. Uma tarefa de cada vez.
    //
    // VENDIDO ENTRA: é a régua da CARTEIRA, de 7 em 7 dias, em looping. No
    // Pipedrive ela é a atividade mais usada de todas — 372 ocorrências contra
    // 62 do 1° Dia Prospectando — e é o que mantém o cliente sendo tocado
    // depois da venda, não só até ela.
    //
    // PERDIDO fica de fora: cobrar retorno de quem já disse não é o tipo de
    // tarefa que ensina a vendedora a ignorar a lista — e junto com ela, as que
    // importam. Cliente perdido volta pelo funil, não por régua automática.
    if (payload.para !== 'PERDIDO') {
      await aplicarCadenciaDaEtapa(payload.negocio_id, payload.para, neg.vendedor_id as string | null, perfil.user_id)
    }
    await registrarEventoStatus({ entidade: 'negocio', entidade_id: payload.negocio_id, de: neg.etapa, para: payload.para, usuario_id: perfil.user_id, motivo: payload.para === 'PERDIDO' ? String(patch.motivo_perda) : null })
    await auditar({ usuario_id: perfil.user_id, acao: 'negocio.mover_etapa', entidade: 'negocio', entidade_id: payload.negocio_id, antes: { etapa: neg.etapa }, depois: { etapa: payload.para } })
    revalidatePath(ROTA)
    revalidatePath(`${ROTA}/${payload.negocio_id}`)
    return { ok: true, msg: `Movido para ${payload.para}.` }
  } catch (e) {
    if (e instanceof AcessoNegado) return { ok: false, msg: e.message }
    return { ok: false, msg: 'Erro inesperado ao mover etapa.' }
  }
}

/**
 * O QUE O GANHO JÁ CONHECE — endereço e cadastro, para a vendedora confirmar,
 * não redigitar.
 *
 * Endereço de entrega: o já amarrado ao pedido; senão, o último do cliente.
 * Cadastro: o do cliente, com o endereço da nota quando ele já foi escolhido.
 * Leitura só: quem grava é o Ganho (`moverEtapa`), depois de validar.
 */
export async function dadosParaGanho(negocioId: string): Promise<DadosConhecidosDoGanho> {
  const vazio: DadosConhecidosDoGanho = { retira: null, dataPrevista: null, endereco: null, cliente: null }
  try {
    const perfil = await guard()
    const { data: neg } = await db().from('toledo_negocios').select('vendedor_id, pedido_id, cliente_id').eq('id', negocioId).maybeSingle()
    if (!neg || !ehDono(perfil, neg.vendedor_id)) return vazio
    let retira: boolean | null = null
    let dataPrevista: string | null = null
    let enderecoId: string | null = null
    let clienteId = (neg.cliente_id as string | null) ?? null
    if (neg.pedido_id) {
      const { data: ped } = await db()
        .from('toledo_pedidos')
        .select('cliente_retira, endereco_entrega_id, cliente_id, data_maxima_entrega, previsao_entrega')
        .eq('id', neg.pedido_id)
        .maybeSingle()
      retira = ped?.cliente_retira === true ? true : ped?.endereco_entrega_id ? false : null
      dataPrevista = ((ped?.data_maxima_entrega ?? ped?.previsao_entrega) as string | null) ?? null
      enderecoId = (ped?.endereco_entrega_id as string | null) ?? null
      clienteId = (ped?.cliente_id as string | null) ?? clienteId
    }
    const colunas = 'id, cep, logradouro, numero, complemento, bairro, cidade, uf, referencia'
    const t = (v: unknown) => String(v ?? '')
    const endereco = (a: Record<string, unknown>) => ({
      cep: t(a.cep), logradouro: t(a.logradouro), numero: t(a.numero), complemento: t(a.complemento), bairro: t(a.bairro), cidade: t(a.cidade), uf: t(a.uf), referencia: t(a.referencia),
    })
    let achado: Record<string, unknown> | null = null
    if (enderecoId) {
      const { data } = await db().from('toledo_enderecos').select(colunas).eq('id', enderecoId).maybeSingle()
      achado = data
    } else if (clienteId) {
      const { data } = await db().from('toledo_enderecos').select(colunas).eq('cliente_id', clienteId).order('created_at', { ascending: false }).limit(1).maybeSingle()
      achado = data
    }

    let cliente: DadosConhecidosDoGanho['cliente'] = null
    if (clienteId) {
      const { data: c } = await db()
        .from('toledo_clientes')
        .select('nome, cpf_cnpj, inscricao_estadual, sem_inscricao_estadual, email, endereco_cadastro_id')
        .eq('id', clienteId)
        .maybeSingle()
      if (c) {
        let doCadastro: Record<string, unknown> | null = null
        if (c.endereco_cadastro_id) {
          const { data } = await db().from('toledo_enderecos').select(colunas).eq('id', c.endereco_cadastro_id).maybeSingle()
          doCadastro = data
        }
        cliente = {
          nome: t(c.nome),
          documento: t(c.cpf_cnpj),
          inscricaoEstadual: t(c.inscricao_estadual),
          semInscricaoEstadual: c.sem_inscricao_estadual === true,
          email: t(c.email),
          // Endereço da nota igual ao da entrega (ou ainda não escolhido): "mesmo da entrega".
          endereco: doCadastro && doCadastro.id !== enderecoId ? endereco(doCadastro) : null,
        }
      }
    }
    return { retira, dataPrevista, endereco: achado ? endereco(achado) : null, cliente }
  } catch {
    return vazio
  }
}

// ── Atividades / tarefas ────────────────────────────────────────────────────

export async function adicionarAtividade(payload: NovaAtividadePayload): Promise<ResultadoCRM> {
  try {
    const perfil = await guard()
    const tipo = payload.tipo
    if (tipo === 'TAREFA' && !payload.data_tarefa) return { ok: false, erro: 'Tarefa precisa de uma data.' }
    if (!limpo(payload.texto) && tipo !== 'ORCAMENTO_ENVIADO') return { ok: false, erro: 'Escreva o conteúdo da atividade.' }

    // Escopo de escrita: vendedora só registra em negócios da própria carteira.
    const { data: neg } = await db().from('toledo_negocios').select('vendedor_id').eq('id', payload.negocio_id).maybeSingle()
    if (!neg) return { ok: false, erro: 'Negócio não encontrado.' }
    if (!ehDono(perfil, neg.vendedor_id)) return { ok: false, erro: 'Negócio não encontrado.' }

    const { data, error } = await db()
      .from('toledo_atividades_crm')
      .insert({
        negocio_id: payload.negocio_id,
        tipo,
        texto: limpo(payload.texto),
        data_tarefa: tipo === 'TAREFA' ? payload.data_tarefa : null,
        usuario_id: perfil.user_id,
      })
      .select('id')
      .single()
    if (error || !data) return { ok: false, erro: `Erro ao registrar: ${error?.message ?? 'sem retorno'}` }

    await tocar(payload.negocio_id)
    await auditar({ usuario_id: perfil.user_id, acao: 'crm.atividade', entidade: 'negocio', entidade_id: payload.negocio_id, depois: { tipo } })
    revalidatePath(`${ROTA}/${payload.negocio_id}`)
    revalidatePath('/painel/crm/tarefas')
    return { ok: true, id: data.id }
  } catch (e) {
    return erro(e, 'Falha ao registrar atividade')
  }
}

// ── Editar / reagendar / excluir tarefa ──────────────────────────────────────

/** Carrega uma TAREFA + o dono do negócio (para o gate de carteira). null se não for tarefa. */
async function tarefaComDono(atividadeId: string): Promise<{ negocioId: string; dono: string | null } | null> {
  const { data: t } = await db()
    .from('toledo_atividades_crm')
    .select('id, negocio_id, tipo, negocio:negocio_id(vendedor_id)')
    .eq('id', atividadeId)
    .maybeSingle()
  if (!t || t.tipo !== 'TAREFA') return null
  const dono = (t as unknown as { negocio: { vendedor_id: string | null } | null }).negocio?.vendedor_id ?? null
  return { negocioId: t.negocio_id as string, dono }
}

export async function editarTarefa(payload: { atividade_id: string; texto: string | null; data_tarefa: string }): Promise<RespostaCRM> {
  try {
    const perfil = await guard()
    const alvo = await tarefaComDono(payload.atividade_id)
    if (!alvo || !ehDono(perfil, alvo.dono)) return { ok: false, msg: 'Tarefa não encontrada.' }
    const texto = limpo(payload.texto)
    if (!texto) return { ok: false, msg: 'Escreva o que precisa ser feito.' }
    if (!payload.data_tarefa) return { ok: false, msg: 'Escolha a data da tarefa.' }

    const { error } = await db()
      .from('toledo_atividades_crm')
      .update({ texto, data_tarefa: payload.data_tarefa })
      .eq('id', payload.atividade_id)
    if (error) return { ok: false, msg: `Erro ao salvar: ${error.message}` }

    await tocar(alvo.negocioId)
    await auditar({ usuario_id: perfil.user_id, acao: 'crm.tarefa_editar', entidade: 'atividade', entidade_id: payload.atividade_id, depois: { texto, data_tarefa: payload.data_tarefa } })
    revalidatePath(`${ROTA}/${alvo.negocioId}`)
    revalidatePath('/painel/crm/tarefas')
    return { ok: true, msg: 'Tarefa atualizada.' }
  } catch (e) {
    if (e instanceof AcessoNegado) return { ok: false, msg: e.message }
    return { ok: false, msg: 'Erro inesperado ao editar a tarefa.' }
  }
}

/** Reagendar (adiar) — só troca a data, mantém o texto. Usado na agenda. */
export async function reagendarTarefa(payload: { atividade_id: string; data_tarefa: string }): Promise<RespostaCRM> {
  try {
    const perfil = await guard()
    const alvo = await tarefaComDono(payload.atividade_id)
    if (!alvo || !ehDono(perfil, alvo.dono)) return { ok: false, msg: 'Tarefa não encontrada.' }
    if (!payload.data_tarefa) return { ok: false, msg: 'Escolha a nova data.' }

    const { error } = await db().from('toledo_atividades_crm').update({ data_tarefa: payload.data_tarefa }).eq('id', payload.atividade_id)
    if (error) return { ok: false, msg: `Erro ao reagendar: ${error.message}` }

    await tocar(alvo.negocioId)
    await auditar({ usuario_id: perfil.user_id, acao: 'crm.tarefa_reagendar', entidade: 'atividade', entidade_id: payload.atividade_id, depois: { data_tarefa: payload.data_tarefa } })
    revalidatePath(`${ROTA}/${alvo.negocioId}`)
    revalidatePath('/painel/crm/tarefas')
    return { ok: true, msg: 'Tarefa reagendada.' }
  } catch (e) {
    if (e instanceof AcessoNegado) return { ok: false, msg: e.message }
    return { ok: false, msg: 'Erro inesperado ao reagendar.' }
  }
}

export async function excluirTarefa(atividadeId: string): Promise<RespostaCRM> {
  try {
    const perfil = await guard()
    const alvo = await tarefaComDono(atividadeId)
    if (!alvo || !ehDono(perfil, alvo.dono)) return { ok: false, msg: 'Tarefa não encontrada.' }

    const { error } = await db().from('toledo_atividades_crm').delete().eq('id', atividadeId)
    if (error) return { ok: false, msg: `Erro ao excluir: ${error.message}` }

    await tocar(alvo.negocioId)
    await auditar({ usuario_id: perfil.user_id, acao: 'crm.tarefa_excluir', entidade: 'atividade', entidade_id: atividadeId })
    revalidatePath(`${ROTA}/${alvo.negocioId}`)
    revalidatePath('/painel/crm/tarefas')
    return { ok: true, msg: 'Tarefa excluída.' }
  } catch (e) {
    if (e instanceof AcessoNegado) return { ok: false, msg: e.message }
    return { ok: false, msg: 'Erro inesperado ao excluir a tarefa.' }
  }
}

export async function alternarTarefa(atividadeId: string): Promise<RespostaCRM> {
  try {
    const perfil = await guard()
    const { data: t } = await db()
      .from('toledo_atividades_crm')
      .select('id, negocio_id, concluida, tipo, cadencia_etapa, cadencia_ordem, negocio:negocio_id(vendedor_id)')
      .eq('id', atividadeId)
      .maybeSingle()
    if (!t || t.tipo !== 'TAREFA') return { ok: false, msg: 'Tarefa não encontrada.' }
    // Escopo de escrita: vendedora só conclui/reabre tarefas da própria carteira.
    // Embed to-one via FK (negocio_id) → objeto no runtime; cast p/ contornar a
    // inferência do postgrest-js sem tipos gerados (padrão das pages do módulo).
    const dono = (t as unknown as { negocio: { vendedor_id: string | null } | null }).negocio?.vendedor_id ?? null
    if (!ehDono(perfil, dono)) return { ok: false, msg: 'Tarefa não encontrada.' }
    const nova = !t.concluida
    const { error } = await db()
      .from('toledo_atividades_crm')
      .update({ concluida: nova, concluida_em: nova ? new Date().toISOString() : null })
      .eq('id', atividadeId)
    if (error) return { ok: false, msg: `Erro ao atualizar: ${error.message}` }
    // 🔴 CONCLUIR TAREFA É MEXER NO LEAD (Rodrigo, 05/08/2026: "data da última
    // atualização do lead, seja mexido em tarefa, ou mexido de etapa").
    //
    // Esta era a ÚNICA ação do CRM que não tocava `atualizado_em`. O efeito:
    // a vendedora ligava para o cliente, marcava a tarefa como feita, e o card
    // continuava esfriando como se ninguém tivesse encostado nele — a
    // temperatura acusava abandono de um lead que estava sendo trabalhado.
    // Agora que a DATA aparece no card, o furo viraria mentira à vista.
    await tocar(t.negocio_id as string)
    // 🔴 CONCLUIR É O QUE FAZ A PRÓXIMA NASCER. É o motor inteiro da cadência
    // por realização: sem isto, a régua trava no primeiro toque e o resto dos
    // passos nunca vira tarefa.
    //
    // Só na conclusão, nunca ao reabrir — reabrir para corrigir um clique errado
    // não pode deixar duas tarefas da mesma régua abertas.
    if (nova && t.cadencia_etapa) {
      await nascerProximaDaCadencia(
        t.negocio_id as string,
        t.cadencia_etapa as string,
        Number(t.cadencia_ordem ?? 0),
        perfil.user_id,
      )
    }
    await auditar({ usuario_id: perfil.user_id, acao: 'crm.tarefa_toggle', entidade: 'atividade', entidade_id: atividadeId, depois: { concluida: nova } })
    revalidatePath(`${ROTA}/${t.negocio_id}`)
    revalidatePath('/painel/crm/tarefas')
    return { ok: true, msg: nova ? 'Tarefa concluída.' : 'Tarefa reaberta.' }
  } catch (e) {
    if (e instanceof AcessoNegado) return { ok: false, msg: e.message }
    return { ok: false, msg: 'Erro inesperado.' }
  }
}

// ── Produtos do negócio (compõem o valor estimado a partir do catálogo) ──────

/** Recalcula valor_estimado = soma dos subtotais dos produtos anexados. */
async function recomputarValorEstimado(negocioId: string): Promise<void> {
  const { data } = await db().from('toledo_negocio_produtos').select('subtotal').eq('negocio_id', negocioId)
  const total = somaSubtotais((data ?? []).map((r) => Number(r.subtotal)))
  await db().from('toledo_negocios').update({ valor_estimado: total, atualizado_em: new Date().toISOString() }).eq('id', negocioId)
}

/**
 * A VENDA FECHADA NÃO SE REESCREVE — a checagem, uma vez só.
 *
 * Ver `domain/venda-travada` para o porquê. Aqui é só a leitura: negócio →
 * documento → `liberado_em`. Devolve a mensagem de recusa, ou `null` quando
 * ainda dá para mexer.
 *
 * Uma consulta a mais por edição, num caminho que já faz dez. O custo de NÃO
 * fazer é o valor de uma venda fechada mudando depois do fato.
 */
async function travaDaVenda(negocioId: string): Promise<string | null> {
  const { data: neg } = await db().from('toledo_negocios').select('pedido_id').eq('id', negocioId).maybeSingle()
  if (!neg?.pedido_id) return null
  const { data: doc } = await db().from('toledo_pedidos').select('numero, liberado_em').eq('id', neg.pedido_id).maybeSingle()
  return motivoDaTrava(doc as { numero: number | null; liberado_em: string | null } | null)
}

export async function adicionarProdutoNegocio(payload: ProdutoNegocioPayload): Promise<ResultadoCRM> {
  try {
    const perfil = await guard()
    const { data: neg } = await db().from('toledo_negocios').select('vendedor_id, com_nf, tabela_preco').eq('id', payload.negocio_id).maybeSingle()
    if (!neg) return { ok: false, erro: 'Negócio não encontrado.' }
    if (!ehDono(perfil, neg.vendedor_id)) return { ok: false, erro: 'Negócio não encontrado.' }
    const trancado = await travaDaVenda(payload.negocio_id)
    if (trancado) return { ok: false, erro: trancado }
    // COM PAPEL × SEM PAPEL × REVENDA: a tabela é do NEGÓCIO, não do que o
    // form mandou. 🔴 `tabela_preco` precisa vir junto — só com o boolean,
    // `tabelaDe` devolve COM_NF para toda revenda, e o item novo sairia a
    // preço de varejo num orçamento de revenda (ver a nota em `tabelaDe`).
    const tabela = tabelaDe(neg.com_nf as boolean | null, neg.tabela_preco as string | null)

    // PEÇA POR UNIDADE (parafuso, cumieira) — outro caminho, decidido pelo CADASTRO.
    const peca = await itemPorUnidade(payload, tabela)
    if (peca && !peca.ok) return { ok: false, erro: peca.erro }
    if (peca?.ok) {
      const { data, error } = await db()
        .from('toledo_negocio_produtos')
        .insert({ negocio_id: payload.negocio_id, ...peca.linha })
        .select('id')
        .single()
      if (error || !data) return { ok: false, erro: `Erro ao adicionar produto: ${error?.message ?? 'sem retorno'}` }
      await recomputarValorEstimado(payload.negocio_id)
      await sincronizarOrcamentoDoNegocio(payload.negocio_id, perfil)
      await auditar({ usuario_id: perfil.user_id, acao: 'crm.produto_add', entidade: 'negocio', entidade_id: payload.negocio_id, depois: { produto_id: payload.produto_id, pecas: peca.pecas, subtotal: peca.linha.subtotal } })
      revalidatePath(`${ROTA}/${payload.negocio_id}`)
      return { ok: true, id: data.id }
    }

    if (!payload.produto_id && !limpo(payload.descricao)) return { ok: false, erro: 'Escolha um produto do catálogo ou descreva o item.' }
    const medidas = (payload.medidas ?? []).filter((m) => Number(m.quantidade) > 0 && Number(m.comprimento_m) > 0)
    if (medidas.length === 0) return { ok: false, erro: 'Adicione ao menos uma medida (quantidade × comprimento).' }

    // 🔴 O TETO DE COMPRIMENTO É CONFERIDO AQUI, NO SERVIDOR.
    //
    // A tela também barra, mas tela é conveniência — quem grava é este arquivo,
    // e ele é alcançável pelo ditado, pela importação e por qualquer chamada
    // que não passe pelo formulário. Foi por aqui que entrou o item de
    // `comprimento_m: 5000` no negócio ee2d71dc: dez telhas de cinco mil metros,
    // 50.000 m² de "venda" que ninguém consegue produzir nem carregar.
    for (const m of medidas) {
      const v = validarComprimento(Number(m.comprimento_m))
      if (!v.ok) return { ok: false, erro: motivoDoComprimento(v) }
    }

    // A venda de telha é por METRO LINEAR — a largura já está embutida no preço do
    // modelo (planilha "PRECIFICACAO_METRO"). Multiplicar pela largura útil, como
    // era feito antes, SUBFATURAVA todo orçamento.
    if (payload.produto_id) {
      const { data: prod } = await db().from('toledo_produtos').select('id').eq('id', payload.produto_id).maybeSingle()
      if (!prod) return { ok: false, erro: 'Produto não encontrado.' }
    }
    // Pingadeira entra no metro cobrado (domain/area.comprimentoEfetivoM):
    // 5,00 m de telha + 3 cm = 5,03 m lineares. Regra do Rodrigo (31/07).
    const qtdM = comprimentoTotal(
      medidas.map((m) => ({
        quantidade: Number(m.quantidade),
        comprimento_m: Number(m.comprimento_m),
        pingadeira: Boolean(m.pingadeira),
        pingadeira_tamanho_cm: m.tamanho_pingadeira_cm != null ? Number(m.tamanho_pingadeira_cm) : null,
      })),
    )
    if (qtdM <= 0) return { ok: false, erro: 'As medidas resultaram em 0 m — confira quantidade e comprimento.' }

    const preco = payload.preco_metro != null && Number.isFinite(payload.preco_metro) ? Number(payload.preco_metro) : null
    // A alçada roda mais abaixo, quando o preço de tabela já é conhecido: desde
    // 08/08/2026 o desconto não vem no payload, ele é DEDUZIDO do valor digitado.
    const ctxAlcada = await contextoAlcada(perfil)

    // TRAVA DO MÍNIMO no servidor. O formulário já barra, mas o cliente é
    // sugestão: quem chamar a action direto tem que bater na mesma trava.
    // PINTURA ELETROSTÁTICA — o preço vem do CADASTRO, nunca do que o cliente
    // mandou: o form é sugestão, e aceitar valor de face pelo payload deixaria
    // qualquer um pintar de graça. Snapshot do R$/m² fica gravado pra proposta
    // antiga não mudar quando a tabela mudar.
    // TRAVA DA CHAPA NUA (Rodrigo, 31/07): eletrostática só em bobina NATURAL.
    // A tela já desabilita, mas o cliente é sugestão — quem chamar a action
    // direto tem que bater na mesma trava. Fail-closed em cor desconhecida.
    const bloqueio = await validarEletrostaticaNaFace(payload)
    if (bloqueio) return { ok: false, erro: bloqueio }

    const eletro = await precosEletrostatica(payload.eletrostatica_superior, payload.eletrostatica_inferior)
    const adicionalEletro = adicionalEletrostaticoPorMetro(eletro.superior, eletro.inferior)

    // 🔴 SEM MATRIZ NÃO ENTRA — a trava do mínimo depende disto.
    //
    // Auditoria de 05/08/2026: os 4 itens do banco estavam com `tipo_telha`
    // NULL, então nunca casavam com a matriz e gravavam `preco_piso = null`.
    // O efeito era mudo e caro: `validarPrecoPraticado(x, null)` SEMPRE passa,
    // e `pisosDoOrcamento` (que alimenta o pedido) devolvia mapa vazio. Ou
    // seja, dava para vender abaixo do mínimo sem nada acusar, nas duas telas.
    //
    // A tela agora manda os valores efetivos, mas o formulário é sugestão: se
    // o produto do catálogo está ligado à matriz e o payload chega sem o par
    // tipo+máquina, isso é DADO QUEBRADO, não uma venda "livre". Recusar aqui
    // é a diferença entre um erro visível e um preço errado silencioso.
    const exigeMatriz = await produtoUsaMatriz(payload.produto_id)
    if (exigeMatriz && (!payload.tipo_telha || !payload.maquina)) {
      return {
        ok: false,
        erro: 'Não consegui identificar o modelo deste produto para buscar o preço de tabela. Escolha o produto de novo e confira a cascata antes de salvar.',
      }
    }
    // 🔴 A MESMA ORIGEM DE PREÇO QUE A TELA. Ver `precoPorInsumos`: no dia em
    // que a tela passou a calcular pelos insumos e esta action continuou lendo
    // a matriz, a vendedora via R$ 108,09 e o servidor recusava por causa do
    // mínimo de R$ 121,75 da tabela antiga. Não dava para lançar produto.
    //
    // Pelo caminho dos insumos a PINTURA já está dentro do preço (com margem),
    // então `adicionalEletro` NÃO entra de novo — seria cobrar a tinta duas
    // vezes, e o número ainda pareceria plausível.
    const tab = await precoVigenteDoItem(payload, qtdM, tabela, adicionalEletro)
    if (exigeMatriz && !tab) {
      return {
        ok: false,
        erro: `Esta combinação não existe na tabela de preço (${[payload.tipo_telha, payload.maquina, payload.espessura_mm ? `${payload.espessura_mm}mm` : null, payload.cor_interna, payload.cor_externa].filter(Boolean).join(' · ')}). Confira as opções ou fale com o Kaique.`,
      }
    }
    // ─── O VALOR PRATICADO É O QUE A VENDEDORA DIGITOU ──────────────────────
    //
    // DECISÃO (Rodrigo, 08/08/2026): "nem precisa ter a questão do desconto.
    // Apenas mostrar o valor ideal e o valor mínimo (sistema travar no mínimo)".
    //
    // Antes a tela mandava o preço de TABELA em `preco_metro` e um desconto em
    // %, e o subtotal saía de metros × tabela × (1 − desconto). Agora
    // `preco_metro` É o valor cobrado e o desconto vai a zero.
    //
    // ⚠️ ISSO É PRECISÃO, NÃO ARRUMAÇÃO. Converter R$ 100,00 para "4,943% sobre
    // R$ 105,20" e reconstruir o valor depois devolve R$ 99,99996 — R$ 0,03 de
    // diferença num pedido de 800 m, entre o que ela combinou e o que o
    // documento cobra. Guardando o valor, não há volta e não há erro.
    if (tab) {
      const vp = validarPrecoPraticado(preco ?? 0, tab.piso)
      if (!vp.ok) return { ok: false, erro: vp.motivo }
    }

    // 🔴 A ALÇADA NÃO BARRA MAIS O ORÇAMENTO — O MÍNIMO É A ÚNICA PAREDE.
    //
    // Bloquear aqui deixou as QUATRO vendedoras sem conseguir vender um centavo
    // abaixo da tabela: todas estão com `alcada_desconto_pct = 0`, e
    // `tetoEfetivo` trata 0 como teto zero (só `null` é "sem limite"). A tela
    // anunciava "valor mínimo R$ 113,82" e o servidor recusava com "você não tem
    // alçada" — mensagem que nem fala do mínimo.
    //
    // Contraria duas decisões registradas, e é por isso que sai:
    //   Rodrigo, 08/08/2026 — "sistema travar no valor mínimo e não conseguir
    //     abaixar mais do que aquilo". Uma parede, não duas.
    //   pedidos/shared.ts (31/07) — "estourar a alçada NÃO barra mais o
    //     orçamento: vira pedido de aprovação. O bloqueio duro empurrava a
    //     negociação pra fora do sistema."
    //
    // O percentual continua sendo calculado e gravado em `desconto_solicitado`
    // para a mesa do Kaique decidir na liberação — quem segura a venda é o piso,
    // que `validarPrecoPraticado` já aplicou logo acima.
    const descontoParaAlcada = tab ? descontoEquivalente(preco ?? 0, tab.cheio) : 0
    const estouraAlcada = !validarDesconto(descontoParaAlcada, ctxAlcada).ok

    const desconto = 0
    const subtotal = subtotalProdutoCRM(qtdM, preco, desconto)
    const medidasLimpa = medidas.map((m) => ({
      quantidade: Number(m.quantidade),
      comprimento_m: Number(m.comprimento_m),
      pingadeira: Boolean(m.pingadeira),
      tamanho_pingadeira_cm:
        m.pingadeira && m.tamanho_pingadeira_cm != null && Number.isFinite(Number(m.tamanho_pingadeira_cm))
          ? Number(m.tamanho_pingadeira_cm)
          : null,
    }))

    const { data, error } = await db()
      .from('toledo_negocio_produtos')
      .insert({
        negocio_id: payload.negocio_id,
        produto_id: payload.produto_id,
        descricao: limpo(payload.descricao),
        acabamento: limpo(payload.acabamento),
        medidas: medidasLimpa,
        quantidade_m: qtdM,
        unidade: 'M',
        preco_metro: preco,
        tipo_telha: limpo(payload.tipo_telha),
        maquina: limpo(payload.maquina),
        espessura_mm: payload.espessura_mm ?? null,
        cor_interna: limpo(payload.cor_interna),
        cor_externa: limpo(payload.cor_externa),
        preco_cheio: tab?.cheio ?? null,
        preco_piso: tab?.piso ?? null,
        // Em qual tabela ESTE preço foi puxado. Cópia histórica: virar o check do
        // negócio depois não pode deixar o item com preço de uma e rótulo de outra.
        com_nf: comNfDe(tabela),
        // Pintura por face + SNAPSHOT do R$/m² de cada uma: mudar a tabela de
        // cores depois não pode reescrever proposta já enviada ao cliente.
        eletrostatica_superior: limpo(payload.eletrostatica_superior),
        eletrostatica_inferior: limpo(payload.eletrostatica_inferior),
        eletrostatica_preco_sup_m2: eletro.superior,
        eletrostatica_preco_inf_m2: eletro.inferior,
        desconto_pct: desconto,
        subtotal,
        // 🔴 O CUSTO CONGELA AQUI, e nunca mais muda.
        //
        // Kaique, 18/08/2026: "se alterar, o sistema tem que manter o que foi
        // para trás daquela data — senão distorce todo o período."
        //
        // O custo JÁ foi calculado acima para formar o preço (`tab.custo`, que
        // `precoVigenteDoItem` devolve junto com `cheio`/`piso`); aqui ele só é
        // gravado. Recalcular na hora do relatório faria o DRE de julho sair com
        // a bobina de agosto, e a margem histórica mudaria sozinha a cada
        // reajuste de aço — sem ninguém notar, porque os dois números parecem
        // certos. Ver `custo-historico.ts` para quem lê isto depois.
        //
        // ⚠️ Item pela MATRIZ (tabela pronta, sem composição) ou item livre fica
        // com custo NULO, de propósito: não há de onde tirar o custo, e gravar
        // zero viraria margem de 100% no DRE.
        custo_liquido_m: tab?.custo?.liquido ?? null,
        custo_bruto_m: tab?.custo?.bruto ?? null,
        custo_congelado_em: tab?.custo ? new Date().toISOString() : null,
      })
      .select('id')
      .single()
    if (error || !data) return { ok: false, erro: `Erro ao adicionar produto: ${error?.message ?? 'sem retorno'}` }

    await recomputarValorEstimado(payload.negocio_id)
    // FUNIL E ORÇAMENTO SÃO A MESMA VENDA: mexeu no produto, o orçamento reflete.
    await sincronizarOrcamentoDoNegocio(payload.negocio_id, perfil)
    await auditar({ usuario_id: perfil.user_id, acao: 'crm.produto_add', entidade: 'negocio', entidade_id: payload.negocio_id, depois: { produto_id: payload.produto_id, metros: qtdM, subtotal } })
    revalidatePath(`${ROTA}/${payload.negocio_id}`)
    return { ok: true, id: data.id }
  } catch (e) {
    return erro(e, 'Falha ao adicionar produto')
  }
}

export async function editarProdutoNegocio(produtoNegocioId: string, payload: ProdutoNegocioPayload): Promise<ResultadoCRM> {
  try {
    const perfil = await guard()
    const { data: pn } = await db().from('toledo_negocio_produtos').select('negocio_id').eq('id', produtoNegocioId).maybeSingle()
    if (!pn) return { ok: false, erro: 'Produto não encontrado.' }
    const { data: neg } = await db().from('toledo_negocios').select('vendedor_id, com_nf, tabela_preco').eq('id', pn.negocio_id).maybeSingle()
    if (!neg || !ehDono(perfil, neg.vendedor_id)) return { ok: false, erro: 'Negócio não encontrado.' }
    const trancado = await travaDaVenda(pn.negocio_id as string)
    if (trancado) return { ok: false, erro: trancado }
    // COM PAPEL × SEM PAPEL × REVENDA: a tabela é do NEGÓCIO, não do que o
    // form mandou. 🔴 `tabela_preco` precisa vir junto — só com o boolean,
    // `tabelaDe` devolve COM_NF para toda revenda, e o item novo sairia a
    // preço de varejo num orçamento de revenda (ver a nota em `tabelaDe`).
    const tabela = tabelaDe(neg.com_nf as boolean | null, neg.tabela_preco as string | null)

    // PEÇA POR UNIDADE — o mesmo desvio do lançamento. Editar pode trocar telha
    // por peça (e vice-versa): a linha é regravada inteira nos dois caminhos.
    const peca = await itemPorUnidade(payload, tabela)
    if (peca && !peca.ok) return { ok: false, erro: peca.erro }
    if (peca?.ok) {
      const { error } = await db().from('toledo_negocio_produtos').update(peca.linha).eq('id', produtoNegocioId)
      if (error) return { ok: false, erro: `Erro ao salvar: ${error.message}` }
      await recomputarValorEstimado(pn.negocio_id)
      await sincronizarOrcamentoDoNegocio(pn.negocio_id, perfil)
      await auditar({ usuario_id: perfil.user_id, acao: 'crm.produto_editar', entidade: 'negocio', entidade_id: pn.negocio_id, depois: { produto_negocio_id: produtoNegocioId, pecas: peca.pecas, subtotal: peca.linha.subtotal } })
      revalidatePath(`${ROTA}/${pn.negocio_id}`)
      return { ok: true, id: produtoNegocioId }
    }

    if (!payload.produto_id && !limpo(payload.descricao)) return { ok: false, erro: 'Escolha um produto do catálogo ou descreva o item.' }
    const medidas = (payload.medidas ?? []).filter((m) => Number(m.quantidade) > 0 && Number(m.comprimento_m) > 0)
    if (medidas.length === 0) return { ok: false, erro: 'Adicione ao menos uma medida (quantidade × comprimento).' }

    // 🔴 O TETO DE COMPRIMENTO É CONFERIDO AQUI, NO SERVIDOR.
    //
    // A tela também barra, mas tela é conveniência — quem grava é este arquivo,
    // e ele é alcançável pelo ditado, pela importação e por qualquer chamada
    // que não passe pelo formulário. Foi por aqui que entrou o item de
    // `comprimento_m: 5000` no negócio ee2d71dc: dez telhas de cinco mil metros,
    // 50.000 m² de "venda" que ninguém consegue produzir nem carregar.
    for (const m of medidas) {
      const v = validarComprimento(Number(m.comprimento_m))
      if (!v.ok) return { ok: false, erro: motivoDoComprimento(v) }
    }
    // A venda de telha é por METRO LINEAR — a largura já está embutida no preço do
    // modelo (planilha "PRECIFICACAO_METRO"). Multiplicar pela largura útil, como
    // era feito antes, SUBFATURAVA todo orçamento.
    if (payload.produto_id) {
      const { data: prod } = await db().from('toledo_produtos').select('id').eq('id', payload.produto_id).maybeSingle()
      if (!prod) return { ok: false, erro: 'Produto não encontrado.' }
    }
    // Pingadeira entra no metro cobrado (domain/area.comprimentoEfetivoM):
    // 5,00 m de telha + 3 cm = 5,03 m lineares. Regra do Rodrigo (31/07).
    const qtdM = comprimentoTotal(
      medidas.map((m) => ({
        quantidade: Number(m.quantidade),
        comprimento_m: Number(m.comprimento_m),
        pingadeira: Boolean(m.pingadeira),
        pingadeira_tamanho_cm: m.tamanho_pingadeira_cm != null ? Number(m.tamanho_pingadeira_cm) : null,
      })),
    )
    if (qtdM <= 0) return { ok: false, erro: 'As medidas resultaram em 0 m — confira quantidade e comprimento.' }
    const preco = payload.preco_metro != null && Number.isFinite(payload.preco_metro) ? Number(payload.preco_metro) : null
    // A alçada roda mais abaixo, quando o preço de tabela já é conhecido: desde
    // 08/08/2026 o desconto não vem no payload, ele é DEDUZIDO do valor digitado.
    const ctxAlcada = await contextoAlcada(perfil)

    // TRAVA DO MÍNIMO no servidor. O formulário já barra, mas o cliente é
    // sugestão: quem chamar a action direto tem que bater na mesma trava.
    // PINTURA ELETROSTÁTICA — o preço vem do CADASTRO, nunca do que o cliente
    // mandou: o form é sugestão, e aceitar valor de face pelo payload deixaria
    // qualquer um pintar de graça. Snapshot do R$/m² fica gravado pra proposta
    // antiga não mudar quando a tabela mudar.
    // TRAVA DA CHAPA NUA (Rodrigo, 31/07): eletrostática só em bobina NATURAL.
    // A tela já desabilita, mas o cliente é sugestão — quem chamar a action
    // direto tem que bater na mesma trava. Fail-closed em cor desconhecida.
    const bloqueio = await validarEletrostaticaNaFace(payload)
    if (bloqueio) return { ok: false, erro: bloqueio }

    const eletro = await precosEletrostatica(payload.eletrostatica_superior, payload.eletrostatica_inferior)
    const adicionalEletro = adicionalEletrostaticoPorMetro(eletro.superior, eletro.inferior)

    // 🔴 SEM MATRIZ NÃO ENTRA — a trava do mínimo depende disto.
    //
    // Auditoria de 05/08/2026: os 4 itens do banco estavam com `tipo_telha`
    // NULL, então nunca casavam com a matriz e gravavam `preco_piso = null`.
    // O efeito era mudo e caro: `validarPrecoPraticado(x, null)` SEMPRE passa,
    // e `pisosDoOrcamento` (que alimenta o pedido) devolvia mapa vazio. Ou
    // seja, dava para vender abaixo do mínimo sem nada acusar, nas duas telas.
    //
    // A tela agora manda os valores efetivos, mas o formulário é sugestão: se
    // o produto do catálogo está ligado à matriz e o payload chega sem o par
    // tipo+máquina, isso é DADO QUEBRADO, não uma venda "livre". Recusar aqui
    // é a diferença entre um erro visível e um preço errado silencioso.
    const exigeMatriz = await produtoUsaMatriz(payload.produto_id)
    if (exigeMatriz && (!payload.tipo_telha || !payload.maquina)) {
      return {
        ok: false,
        erro: 'Não consegui identificar o modelo deste produto para buscar o preço de tabela. Escolha o produto de novo e confira a cascata antes de salvar.',
      }
    }
    const tab = await precoVigenteDoItem(payload, qtdM, tabela, adicionalEletro)
    if (exigeMatriz && !tab) {
      return {
        ok: false,
        erro: `Esta combinação não existe na tabela de preço (${[payload.tipo_telha, payload.maquina, payload.espessura_mm ? `${payload.espessura_mm}mm` : null, payload.cor_interna, payload.cor_externa].filter(Boolean).join(' · ')}). Confira as opções ou fale com o Kaique.`,
      }
    }
    // Mesma regra do lançamento: o valor digitado É o preço praticado, e o
    // desconto é deduzido dele só para a alçada. Ver o comentário longo lá.
    if (tab) {
      const vp = validarPrecoPraticado(preco ?? 0, tab.piso)
      if (!vp.ok) return { ok: false, erro: vp.motivo }
    }
    // Ver a nota longa no lançamento: a alçada não barra, o mínimo barra.
    const descontoParaAlcada = tab ? descontoEquivalente(preco ?? 0, tab.cheio) : 0
    const estouraAlcada = !validarDesconto(descontoParaAlcada, ctxAlcada).ok

    const desconto = 0
    const subtotal = subtotalProdutoCRM(qtdM, preco, desconto)
    const medidasLimpa = medidas.map((m) => ({
      quantidade: Number(m.quantidade),
      comprimento_m: Number(m.comprimento_m),
      pingadeira: Boolean(m.pingadeira),
      tamanho_pingadeira_cm:
        m.pingadeira && m.tamanho_pingadeira_cm != null && Number.isFinite(Number(m.tamanho_pingadeira_cm)) ? Number(m.tamanho_pingadeira_cm) : null,
    }))

    const { error } = await db()
      .from('toledo_negocio_produtos')
      .update({
        produto_id: payload.produto_id,
        descricao: limpo(payload.descricao),
        acabamento: limpo(payload.acabamento),
        medidas: medidasLimpa,
        quantidade_m: qtdM,
        unidade: 'M',
        preco_metro: preco,
        tipo_telha: limpo(payload.tipo_telha),
        maquina: limpo(payload.maquina),
        espessura_mm: payload.espessura_mm ?? null,
        cor_interna: limpo(payload.cor_interna),
        cor_externa: limpo(payload.cor_externa),
        preco_cheio: tab?.cheio ?? null,
        preco_piso: tab?.piso ?? null,
        // Em qual tabela ESTE preço foi puxado. Cópia histórica: virar o check do
        // negócio depois não pode deixar o item com preço de uma e rótulo de outra.
        com_nf: comNfDe(tabela),
        // Pintura por face + SNAPSHOT do R$/m² de cada uma: mudar a tabela de
        // cores depois não pode reescrever proposta já enviada ao cliente.
        eletrostatica_superior: limpo(payload.eletrostatica_superior),
        eletrostatica_inferior: limpo(payload.eletrostatica_inferior),
        eletrostatica_preco_sup_m2: eletro.superior,
        eletrostatica_preco_inf_m2: eletro.inferior,
        desconto_pct: desconto,
        subtotal,
        // 🔴 O CUSTO CONGELA AQUI, e nunca mais muda. Ver a nota gêmea em
        // `adicionarProdutoNegocio` — mesma regra, mesmo motivo (Kaique,
        // 18/08/2026). Editar o item é uma nova gravação: o custo re-congela na
        // data desta edição, não fica preso ao valor do lançamento original.
        custo_liquido_m: tab?.custo?.liquido ?? null,
        custo_bruto_m: tab?.custo?.bruto ?? null,
        custo_congelado_em: tab?.custo ? new Date().toISOString() : null,
      })
      .eq('id', produtoNegocioId)
    if (error) return { ok: false, erro: `Erro ao salvar: ${error.message}` }

    await recomputarValorEstimado(pn.negocio_id)
    await sincronizarOrcamentoDoNegocio(pn.negocio_id, perfil)
    await auditar({ usuario_id: perfil.user_id, acao: 'crm.produto_editar', entidade: 'negocio', entidade_id: pn.negocio_id, depois: { produto_negocio_id: produtoNegocioId, metros: qtdM, subtotal } })
    revalidatePath(`${ROTA}/${pn.negocio_id}`)
    return { ok: true, id: produtoNegocioId }
  } catch (e) {
    return erro(e, 'Falha ao editar produto')
  }
}

export async function removerProdutoNegocio(negocioId: string, produtoNegocioId: string): Promise<RespostaCRM> {
  try {
    const perfil = await guard()
    const { data: neg } = await db().from('toledo_negocios').select('vendedor_id').eq('id', negocioId).maybeSingle()
    if (!neg || !ehDono(perfil, neg.vendedor_id)) return { ok: false, msg: 'Negócio não encontrado.' }
    const trancado = await travaDaVenda(negocioId)
    if (trancado) return { ok: false, msg: trancado }

    const { error } = await db().from('toledo_negocio_produtos').delete().eq('id', produtoNegocioId).eq('negocio_id', negocioId)
    if (error) return { ok: false, msg: `Erro ao remover: ${error.message}` }

    await recomputarValorEstimado(negocioId)
    await sincronizarOrcamentoDoNegocio(negocioId, perfil)
    await auditar({ usuario_id: perfil.user_id, acao: 'crm.produto_remover', entidade: 'negocio', entidade_id: negocioId, depois: { item: produtoNegocioId } })
    revalidatePath(`${ROTA}/${negocioId}`)
    return { ok: true, msg: 'Produto removido.' }
  } catch (e) {
    if (e instanceof AcessoNegado) return { ok: false, msg: e.message }
    return { ok: false, msg: 'Erro inesperado ao remover produto.' }
  }
}

// ── Editar dados do negócio ──────────────────────────────────────────────────

export async function editarNegocio(payload: EditarNegocioPayload): Promise<RespostaCRM> {
  try {
    const perfil = await guard()
    const { data: neg } = await db().from('toledo_negocios').select('vendedor_id').eq('id', payload.negocio_id).maybeSingle()
    if (!neg || !ehDono(perfil, neg.vendedor_id)) return { ok: false, msg: 'Negócio não encontrado.' }

    const patch: Record<string, unknown> = {
      origem: limpo(payload.origem),
      cidade: limpo(payload.cidade),
      contato_nome: limpo(payload.contato_nome),
      contato_telefone: limpo(payload.contato_telefone),
      previsao_fechamento:
        payload.previsao_fechamento && /^\d{4}-\d{2}-\d{2}$/.test(payload.previsao_fechamento) ? payload.previsao_fechamento : null,
      atualizado_em: new Date().toISOString(),
    }
    // valor_estimado manual só vale quando NÃO há produtos anexados (senão é calculado).
    const { count } = await db().from('toledo_negocio_produtos').select('id', { count: 'exact', head: true }).eq('negocio_id', payload.negocio_id)
    if (!count || count === 0) {
      const v = payload.valor_estimado
      patch.valor_estimado = v != null && Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : null
    }

    const { error } = await db().from('toledo_negocios').update(patch).eq('id', payload.negocio_id)
    if (error) return { ok: false, msg: `Erro ao salvar: ${error.message}` }

    await auditar({ usuario_id: perfil.user_id, acao: 'negocio.editar', entidade: 'negocio', entidade_id: payload.negocio_id, depois: patch })
    revalidatePath(ROTA)
    revalidatePath(`${ROTA}/${payload.negocio_id}`)
    return { ok: true, msg: 'Negócio atualizado.' }
  } catch (e) {
    if (e instanceof AcessoNegado) return { ok: false, msg: e.message }
    return { ok: false, msg: 'Erro inesperado ao editar o negócio.' }
  }
}


/**
 * Preço de tabela do item a partir da cascata escolhida (mapa mental 2.1).
 * Devolve null quando a combinação não foi informada ou não existe na matriz —
 * aí o preço segue manual, como era antes, e quem segura é a alçada.
 */
/**
 * TRAVA DA CHAPA NUA: só se pinta bobina NATURAL.
 *
 * REGRA (Rodrigo, 31/07/2026): "se for cor de bobina PRÉ-PINTADA, somente
 * liberar pintura eletrostática se for material NATURAL" — dito para a cor
 * interna e repetido para a externa, ou seja, vale POR FACE.
 *
 * A bobina pré-pintada sai da siderúrgica com a tinta curada em forno; jogar
 * eletrostática por cima é retrabalho que não adere. Barrar aqui evita vender
 * o que a fábrica não entrega.
 *
 * Devolve a mensagem de erro, ou `null` quando está tudo liberado.
 */
async function validarEletrostaticaNaFace(sel: {
  cor_interna?: string | null
  cor_externa?: string | null
  tipo_telha?: string | null
  eletrostatica_superior?: string | null
  eletrostatica_inferior?: string | null
}): Promise<string | null> {
  const querSup = Boolean(String(sel.eletrostatica_superior ?? '').trim())
  const querInf = Boolean(String(sel.eletrostatica_inferior ?? '').trim())
  if (!querSup && !querInf) return null

  const { data } = await db().from('toledo_cores').select('nome, tipo').in('tipo', ['NATURAL', 'PP']).eq('ativo', true)
  const cores = ((data ?? []) as { nome: string; tipo: string }[]).map((c) => ({ nome: c.nome, tipo: c.tipo }))
  const porCor = facesPintaveis({ cor_interna: sel.cor_interna, cor_externa: sel.cor_externa }, cores)

  // 🔴 A FACE TEM QUE EXISTIR, não só ser de chapa nua.
  //
  // `facesPintaveis` só olha a cor da bobina. No TERMOFORRO a chapa de baixo é o
  // forro acabado: ela passava na regra da chapa nua, entrava na composição com
  // margem (+R$ 18/m) e saía impressa para o cliente como "Pintura
  // eletrostática: FACE INFERIOR" — uma OP que a fábrica não executa.
  //
  // `facesPintaveisDoTipo` já combinava as duas regras desde 07/08 e não estava
  // ligada em lugar nenhum. Aqui é o fail-closed do servidor; a tela faz igual.
  const porTipo = facesPintaveisDoTipo(
    tipoPorId(sel.tipo_telha),
    { tipo: String(sel.tipo_telha ?? ''), maquina: '' },
    () => true,
  )
  const pode = {
    superior: porCor.superior && porTipo.superior,
    inferior: porCor.inferior && porTipo.inferior,
  }

  if (querSup && !pode.superior) {
    return porTipo.superior
      ? `Face superior: ${motivoBloqueio(sel.cor_externa || sel.cor_interna)}`
      : 'Este tipo de telha não tem face superior pintável.'
  }
  if (querInf && !pode.inferior) {
    return porTipo.inferior
      ? `Face inferior: ${motivoBloqueio(sel.cor_interna || sel.cor_externa)}`
      : 'Este tipo de telha não tem face inferior para pintar — embaixo é o forro acabado.'
  }
  return null
}

/**
 * R$/m² de cada face, LIDO DO CADASTRO pelo nome da cor.
 *
 * Nunca confia no valor que veio da tela: o form manda só o NOME, e o preço
 * sai daqui. Cor inexistente, inativa ou sem preço vira null — pintar de graça
 * seria pior que recusar.
 */
async function precosEletrostatica(
  corSuperior: string | null | undefined,
  corInferior: string | null | undefined,
): Promise<{ superior: number | null; inferior: number | null }> {
  const nomes = [corSuperior, corInferior].filter((c): c is string => !!c && c.trim() !== '')
  if (nomes.length === 0) return { superior: null, inferior: null }
  const { data } = await db()
    .from('toledo_cores')
    .select('nome, preco_adicional_m2')
    .eq('tipo', 'ELETROSTATICA')
    .eq('ativo', true)
    .in('nome', nomes)
  const mapa = new Map(
    ((data ?? []) as { nome: string; preco_adicional_m2: number | string | null }[])
      .filter((c) => c.preco_adicional_m2 != null && Number(c.preco_adicional_m2) > 0)
      .map((c) => [c.nome, Number(c.preco_adicional_m2)]),
  )
  return {
    superior: corSuperior ? mapa.get(corSuperior) ?? null : null,
    inferior: corInferior ? mapa.get(corInferior) ?? null : null,
  }
}

/**
 * TROCA A TABELA DO NEGÓCIO — com papel ↔ sem papel — e REPRECIFICA o que já
 * está anexado.
 *
 * PEDIDO (Rodrigo, 04/08/2026): "um CHECKzinho… se SEM NF → VALOR menor da
 * planilha. COM NF → Valor maior."
 *
 * ⚠️ Trocar sem repreçar seria pior que não ter o check: o orçamento ficaria
 * marcado "sem papel" com os preços de com nota, e ninguém veria a diferença até
 * o cliente receber o PDF. Aqui a troca arrasta os itens junto.
 *
 * O DESCONTO de cada item é PRESERVADO. Ele é negociação da vendedora com o
 * cliente, não consequência da tabela — zerar na troca apagaria decisão humana.
 *
 * O que NÃO dá para repreçar fica intacto e é CONTADO na resposta:
 *   · item livre (sem linha na matriz) — nunca teve preço de tabela
 *   · produto sem preço na tabela nova — TERMOPIR TM40/1100 só existe com nota
 * Silenciar isso deixaria um orçamento misto passando por homogêneo.
 */
export async function definirTabelaPrecoNegocio(negocioId: string, escolha: TabelaPreco): Promise<ResultadoCRM> {
  try {
    const perfil = await guard()
    const { data: neg } = await db()
      .from('toledo_negocios')
      .select('vendedor_id, com_nf, tabela_preco, cartao_parcelas')
      .eq('id', negocioId)
      .maybeSingle()
    if (!neg || !ehDono(perfil, neg.vendedor_id)) return { ok: false, erro: 'Negócio não encontrado.' }
    // 🔴 A MAIS PERIGOSA DAS QUATRO: esta REPRECIFICA os itens pela régua de
    // HOJE. Numa venda já liberada, era o aumento do aço reescrevendo o que o
    // cliente comprou semana passada — exatamente o que o sistema antigo fazia.
    const trancado = await travaDaVenda(negocioId)
    if (trancado) return { ok: false, erro: trancado }

    const tabela = escolha
    const anterior = tabelaDe(neg.com_nf as boolean | null, neg.tabela_preco as string | null)

    // 🔴 CARTÃO É SEMPRE COM PAPEL. Ir para sem papel com a condição de cartão
    // gravada deixaria o orçamento anunciando parcelamento sobre o preço sem
    // nota. BARRA em vez de apagar a condição sozinha: quem combinou 5x com o
    // cliente precisa decidir tirar o cartão, não descobrir depois que sumiu. A
    // constraint da migration 073 recusaria o update de qualquer forma — aqui a
    // vendedora recebe a frase em vez do erro do banco.
    if (tabela === 'SEM_NF' && neg.cartao_parcelas != null) {
      return {
        ok: false,
        erro: `Este orçamento está no cartão em ${neg.cartao_parcelas}x, e cartão é sempre com papel. Tire o cartão antes de trocar para S/ Papel.`,
      }
    }

    // 🔴 REVENDA SÓ SE ELA EXISTIR. A tela esconde o botão quando os markups não
    // estão configurados, mas esconder não é impedir — esta action é chamável
    // por qualquer request. Sem a guarda, marcar revenda cairia no preço com
    // papel (ver `precoCalculado`) e a venda ficaria registrada como revenda
    // cobrando varejo: número certo na tabela errada, que ninguém confere.
    if (tabela === 'REVENDA') {
      const cat = await carregarCatalogo()
      if (!cat.margens.revenda) {
        return { ok: false, erro: 'A tabela Revenda ainda não tem markup configurado — defina em Cadastros → Margens.' }
      }
    }

    const { error: errNeg } = await db()
      .from('toledo_negocios')
      .update({ com_nf: comNfDe(tabela), tabela_preco: tabela, atualizado_em: new Date().toISOString() })
      .eq('id', negocioId)
    if (errNeg) return { ok: false, erro: `Erro ao trocar a tabela: ${errNeg.message}` }

    const { data: itens } = await db()
      .from('toledo_negocio_produtos')
      .select(
        'id, quantidade_m, unidade, preco_metro, preco_cheio, desconto_pct, tipo_telha, maquina, espessura_mm, cor_interna, cor_externa, eletrostatica_superior, eletrostatica_inferior, eletrostatica_preco_sup_m2, eletrostatica_preco_inf_m2',
      )
      .eq('negocio_id', negocioId)

    let reprecados = 0
    let semPrecoNaTabela = 0
    let livres = 0

    for (const it of (itens ?? []) as Record<string, unknown>[]) {
      const qtdM = Number(it.quantidade_m)
      if (!Number.isFinite(qtdM) || qtdM <= 0) continue
      // PARAFUSO: "o mesmo preço nas três tabelas" (Rodrigo, 15/09/2026). Não há o
      // que repreçar, e contá-lo como "item livre mantido" faria o aviso sugerir
      // que ficou algo para conferir. A CUMIEIRA segue abaixo: ela tem tipo e
      // perfil, e o preço dela é o metro da Telha Simples na tabela nova — com
      // `qtdM` = peças, a mesma conta vale.
      if (unidadeDe(it.unidade) === 'UN' && !it.tipo_telha) continue
      if (!it.tipo_telha || !it.maquina) {
        livres++
        continue
      }
      // A pintura usa o SNAPSHOT gravado no item, não a tabela de cores de hoje:
      // trocar com papel por sem papel não é motivo para reajustar a tinta.
      // ⚠️ Isso vale para o caminho da MATRIZ. Pelos insumos a tinta entra na
      // composição pelo NOME da cor e leva a margem junto — não dá para injetar
      // um valor histórico no meio do cálculo sem reescrever a composição, e
      // trocar a tabela do negócio já é um reajuste assumido de qualquer forma.
      const adicionalSnapshot = adicionalEletrostaticoPorMetro(
        it.eletrostatica_preco_sup_m2 != null ? Number(it.eletrostatica_preco_sup_m2) : null,
        it.eletrostatica_preco_inf_m2 != null ? Number(it.eletrostatica_preco_inf_m2) : null,
      )
      const comTinta = await precoVigenteDoItem(
        {
          negocio_id: negocioId,
          produto_id: null,
          descricao: null,
          acabamento: null,
          medidas: [],
          preco_metro: null,
          desconto_pct: 0,
          tipo_telha: String(it.tipo_telha),
          maquina: String(it.maquina),
          espessura_mm: it.espessura_mm != null ? Number(it.espessura_mm) : null,
          cor_interna: (it.cor_interna as string | null) ?? null,
          cor_externa: (it.cor_externa as string | null) ?? null,
          eletrostatica_superior: (it.eletrostatica_superior as string | null) ?? null,
          eletrostatica_inferior: (it.eletrostatica_inferior as string | null) ?? null,
        },
        qtdM,
        tabela,
        adicionalSnapshot,
      )
      if (!comTinta) {
        semPrecoNaTabela++
        continue
      }
      // 🔴 A NEGOCIAÇÃO NÃO PODE SER APAGADA PELA TROCA DE TABELA.
      //
      // Este bloco preservava o que a vendedora tinha combinado lendo
      // `desconto_pct` — que desde 08/08/2026 é sempre ZERO, porque a negociação
      // passou a viver no VALOR (`preco_metro`). O efeito era que trocar o check
      // "com papel / sem papel" devolvia o item ao preço CHEIO de tabela e
      // descartava o valor fechado com o cliente. Uma tecla.
      //
      // O que se preserva agora é o ABATIMENTO EM R$/m que ela tinha dado. Vale
      // para os dois formatos: no registro novo o abatimento sai de
      // (cheio − praticado); no antigo, `precoPraticado` resolve o percentual
      // primeiro. Item vendido no cheio continua no cheio.
      const abatimento = Math.max(
        0,
        Number(it.preco_cheio ?? it.preco_metro ?? 0) - precoPraticado(it as never),
      )
      // O abatimento não pode furar o mínimo da tabela NOVA — se o piso subiu,
      // o desconto encolhe até ele em vez de virar venda abaixo do permitido.
      const novoPraticado = Math.max(
        comTinta.piso ?? 0,
        Math.round((comTinta.cheio - abatimento) * 100) / 100,
      )

      const { error } = await db()
        .from('toledo_negocio_produtos')
        .update({
          preco_metro: novoPraticado,
          preco_cheio: comTinta.cheio,
          preco_piso: comTinta.piso,
          com_nf: comNfDe(tabela),
          // Desconto zero: a negociação está no valor, não no percentual.
          desconto_pct: 0,
          subtotal: subtotalProdutoCRM(qtdM, novoPraticado, 0),
          // 🔴 O CUSTO RECONGELA AQUI TAMBÉM.
          //
          // Trocar C/Papel ↔ S/Papel é uma NOVA decisão de preço, tomada nesta
          // data — o preço acima já é recalculado com o cadastro de hoje. Se o
          // custo ficasse com o valor antigo (ou `null`, em item anterior à
          // migration 063), o item passaria a ter preço de hoje com custo de
          // ontem: exatamente a distorção que esta fatia inteira existe para
          // matar. `comTinta.custo` é o de ESTE item (o loop chama
          // `precoVigenteDoItem` por item, não em lote), então cada linha
          // recongela com o seu próprio número, não o do primeiro da lista.
          custo_liquido_m: comTinta.custo?.liquido ?? null,
          custo_bruto_m: comTinta.custo?.bruto ?? null,
          custo_congelado_em: comTinta.custo ? new Date().toISOString() : null,
        })
        .eq('id', String(it.id))
      if (!error) reprecados++
    }

    await recomputarValorEstimado(negocioId)
    await sincronizarOrcamentoDoNegocio(negocioId, perfil)

    await auditar({
      usuario_id: perfil.user_id,
      acao: 'crm.tabela_preco_definir',
      entidade: 'toledo_negocios',
      entidade_id: negocioId,
      antes: { tabela: anterior },
      depois: { tabela, itens_reprecados: reprecados, sem_preco: semPrecoNaTabela, livres },
    })
    revalidatePath(`${ROTA}/${negocioId}`)
    revalidatePath(ROTA)

    // ⚠️ TROCA QUE NÃO MUDA PREÇO NENHUM É UM PROBLEMA, NÃO UM SUCESSO.
    //
    // Rodrigo, 05/08/2026: "valor não tá mudando, com papel ou sem papel…
    // tá errado?" — e estava: os itens tinham sido gravados sem `tipo_telha`
    // (bug corrigido no mesmo dia), então não casavam com a matriz e eram
    // mantidos em silêncio. A mensagem dizia "Tabela: Sem papel." e pronto,
    // como se tudo tivesse dado certo.
    //
    // Agora, quando existem produtos e NENHUM foi repreçado, a resposta diz
    // isso na cara — o vendedor precisa saber que o valor na tela NÃO é o da
    // tabela que ele acabou de escolher.
    const totalItens = reprecados + semPrecoNaTabela + livres
    if (totalItens > 0 && reprecados === 0) {
      return {
        ok: true,
        id: negocioId,
        aviso:
          `Tabela: ${ROTULO_TABELA[tabela]} — mas NENHUM produto foi repreçado. ` +
          `Os valores na tela continuam os de antes. Edite cada produto e confira a cascata (tipo, modelo, espessura e cores).`,
      }
    }

    const partes = [`Tabela: ${ROTULO_TABELA[tabela]}.`]
    if (reprecados > 0) partes.push(`${reprecados} produto(s) repreçado(s).`)
    if (semPrecoNaTabela > 0)
      partes.push(`⚠️ ${semPrecoNaTabela} sem preço nessa tabela — ficaram com o valor ANTERIOR, confira antes de enviar.`)
    if (livres > 0) partes.push(`${livres} item(ns) livre(s) mantido(s).`)
    return { ok: true, id: negocioId, aviso: partes.join(' ') }
  } catch (e) {
    if (e instanceof AcessoNegado) return { ok: false, erro: 'Sem permissão.' }
    return { ok: false, erro: `Erro ao trocar a tabela: ${e instanceof Error ? e.message : 'desconhecido'}` }
  }
}

/**
 * PEÇA POR UNIDADE — parafuso e cumieira (Rodrigo, 15/09/2026).
 *
 * Devolve `null` quando o produto NÃO é peça (telha, item livre): aí segue o
 * caminho das medidas, intocado. Quem decide é o CADASTRO, lido aqui — nunca o
 * formulário, que só manda a quantidade.
 *
 * A linha devolvida já é a gravação inteira do item. Peça guarda as PEÇAS em
 * `quantidade_m` (ver `domain/unidade-de-venda`): subtotal, desconto, custo e
 * preço cheio são "valor × quantidade_m" no sistema todo e saem certos sem
 * mudança.
 *
 * Duas espécies:
 *   · PARAFUSO — preço FIXO do cadastro, igual nas três tabelas ("o valor de venda
 *     já é esse ... mantem esses valores como finais"). O valor do payload é
 *     ignorado: cheio = mínimo = preço. Custo congelado = custo do material de
 *     estoque (referência = preço, "margem 0%", até entrar compra de verdade).
 *   · CUMIEIRA — "é o preço do m² da telha simples, cada unidade". Mesma conta da
 *     telha do `matriz_tipo`, com as peças no lugar dos metros: perfil, cor,
 *     tabela, faixa e pintura eletrostática nas duas faces entram iguais. A
 *     vendedora negocia como na telha, travada no mínimo.
 */
type ResultadoPeca = { ok: false; erro: string } | { ok: true; pecas: number; linha: Record<string, unknown> & { subtotal: number } }

async function itemPorUnidade(payload: ProdutoNegocioPayload, tabela: TabelaPreco): Promise<ResultadoPeca | null> {
  if (!payload.produto_id) return null
  const { data: prod } = await db()
    .from('toledo_produtos')
    .select('id, unidade_venda, preco_unitario, material_revenda_id, matriz_tipo')
    .eq('id', payload.produto_id)
    .maybeSingle()
  if (!prod || unidadeDe(prod.unidade_venda) !== 'UN') return null

  const q = validarQuantidadePecas(payload.quantidade_pecas)
  if (!q.ok) return { ok: false, erro: q.motivo }
  const agora = new Date().toISOString()
  const vazio = {
    descricao: null,
    acabamento: null,
    medidas: [],
    unidade: 'UN',
    quantidade_m: q.qtd,
    com_nf: comNfDe(tabela),
    desconto_pct: 0,
    espessura_mm: null,
  }

  const fixo = precoFixoDoProduto(prod as { unidade_venda: string; preco_unitario: number | string | null })
  if (fixo) {
    let custo: number | null = null
    if (prod.material_revenda_id) {
      const { data: mat } = await db().from('toledo_materiais').select('custo_medio, custo_referencia').eq('id', prod.material_revenda_id).maybeSingle()
      if (mat) {
        custo = custoEfetivo({
          custo_medio: mat.custo_medio != null ? Number(mat.custo_medio) : null,
          custo_referencia: mat.custo_referencia != null ? Number(mat.custo_referencia) : null,
        }).valor
      }
    }
    return {
      ok: true,
      pecas: q.qtd,
      linha: {
        ...vazio,
        produto_id: prod.id,
        preco_metro: fixo.cheio,
        tipo_telha: null,
        maquina: null,
        cor_interna: null,
        cor_externa: null,
        preco_cheio: fixo.cheio,
        preco_piso: fixo.piso,
        eletrostatica_superior: null,
        eletrostatica_inferior: null,
        eletrostatica_preco_sup_m2: null,
        eletrostatica_preco_inf_m2: null,
        subtotal: subtotalProdutoCRM(q.qtd, fixo.cheio, 0),
        // Nulo quando o material não tem custo: "não sei" — nunca zero, que no
        // DRE vira margem de 100% (ver custo-historico.ts).
        custo_liquido_m: custo,
        custo_bruto_m: custo,
        custo_congelado_em: custo != null ? agora : null,
      },
    }
  }

  // Peça sem preço fixo precisa de uma telha de referência para o preço.
  if (!prod.matriz_tipo) {
    return { ok: false, erro: 'Esta peça está sem preço. Cadastre o preço por peça em Cadastros › Produtos.' }
  }
  if (!limpo(payload.maquina)) return { ok: false, erro: 'Escolha o perfil da peça.' }
  const sel: ProdutoNegocioPayload = { ...payload, tipo_telha: prod.matriz_tipo as string, espessura_mm: null, medidas: [] }

  const bloqueio = await validarEletrostaticaNaFace(sel)
  if (bloqueio) return { ok: false, erro: bloqueio }
  const eletro = await precosEletrostatica(sel.eletrostatica_superior, sel.eletrostatica_inferior)
  const tab = await precoVigenteDoItem(sel, q.qtd, tabela, adicionalEletrostaticoPorMetro(eletro.superior, eletro.inferior))
  if (!tab) {
    return {
      ok: false,
      erro: `Esta combinação não existe na tabela de preço (${[sel.tipo_telha, sel.maquina, sel.cor_interna, sel.cor_externa].filter(Boolean).join(' · ')}). Confira as opções ou fale com o Kaique.`,
    }
  }
  const digitado = payload.preco_metro != null && Number.isFinite(payload.preco_metro) && payload.preco_metro > 0 ? Number(payload.preco_metro) : null
  const preco = digitado ?? tab.cheio
  const vp = validarPrecoPraticado(preco, tab.piso)
  if (!vp.ok) return { ok: false, erro: vp.motivo }

  return {
    ok: true,
    pecas: q.qtd,
    linha: {
      ...vazio,
      produto_id: prod.id,
      preco_metro: preco,
      tipo_telha: sel.tipo_telha,
      maquina: limpo(sel.maquina),
      cor_interna: limpo(sel.cor_interna),
      cor_externa: limpo(sel.cor_externa),
      preco_cheio: tab.cheio,
      preco_piso: tab.piso,
      eletrostatica_superior: limpo(sel.eletrostatica_superior),
      eletrostatica_inferior: limpo(sel.eletrostatica_inferior),
      eletrostatica_preco_sup_m2: eletro.superior,
      eletrostatica_preco_inf_m2: eletro.inferior,
      subtotal: subtotalProdutoCRM(q.qtd, preco, 0),
      custo_liquido_m: tab.custo?.liquido ?? null,
      custo_bruto_m: tab.custo?.bruto ?? null,
      custo_congelado_em: tab.custo ? agora : null,
    },
  }
}

/**
 * Este produto é precificado pela MATRIZ?
 *
 * ⚠️ BASTA `matriz_tipo`. Desde "apenas 1 cadastro de produto" (Rodrigo,
 * 04/08/2026) os produtos ativos têm `matriz_maquina` NULO de propósito — a
 * máquina virou passo 2 da cascata, escolhido na venda. Exigir as duas colunas
 * aqui faria esta guarda achar que NENHUM produto usa matriz, e ela passaria
 * batido justamente nos itens que precisa proteger.
 *
 * Item livre e produto legado sem `matriz_tipo` não têm tabela — para esses a
 * ausência de piso é esperada, não um furo.
 */
async function produtoUsaMatriz(produtoId: string | null | undefined): Promise<boolean> {
  if (!produtoId) return false
  const { data } = await db()
    .from('toledo_produtos')
    .select('matriz_tipo')
    .eq('id', produtoId)
    .maybeSingle()
  return Boolean(data?.matriz_tipo)
}

/**
 * Preço do item na TABELA ESCOLHIDA (com papel / sem papel).
 *
 * ⚠️ A tabela vem do NEGÓCIO lido no servidor, nunca do payload. O formulário é
 * sugestão: aceitar a tabela pelo corpo da requisição deixaria qualquer um puxar
 * o preço sem nota num negócio marcado como com nota.
 *
 * `null` também quando o produto não existe naquela tabela (TERMOPIR TM40/1100
 * só tem preço com nota) — quem chama transforma isso em recusa, não em preço
 * inventado.
 */
/**
 * 🔴 O PREÇO DO ITEM PELA ORIGEM VIGENTE — insumos ou tabela da planilha.
 *
 * A regra de qual origem usar estava em TRÊS lugares desta action (adicionar,
 * editar e trocar a tabela do negócio). Três cópias da mesma decisão é como uma
 * delas fica para trás: em 07/08/2026 a tela migrou para os insumos e as três
 * continuaram lendo a matriz — a vendedora via R$ 108,09, salvava, e o servidor
 * recusava por causa do mínimo de R$ 121,75 da tabela ANTIGA.
 *
 * ⚠️ Pelo caminho dos insumos a PINTURA já entra na composição e recebe margem,
 * por isso `adicionalEletro` só é somado no caminho da matriz. Somar nos dois
 * cobraria a tinta duas vezes.
 */
/**
 * ⚠️ O CUSTO SÓ EXISTE PELO CAMINHO DOS INSUMOS.
 *
 * `precoPorInsumos` devolve o custo que formou o preço (`custoLiquido` /
 * `custoBruto` — R$/m de composição). A matriz não tem custo pra devolver: é
 * tabela pronta, o preço final que o Kaique já calculou, sem os insumos que o
 * compõem. `custo: null` no retorno é honesto — ZERO entraria na soma do DRE e
 * viraria margem de 100%.
 *
 * Quem grava (`adicionarProdutoNegocio`, `editarProdutoNegocio`) usa este campo
 * direto, sem recalcular — ver a nota em `custo-historico.ts` sobre por que
 * recalcular na hora do relatório distorceria o histórico.
 */
async function precoVigenteDoItem(
  sel: ProdutoNegocioPayload,
  metros: number,
  tabela: TabelaPreco,
  adicionalEletro: number,
): Promise<{ cheio: number; piso: number | null; custo: { liquido: number; bruto: number } | null } | null> {
  const cat = await carregarCatalogo()
  const porInsumo = precoPorInsumos(sel, metros, tabela, cat)
  if (porInsumo) {
    return {
      cheio: porInsumo.cheio,
      piso: porInsumo.piso,
      custo: { liquido: porInsumo.custoLiquido, bruto: porInsumo.custoBruto },
    }
  }

  const base = await precoDaMatriz(sel, metros, tabela)
  if (!base) return null
  const comTinta = precoComPintura(
    { faixa: 'ACIMA_100', cheio: base.cheio, piso: base.piso, descontoMaximoPct: null },
    adicionalEletro,
  )
  return { cheio: comTinta.cheio, piso: comTinta.piso, custo: null }
}

async function precoDaMatriz(
  p: ProdutoNegocioPayload,
  metros: number,
  tabela: TabelaPreco,
): Promise<{ cheio: number; piso: number | null } | null> {
  if (!p.tipo_telha || !p.maquina) return null
  let q = db()
    .from('toledo_precos_matriz')
    .select('preco_cheio_base, preco_piso_base')
    .eq('ativo', true)
    .eq('tipo', p.tipo_telha)
    .eq('maquina', p.maquina)
  q = p.espessura_mm != null ? q.eq('espessura_mm', p.espessura_mm) : q.is('espessura_mm', null)
  q = p.cor_interna ? q.eq('cor_interna', p.cor_interna) : q.is('cor_interna', null)
  q = p.cor_externa ? q.eq('cor_externa', p.cor_externa) : q.is('cor_externa', null)
  const { data } = await q.maybeSingle()
  if (!data) return null
  const base = baseNaTabela(
    {
      preco_cheio_base: Number(data.preco_cheio_base),
      preco_piso_base: data.preco_piso_base != null ? Number(data.preco_piso_base) : null,
    },
    tabela,
  )
  if (!base) return null
  const r = precoDoItem(base, metros)
  return { cheio: r.cheio, piso: r.piso }
}

/**
 * CONDIÇÕES E OBSERVAÇÕES DESTE ORÇAMENTO.
 *
 * Rodrigo (05/08/2026): "precisava de um campo OBS pra vendedora adicionar
 * informações. E essas condições podem ficar padrão pra todas, porém com
 * possibilidade de alteração pela vendedora."
 *
 * ⚠️ Campo VAZIO grava NULL, não string vazia. `null` significa "usa o padrão
 * da empresa" — string vazia significaria "esta venda não tem prazo de
 * entrega", e o impresso sairia sem a linha. A vendedora que apaga o texto está
 * voltando ao padrão, não removendo a condição.
 */
/**
 * A CONDIÇÃO DE CARTÃO DO ORÇAMENTO — em quantas vezes e com quanto de entrada.
 *
 * Rodrigo, 31/08/2026: a escolha do cartão passa a ser feita DENTRO do orçamento,
 * durante a negociação, e não só na hora de marcar Ganho.
 *
 * 🔴 O SERVIDOR REFAZ A CONTA. Do navegador vêm só as duas ESCOLHAS — em quantas
 * vezes e quanto de entrada. Juro, valor do link e retenção saem da tabela da
 * operadora e do total do orçamento, que o servidor busca aqui. Valor de dinheiro
 * calculado no cliente é palpite dele sobre o próprio preço.
 *
 * ⚠️ O TOTAL DO ORÇAMENTO É LIDO DO PEDIDO, não do formulário. Aceitar o total
 * pela rede deixaria o juro ser calculado sobre um número escolhido por quem
 * envia o request.
 */
export async function salvarCondicaoCartao(formData: FormData): Promise<void> {
  const negocioId = String(formData.get('negocio_id') ?? '')
  if (!negocioId) redirect(ROTA)

  let perfil: Perfil
  try {
    perfil = await guard()
  } catch {
    redirect(`${ROTA}/${negocioId}?erro=${encodeURIComponent('Sem permissão.')}`)
  }

  const { data: neg } = await db()
    .from('toledo_negocios')
    .select('vendedor_id, pedido_id, com_nf, tabela_preco')
    .eq('id', negocioId)
    .maybeSingle()
  if (!neg || !ehDono(perfil, neg.vendedor_id)) {
    redirect(`${ROTA}/${negocioId}?erro=${encodeURIComponent('Negócio não encontrado.')}`)
  }

  const noCartao = String(formData.get('no_cartao') ?? '') === '1'

  // Desmarcar o cartão limpa TUDO. Deixar parcelamento e juro de uma condição
  // que não existe mais faria o orçamento impresso anunciar um parcelamento que
  // ninguém combinou, e o Ganho pré-carregar a condição errada.
  if (!noCartao) {
    await db()
      .from('toledo_negocios')
      .update({
        cartao_parcelas: null,
        cartao_taxa_pct: null,
        cartao_acrescimo: null,
        cartao_saldo_no_link: null,
        cartao_retencao: null,
        atualizado_em: new Date().toISOString(),
      })
      .eq('id', negocioId)
    await auditar({
      usuario_id: perfil.user_id,
      acao: 'negocio.condicao_cartao',
      entidade: 'negocio',
      entidade_id: negocioId,
      depois: { no_cartao: false },
    })
    revalidatePath(`${ROTA}/${negocioId}`)
    redirect(`${ROTA}/${negocioId}?ok=${encodeURIComponent('Condição de cartão removida.')}`)
  }

  // 🔴 CARTÃO É SEMPRE COM PAPEL. A tela já não oferece a condição em orçamento
  // sem papel, mas esconder não é impedir — esta action é alcançável por
  // qualquer request. Desmarcar (acima) continua livre de propósito: tirar o
  // cartão é o caminho para trocar de tabela.
  if (!cartaoAceitaTabela(tabelaDe(neg.com_nf as boolean | null, neg.tabela_preco as string | null))) {
    redirect(`${ROTA}/${negocioId}?erro=${encodeURIComponent(AVISO_CARTAO_SEM_PAPEL)}`)
  }

  const parcelas = Number(formData.get('cartao_parcelas'))
  const entrada = Number(formData.get('entrada_valor') ?? 0)

  const { data: doc } = neg.pedido_id
    ? await db().from('toledo_pedidos').select('valor_total').eq('id', neg.pedido_id).maybeSingle()
    : { data: null }
  const total = doc?.valor_total != null ? Number(doc.valor_total) : 0

  if (total <= 0) {
    redirect(
      `${ROTA}/${negocioId}?erro=${encodeURIComponent('Anexe os produtos antes de definir a condição de cartão.')}`,
    )
  }
  if (!Number.isFinite(entrada) || entrada < 0 || entrada > total) {
    redirect(`${ROTA}/${negocioId}?erro=${encodeURIComponent('A entrada não pode passar do total do orçamento.')}`)
  }

  const cond = condicaoCartao({ total, parcelas, entradaPct: (entrada / total) * 100 })
  if (!cond) {
    redirect(
      `${ROTA}/${negocioId}?erro=${encodeURIComponent(AVISO_PARCELAMENTO_FORA_DA_TABELA)}`,
    )
  }

  const { error } = await db()
    .from('toledo_negocios')
    .update({
      cartao_parcelas: cond.parcelas,
      cartao_taxa_pct: cond.taxaPct,
      cartao_acrescimo: cond.acrescimoDoCliente,
      cartao_saldo_no_link: cond.saldoNoLink,
      cartao_retencao: cond.retencaoDaOperadora,
      entrada_valor: cond.entrada,
      atualizado_em: new Date().toISOString(),
    })
    .eq('id', negocioId)
  if (error) redirect(`${ROTA}/${negocioId}?erro=${encodeURIComponent(`Erro ao salvar: ${error.message}`)}`)

  await auditar({
    usuario_id: perfil.user_id,
    acao: 'negocio.condicao_cartao',
    entidade: 'negocio',
    entidade_id: negocioId,
    depois: {
      parcelas: cond.parcelas,
      entrada: cond.entrada,
      juro: cond.acrescimoDoCliente,
      total_cliente: cond.totalCliente,
    },
  })

  revalidatePath(`${ROTA}/${negocioId}`)
  redirect(
    `${ROTA}/${negocioId}?ok=${encodeURIComponent(
      `Cartão em ${cond.parcelas}x — cliente paga R$ ${cond.totalCliente.toFixed(2)}.`,
    )}`,
  )
}

/**
 * A ENTRADA DA PROPOSTA, em % (Rodrigo, 14/09/2026: "vim por padrão a entrada
 * com trinta por cento ... esse valor pode ser alterado no orçamento também").
 *
 * Vazio grava `null` = volta ao padrão da casa. O percentual sai em todo
 * orçamento impresso, com o saldo nas faixas do cartão e à vista no PIX
 * (`opcoesDePagamento`). Com condição de cartão combinada, a entrada DELA manda
 * no papel (`entradaDaProposta`) — este campo vale para quando não houver.
 */
export async function salvarEntradaProposta(formData: FormData): Promise<void> {
  const negocioId = String(formData.get('negocio_id') ?? '')
  if (!negocioId) redirect(ROTA)

  let perfil: Perfil
  try {
    perfil = await guard()
  } catch {
    redirect(`${ROTA}/${negocioId}?erro=${encodeURIComponent('Sem permissão.')}`)
  }

  const { data: neg } = await db()
    .from('toledo_negocios')
    .select('vendedor_id, orc_entrada_pct')
    .eq('id', negocioId)
    .maybeSingle()
  if (!neg || !ehDono(perfil, neg.vendedor_id)) {
    redirect(`${ROTA}/${negocioId}?erro=${encodeURIComponent('Negócio não encontrado.')}`)
  }

  // Venda liberada não muda o que o pedido imprime.
  const trancado = await travaDaVenda(negocioId)
  if (trancado) redirect(`${ROTA}/${negocioId}?erro=${encodeURIComponent(trancado)}`)

  const lido = interpretarEntradaPct(String(formData.get('orc_entrada_pct') ?? ''))
  if (!lido.ok) redirect(`${ROTA}/${negocioId}?erro=${encodeURIComponent(lido.motivo)}`)

  const { error } = await db()
    .from('toledo_negocios')
    .update({ orc_entrada_pct: lido.pct, atualizado_em: new Date().toISOString() })
    .eq('id', negocioId)
  if (error) redirect(`${ROTA}/${negocioId}?erro=${encodeURIComponent(`Erro ao salvar: ${error.message}`)}`)

  await auditar({
    usuario_id: perfil.user_id,
    acao: 'negocio.entrada_proposta',
    entidade: 'toledo_negocios',
    entidade_id: negocioId,
    antes: { orc_entrada_pct: neg.orc_entrada_pct ?? null },
    depois: { orc_entrada_pct: lido.pct },
  })
  revalidatePath(`${ROTA}/${negocioId}`)
  redirect(
    `${ROTA}/${negocioId}?ok=${encodeURIComponent(
      lido.pct == null ? 'Entrada da proposta voltou ao padrão da casa.' : `Entrada da proposta salva: ${String(lido.pct).replace('.', ',')}%.`,
    )}`,
  )
}

export async function salvarCondicoesOrcamento(formData: FormData): Promise<void> {
  const negocioId = String(formData.get('negocio_id') ?? '')
  if (!negocioId) redirect(ROTA)

  let perfil: Perfil
  try {
    perfil = await guard()
  } catch {
    redirect(`${ROTA}/${negocioId}?erro=${encodeURIComponent('Sem permissão.')}`)
  }

  const { data: neg } = await db().from('toledo_negocios').select('vendedor_id').eq('id', negocioId).maybeSingle()
  if (!neg || !ehDono(perfil, neg.vendedor_id)) {
    redirect(`${ROTA}/${negocioId}?erro=${encodeURIComponent('Negócio não encontrado.')}`)
  }

  const campo = (n: string) => limpo(String(formData.get(n) ?? ''))
  const patch = {
    orc_obs: campo('orc_obs'),
    orc_forma_pagamento: campo('orc_forma_pagamento'),
    orc_prazo_entrega: campo('orc_prazo_entrega'),
    orc_frete: campo('orc_frete'),
    atualizado_em: new Date().toISOString(),
  }

  const { error } = await db().from('toledo_negocios').update(patch).eq('id', negocioId)
  if (error) redirect(`${ROTA}/${negocioId}?erro=${encodeURIComponent(`Erro ao salvar: ${error.message}`)}`)

  await auditar({
    usuario_id: perfil.user_id,
    acao: 'negocio.condicoes_orcamento',
    entidade: 'toledo_negocios',
    entidade_id: negocioId,
    depois: patch,
  })
  revalidatePath(`${ROTA}/${negocioId}`)
  redirect(`${ROTA}/${negocioId}?ok=${encodeURIComponent('Condições e observações salvas.')}`)
}
