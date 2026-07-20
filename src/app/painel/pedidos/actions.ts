'use server'

// Server actions do módulo PEDIDOS — PLANO §1.3 (PEDIDO), §2.4 (gate de
// pagamento), §3.4 (motor de validação) e §3.8 (importador ponte).
// Regras: exigirPapel no topo; auditar() em toda mutação; transição de status
// via registrarEventoStatus + domain/status; override sempre com motivo.

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { extractText } from 'unpdf'
import { AcessoNegado, auditar, db, exigirPapel, registrarEventoStatus } from '@/lib/data'
import { podeEntrarFilaPCP } from '@/domain/status'
import { consumoTeorico, explodirReceita } from '@/domain/receita'
import {
  carregarCatalogoReceitas,
  dataERPParaISO,
  inserirPedidoCompleto,
  opcoesDoItem,
  prepararItens,
  receitaCobreItem,
} from '@/app/painel/pedidos/shared'
import type {
  EnderecoPayload,
  ImportacaoPayload,
  NovoPedidoPayload,
  ResultadoAcao,
} from '@/app/painel/pedidos/tipos'
import type { Perfil } from '@/lib/supabase/server'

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

// ── Criar pedido MANUAL (PLANO 1.3 origem MANUAL) ───────────────────────────

export async function criarPedidoManual(payload: NovoPedidoPayload): Promise<ResultadoAcao> {
  let perfil: Perfil
  try {
    perfil = (await exigirPapel('pcp', 'financeiro')).perfil
  } catch (e) {
    return { ok: false, erro: e instanceof AcessoNegado ? e.message : 'Sem permissão para criar pedidos.' }
  }

  try {
    // Ponte CRM (idempotência): se veio de um negócio, ele precisa existir e
    // ainda NÃO ter virado pedido — senão confirmar 2x criaria pedido duplicado
    // e deixaria o primeiro órfão do funil. Leitura reaproveitada p/ o evento
    // de status + auditoria da transição VENDIDO ao final.
    let negocioEtapaAnterior: string | null = null
    if (payload.negocio_id) {
      const { data: neg } = await db()
        .from('toledo_negocios')
        .select('etapa, pedido_id')
        .eq('id', payload.negocio_id)
        .maybeSingle()
      if (!neg) return { ok: false, erro: 'Negócio não encontrado.' }
      if (neg.pedido_id) {
        const { data: ped } = await db().from('toledo_pedidos').select('numero').eq('id', neg.pedido_id).maybeSingle()
        return {
          ok: false,
          erro: ped?.numero != null ? `Este negócio já virou o Pedido Nº ${ped.numero}.` : 'Este negócio já virou um pedido.',
        }
      }
      negocioEtapaAnterior = neg.etapa as string
    }

    // Cliente: existente ou cadastro rápido
    let cliente_id: string
    if ('id' in payload.cliente) {
      const { data } = await db().from('toledo_clientes').select('id').eq('id', payload.cliente.id).maybeSingle()
      if (!data) return { ok: false, erro: 'Cliente não encontrado.' }
      cliente_id = data.id
    } else {
      const nome = limpo(payload.cliente.novo.nome)
      if (!nome) return { ok: false, erro: 'Informe o nome do cliente.' }
      const telefone = limpo(payload.cliente.novo.telefone)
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

    const prep = await prepararItens(payload.itens)
    if (!prep.ok) return { ok: false, erro: prep.erro }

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
    })
    if (!ins.ok) return ins

    // Ponte CRM → produção: fecha o funil (VENDIDO), vincula o pedido e deixa
    // rastro de status + auditoria (CONVENTIONS #2 — este é o fechamento
    // comercial; a transição de etapa não pode ficar sem evento/auditoria).
    if (payload.negocio_id) {
      await db()
        .from('toledo_negocios')
        .update({ pedido_id: ins.id, etapa: 'VENDIDO', ganho_em: new Date().toISOString(), atualizado_em: new Date().toISOString() })
        .eq('id', payload.negocio_id)
      await registrarEventoStatus({
        entidade: 'negocio',
        entidade_id: payload.negocio_id,
        de: negocioEtapaAnterior,
        para: 'VENDIDO',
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
        texto: `Venda confirmada e Pedido Nº ${ins.numero} gerado.`,
        usuario_id: perfil.user_id,
      })
      revalidatePath('/painel/crm')
      revalidatePath(`/painel/crm/${payload.negocio_id}`)
    }

    revalidatePath(ROTA_LISTA)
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

  const { data: pedido } = await db().from('toledo_pedidos').select('id, numero, status_pagamento').eq('id', pedido_id).maybeSingle()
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

  revalidatePath(ROTA_LISTA)
  revalidatePath(`${ROTA_LISTA}/${pedido_id}`)
  irCom(pedido_id, 'ok', `Pagamento do Pedido Nº ${pedido.numero} marcado como ${para}.`)
}

/**
 * Enviar para produção — valida podeEntrarFilaPCP (gate de pagamento + receita).
 * Bloqueio com opção de override COM motivo (override_validacao=true no evento).
 * Cria toledo_ordens_producao PENDENTE (uma por grupo de tipo de produto —
 * PLANO 3.2) + toledo_op_itens + consumo_calculado teórico.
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

  const { data: pedido } = await db()
    .from('toledo_pedidos')
    .select('id, numero, status_pagamento')
    .eq('id', pedido_id)
    .maybeSingle()
  if (!pedido) irCom(pedido_id, 'erro', 'Pedido não encontrado.')

  const { data: opsExistentes } = await db().from('toledo_ordens_producao').select('id').eq('pedido_id', pedido_id).limit(1)
  if (opsExistentes && opsExistentes.length > 0) {
    irCom(pedido_id, 'erro', `Pedido Nº ${pedido.numero} já foi enviado para produção.`)
  }

  const { data: itensData } = await db()
    .from('toledo_itens_pedido')
    .select('id, produto_id, cor, isolante_tipo, isolante_espessura_mm, pintura_face, pintura_cor, com_filme, area_m2')
    .eq('pedido_id', pedido_id)
    .order('id')
  const itens = itensData ?? []
  if (itens.length === 0) irCom(pedido_id, 'erro', 'Pedido sem itens — nada para produzir.')

  // Gate (PLANO 3.4): pagamento PAGO + receita existe p/ produto+variante
  const cat = await carregarCatalogoReceitas()
  const semReceita = itens.filter(
    (i) =>
      !receitaCobreItem(
        cat,
        i.produto_id,
        i.isolante_tipo && i.isolante_espessura_mm != null
          ? { tipo: i.isolante_tipo, espessura_mm: Number(i.isolante_espessura_mm) }
          : null,
      ),
  )
  const gate = podeEntrarFilaPCP({
    status_pagamento: pedido.status_pagamento as 'PENDENTE' | 'PARCIAL' | 'PAGO',
    receita_existe: semReceita.length === 0,
  })

  if (!gate.ok) {
    if (!gate.permite_override) {
      irCom(pedido_id, 'erro', `${gate.motivo}. Cadastre a receita antes de enviar para produção.`)
    }
    if (!override || !motivoOverride) {
      irCom(pedido_id, 'erro', `${gate.motivo}. Para liberar mesmo assim, informe o motivo do override.`)
    }
  }

  // Grupos por tipo de produto (pedido misto → N OPs — PLANO 3.2)
  const produtoIds = [...new Set(itens.map((i) => i.produto_id))]
  const { data: produtosData } = await db().from('toledo_produtos').select('id, tipo').in('id', produtoIds)
  const tipoPorProduto = new Map((produtosData ?? []).map((p) => [p.id as string, p.tipo as string]))
  const grupos = new Map<string, typeof itens>()
  for (const item of itens) {
    const tipo = tipoPorProduto.get(item.produto_id) ?? 'OUTRO'
    const lista = grupos.get(tipo) ?? []
    lista.push(item)
    grupos.set(tipo, lista)
  }

  const opIds: string[] = []
  for (const [, grupo] of grupos) {
    // Consumo teórico do grupo: Σ consumoTeorico(explosão, área) por material
    const consumo = new Map<string, number>()
    let consumoCompleto = true
    for (const item of grupo) {
      const receita = cat.receitas.get(item.produto_id)
      if (!receita) {
        consumoCompleto = false
        continue
      }
      try {
        const explodido = explodirReceita(receita, opcoesDoItem(item), cat.resolverPintura, cat.materiaisFilme)
        for (const c of consumoTeorico(explodido, Number(item.area_m2))) {
          consumo.set(c.material_id, (consumo.get(c.material_id) ?? 0) + c.qtd_por_m2)
        }
      } catch {
        consumoCompleto = false
      }
    }
    const consumo_calculado = consumoCompleto
      ? [...consumo.entries()].map(([material_id, qtd]) => ({ material_id, qtd: Math.round(qtd * 1000) / 1000 }))
      : null

    const { data: op, error: eOp } = await db()
      .from('toledo_ordens_producao')
      .insert({ pedido_id, status: 'PENDENTE', consumo_calculado })
      .select('id')
      .maybeSingle()
    if (eOp || !op) irCom(pedido_id, 'erro', `Erro ao criar a ordem de produção: ${eOp?.message ?? 'sem retorno'}`)

    const { error: eOpItens } = await db()
      .from('toledo_op_itens')
      .insert(grupo.map((i) => ({ op_id: op.id, item_id: i.id })))
    if (eOpItens) irCom(pedido_id, 'erro', `OP criada, mas falhou vincular itens: ${eOpItens.message}`)

    opIds.push(op.id as string)
    await registrarEventoStatus({
      entidade: 'ordem_producao',
      entidade_id: op.id,
      de: null,
      para: 'PENDENTE',
      usuario_id: perfil.user_id,
    })
  }

  // Evento do PEDIDO — é aqui que o override fica auditável (quem, quando, por quê)
  await registrarEventoStatus({
    entidade: 'pedido',
    entidade_id: pedido_id,
    de: 'CRIADO',
    para: 'ENVIADO_PCP',
    usuario_id: perfil.user_id,
    motivo: !gate.ok ? `Override gate PCP (${gate.motivo}): ${motivoOverride}` : null,
    override_validacao: !gate.ok,
  })
  await auditar({
    usuario_id: perfil.user_id,
    acao: 'pedido.enviar_producao',
    entidade: 'toledo_pedidos',
    entidade_id: pedido_id,
    depois: { numero: pedido.numero, ops: opIds.length, override: !gate.ok, motivo: motivoOverride || null },
  })

  revalidatePath('/painel/pcp')
  revalidatePath(ROTA_LISTA)
  revalidatePath(`${ROTA_LISTA}/${pedido_id}`)
  irCom(
    pedido_id,
    'ok',
    `Pedido Nº ${pedido.numero} enviado para produção (${opIds.length} OP${opIds.length > 1 ? 's' : ''})${!gate.ok ? ' com override registrado' : ''}.`,
  )
}
