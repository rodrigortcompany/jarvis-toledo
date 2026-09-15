'use server'

// Romaneio (Fase 3) — server actions. Montar a carga, mover status (que DISPARA a
// notificação do cliente correspondente) e gerir os pedidos da carga. Admin/logística/PCP.

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { AcessoNegado, auditar, db, registrarEventoStatus } from '@/lib/data'
import { guardLogistica } from '@/app/painel/logistica/shared'
import { recusadosParaCarga } from '@/app/painel/logistica/dados'
import { podeAvancarRomaneio, eventoNotifDoStatus, type StatusRomaneio, moverParada } from '@/domain/romaneio'
import { dispararNotificacao } from '@/app/painel/notificacoes/enviar'
import { tarefaPosEntrega } from '@/domain/cadencia'
import { ehRetirada, TEXTO_RECUSA_CARGA } from '@/domain/carga'
import { podeConfirmarRetirada, situacaoRetirada } from '@/domain/retirada'
import { hojeSP } from '@/domain/kanban'
import { baixarPecasDeRevenda } from '@/lib/estoque-saida'
import type { RomaneioPayload, ResultadoLog } from '@/app/painel/logistica/tipos'

const ROTA = '/painel/logistica/romaneios'

/** Pedidos já presos em algum romaneio ATIVO (não entregue/cancelado). */
async function pedidosBloqueados(ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set()
  const { data } = await db().from('toledo_romaneio_pedidos').select('pedido_id, romaneio:romaneio_id(status)').in('pedido_id', ids)
  const bloq = new Set<string>()
  for (const r of data ?? []) {
    const st = (r as unknown as { romaneio: { status: string } | null }).romaneio?.status
    if (st && st !== 'ENTREGUE' && st !== 'CANCELADO') bloq.add(r.pedido_id as string)
  }
  return bloq
}

export async function criarRomaneio(payload: RomaneioPayload): Promise<ResultadoLog> {
  try {
    const { perfil } = await guardLogistica()

    // 🔴 O PORTÃO ANTES DE CRIAR NADA (auditoria 21/08/2026). Ver
    // `recusadosParaCarga`: a régua de "pronto" era conferida só na lista que
    // monta a tela, nunca aqui, onde a linha entra no banco. A checagem vem
    // ANTES do insert do romaneio de propósito — recusar depois deixaria uma
    // carga vazia órfã na tela do pátio.
    const idsPedidos = [...new Set((payload.pedido_ids ?? []).filter(Boolean))]
    const fora = await recusadosParaCarga(idsPedidos)
    if (fora.length > 0) {
      const lista = fora.map((f) => `${f.numero ? `pedido ${f.numero}` : 'pedido desconhecido'} (${TEXTO_RECUSA_CARGA[f.motivo]})`).join('; ')
      return { ok: false, erro: `Não dá para montar esta carga: ${lista}.` }
    }

    const { data, error } = await db()
      .from('toledo_romaneios')
      .insert({
        veiculo_id: payload.veiculo_id || null,
        motorista_id: payload.motorista_id || null,
        data_prevista: payload.data_prevista || null,
        observacoes: (payload.observacoes ?? '').trim() || null,
        criado_por: perfil.user_id,
        status: 'MONTANDO',
      })
      .select('id')
      .single()
    if (error || !data) return { ok: false, erro: `Erro ao criar romaneio: ${error?.message ?? 'sem retorno'}` }
    const romaneioId = data.id as string

    const ids = idsPedidos
    const bloq = await pedidosBloqueados(ids)
    const livres = ids.filter((id) => !bloq.has(id))
    if (livres.length > 0) {
      await db().from('toledo_romaneio_pedidos').insert(livres.map((pedido_id, i) => ({ romaneio_id: romaneioId, pedido_id, ordem: i })))
    }
    await auditar({ usuario_id: perfil.user_id, acao: 'romaneio.criar', entidade: 'romaneio', entidade_id: romaneioId, depois: { pedidos: livres.length } })
    revalidatePath(ROTA)
    return { ok: true, id: romaneioId }
  } catch (e) {
    if (e instanceof AcessoNegado) return { ok: false, erro: e.message }
    return { ok: false, erro: `Falha ao montar romaneio: ${e instanceof Error ? e.message : 'erro'}` }
  }
}

/** Atribui/troca o veículo e o motorista da carga (usa a sugestão do A4 como default). */
export async function atribuirVeiculoRomaneio(fd: FormData): Promise<void> {
  const { perfil } = await guardLogistica()
  const id = String(fd.get('id') ?? '')
  const veiculo_id = String(fd.get('veiculo_id') ?? '') || null
  const motorista_id = String(fd.get('motorista_id') ?? '') || null
  const back = `${ROTA}/${id}`
  const { error } = await db().from('toledo_romaneios').update({ veiculo_id, motorista_id }).eq('id', id)
  if (error) redirect(`${back}?erro=${encodeURIComponent('Erro ao atribuir: ' + error.message)}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'romaneio.veiculo', entidade: 'romaneio', entidade_id: id, depois: { veiculo_id, motorista_id } })
  revalidatePath(back)
  redirect(`${back}?ok=${encodeURIComponent('Veículo e motorista atribuídos.')}`)
}

export async function adicionarPedidoRomaneio(fd: FormData): Promise<void> {
  const { perfil } = await guardLogistica()
  const romaneioId = String(fd.get('romaneio_id') ?? '')
  const pedidoId = String(fd.get('pedido_id') ?? '')
  const back = `${ROTA}/${romaneioId}`
  if (!pedidoId) redirect(`${back}?erro=${encodeURIComponent('Escolha um pedido.')}`)
  if ((await pedidosBloqueados([pedidoId])).has(pedidoId)) redirect(`${back}?erro=${encodeURIComponent('Esse pedido já está em outra carga ativa.')}`)
  // Mesmo portão do `criarRomaneio` — a outra porta para a mesma tabela.
  const recusa = (await recusadosParaCarga([pedidoId]))[0]
  if (recusa) redirect(`${back}?erro=${encodeURIComponent(`Esse pedido não pode entrar na carga: ${TEXTO_RECUSA_CARGA[recusa.motivo]}.`)}`)
  const { error } = await db().from('toledo_romaneio_pedidos').insert({ romaneio_id: romaneioId, pedido_id: pedidoId })
  if (error) redirect(`${back}?erro=${encodeURIComponent('Erro: ' + error.message)}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'romaneio.add_pedido', entidade: 'romaneio', entidade_id: romaneioId, depois: { pedido_id: pedidoId } })
  revalidatePath(back)
  redirect(`${back}?ok=${encodeURIComponent('Pedido adicionado à carga.')}`)
}

export async function removerPedidoRomaneio(fd: FormData): Promise<void> {
  const { perfil } = await guardLogistica()
  const romaneioId = String(fd.get('romaneio_id') ?? '')
  const pedidoId = String(fd.get('pedido_id') ?? '')
  const back = `${ROTA}/${romaneioId}`
  await db().from('toledo_romaneio_pedidos').delete().eq('romaneio_id', romaneioId).eq('pedido_id', pedidoId)
  await auditar({ usuario_id: perfil.user_id, acao: 'romaneio.remover_pedido', entidade: 'romaneio', entidade_id: romaneioId })
  revalidatePath(back)
  redirect(`${back}?ok=${encodeURIComponent('Pedido removido da carga.')}`)
}

/**
 * Avança o status do romaneio. Ao entrar em CARREGANDO/EM_ROTA/ENTREGUE, dispara
 * a notificação do evento a TODOS os pedidos da carga (best-effort). ENTREGUE
 * também agenda o D+7 e marca os pedidos como entregues.
 */
export async function moverStatusRomaneio(fd: FormData): Promise<void> {
  const { perfil } = await guardLogistica()
  const id = String(fd.get('id') ?? '')
  const para = String(fd.get('para') ?? '') as StatusRomaneio
  const back = `${ROTA}/${id}`

  const { data: rom } = await db().from('toledo_romaneios').select('id, status').eq('id', id).maybeSingle()
  if (!rom) redirect(`${ROTA}?erro=${encodeURIComponent('Romaneio não encontrado.')}`)
  if (!podeAvancarRomaneio(rom.status as StatusRomaneio, para)) redirect(`${back}?erro=${encodeURIComponent('Transição de status inválida.')}`)

  const patch: Record<string, unknown> = { status: para }
  if (para === 'CARREGANDO') patch.carregado_em = new Date().toISOString()
  if (para === 'EM_ROTA') patch.em_rota_em = new Date().toISOString()
  if (para === 'ENTREGUE') patch.entregue_em = new Date().toISOString()
  // GUARD ATÔMICO: só avança quem ainda está no status que foi lido. Sem o
  // `.eq('status', rom.status)`, dois cliques seguidos passavam os dois pelo
  // `podeAvancarRomaneio` e cada cliente da carga recebia DOIS WhatsApp
  // "pedido entregue" + dois D+7 agendados. O Kanban do PCP já fazia isso
  // certo (pcp/actions.ts); a logística tinha ficado de fora.
  const { data: avancou, error } = await db()
    .from('toledo_romaneios')
    .update(patch)
    .eq('id', id)
    .eq('status', rom.status)
    .select('id')
  if (error) redirect(`${back}?erro=${encodeURIComponent('Erro ao atualizar: ' + error.message)}`)
  if (!avancou || avancou.length === 0) redirect(`${back}?ok=${encodeURIComponent('Status já estava atualizado.')}`)

  // A CARGA SAIU: os parafusos dela saem do estoque (15/09/2026). Idempotente e
  // sem derrubar o status — ver `baixarPecasDeRevenda`.
  if (para === 'EM_ROTA') {
    const { data: naCarga } = await db().from('toledo_romaneio_pedidos').select('pedido_id').eq('romaneio_id', id)
    for (const p of naCarga ?? []) await baixarPecasDeRevenda(p.pedido_id as string, perfil.user_id)
  }

  const evento = eventoNotifDoStatus(para)
  if (evento) {
    const { data: peds } = await db().from('toledo_romaneio_pedidos').select('pedido_id').eq('romaneio_id', id)
    const base = hojeSP()
    for (const p of peds ?? []) {
      await dispararNotificacao(evento, p.pedido_id as string, { usuarioId: perfil.user_id })
      if (para === 'ENTREGUE') {
        await dispararNotificacao('POS_ENTREGA_D7', p.pedido_id as string, { usuarioId: perfil.user_id, baseEntregaISO: base })
        // TAREFA INTERNA D+3 pro vendedor (mapa mental 1.6) — diferente da mensagem
        // D+7 acima, que fala com o CLIENTE. Best-effort: nunca derruba a entrega.
        await agendarFollowUpPosEntrega(p.pedido_id as string, base, perfil.user_id)
      }
    }
    if (para === 'ENTREGUE') await db().from('toledo_romaneio_pedidos').update({ entregue: true }).eq('romaneio_id', id)
  }
  await auditar({ usuario_id: perfil.user_id, acao: 'romaneio.status', entidade: 'romaneio', entidade_id: id, antes: { status: rom.status }, depois: { status: para } })
  revalidatePath(back)
  revalidatePath(ROTA)
  redirect(`${back}?ok=${encodeURIComponent('Status atualizado — cliente avisado.')}`)
}


/**
 * Agenda o follow-up pós-entrega (mapa mental 1.6): "após 3 dias da ENTREGA,
 * entrar um AVISO/TAREFA para fazer o follow-up e perguntar como foi, avaliar".
 *
 * A tarefa é pendurada no NEGÓCIO que originou o pedido — é lá que a agenda do
 * CRM lê. Pedido sem negócio vinculado (manual/importado do ERP) não tem onde
 * pendurar: sai sem tarefa, em silêncio, em vez de inventar um negócio.
 *
 * Idempotente: se já existe follow-up em aberto para o negócio, não duplica —
 * reentregar ou reprocessar o romaneio não enche a agenda da vendedora.
 */
async function agendarFollowUpPosEntrega(pedidoId: string, entregaISO: string, usuarioId: string): Promise<void> {
  try {
    const { data: negocio } = await db()
      .from('toledo_negocios')
      .select('id')
      .eq('pedido_id', pedidoId)
      .maybeSingle()
    if (!negocio) return // pedido sem origem no CRM — nada a agendar

    const { data: pedido } = await db().from('toledo_pedidos').select('numero').eq('id', pedidoId).maybeSingle()
    const tarefa = tarefaPosEntrega(entregaISO, (pedido?.numero as number | null) ?? null)

    const { data: jaTem } = await db()
      .from('toledo_atividades_crm')
      .select('id')
      .eq('negocio_id', negocio.id)
      .eq('tipo', 'TAREFA')
      .eq('concluida', false)
      .ilike('texto', 'Follow-up pós-entrega%')
      .limit(1)
    if (jaTem && jaTem.length > 0) return

    await db().from('toledo_atividades_crm').insert({
      negocio_id: negocio.id,
      tipo: 'TAREFA',
      texto: tarefa.texto,
      data_tarefa: tarefa.data_tarefa,
      usuario_id: usuarioId,
    })
  } catch (e) {
    console.error('[follow-up-pos-entrega] falhou para o pedido', pedidoId, e)
  }
}

/**
 * ORDEM DE ENTREGA MANUAL (mapa mental 7.1: "A PESSOA PODE ESCOLHER OS PEDIDOS E
 * A ORDEM DE ENTREGA").
 *
 * Kaique explicou por que a mão vence o otimizador: "telha de 9m pra Jaguariúna e
 * telha de 3m pra Campinas — a de 3m vai por cima, tenho que ir em Campinas
 * primeiro. Não tem como fazer invertido." A ordem é ditada pelo CARREGAMENTO.
 * O botão "Otimizar rota" continua existindo; esta ação deixa a pessoa mandar.
 */
export async function reordenarParada(fd: FormData): Promise<void> {
  const { perfil } = await guardLogistica()
  const romaneioId = String(fd.get('romaneio_id') ?? '')
  const pedidoId = String(fd.get('pedido_id') ?? '')
  const direcao = String(fd.get('direcao') ?? '') === 'cima' ? 'cima' : 'baixo'
  const back = `${ROTA}/${romaneioId}`
  if (!romaneioId || !pedidoId) redirect(ROTA)

  const { data: atuais } = await db()
    .from('toledo_romaneio_pedidos')
    .select('pedido_id, ordem')
    .eq('romaneio_id', romaneioId)
    .order('ordem')
  const paradas = (atuais ?? []) as { pedido_id: string; ordem: number | null }[]

  const r = moverParada(paradas, pedidoId, direcao)
  if (!r.mudou) redirect(back) // já era a primeira/última parada

  // Renumera 0..n-1 — a ordem passa a ser densa, sem buracos de edições anteriores.
  for (let i = 0; i < r.itens.length; i++) {
    await db()
      .from('toledo_romaneio_pedidos')
      .update({ ordem: i })
      .eq('romaneio_id', romaneioId)
      .eq('pedido_id', r.itens[i].pedido_id)
  }

  await auditar({
    usuario_id: perfil.user_id,
    acao: 'romaneio.reordenar',
    entidade: 'romaneio',
    entidade_id: romaneioId,
    antes: { ordem: paradas.map((p) => p.pedido_id) },
    depois: { ordem: r.itens.map((p) => p.pedido_id) },
  })
  revalidatePath(back)
  redirect(`${back}?ok=${encodeURIComponent('Ordem de entrega atualizada.')}`)
}

/**
 * CONFIRMAR (ou não) A RETIRADA NA FÁBRICA.
 *
 * Rodrigo (12/08/2026): "deixa em Romaneio (Cliente Retira) e uma confirmação se
 * retirou ou não".
 *
 * O pedido de retirada não anda a régua do caminhão — ele não sai de carro. Esta
 * é a baixa dele: o cliente veio buscar, ou não veio (e continua pendente).
 *
 * ⚠️ RETIRADO é terminal. Confirmar de novo reescreveria a data e a pessoa da
 * primeira baixa, apagando quem realmente entregou a mercadoria.
 */
export async function confirmarRetirada(formData: FormData): Promise<void> {
  const pedido_id = String(formData.get('pedido_id') ?? '')
  const retirou = String(formData.get('retirou') ?? '') === 'sim'
  const obs = String(formData.get('observacoes') ?? '').trim()
  if (!pedido_id) redirect(ROTA)

  const { perfil } = await guardLogistica()

  const { data: ped } = await db()
    .from('toledo_pedidos')
    .select('id, numero, cliente_retira, retirada_cliente, retirada_status, retirado_em')
    .eq('id', pedido_id)
    .maybeSingle()
  if (!ped) redirect(`${ROTA}?erro=${encodeURIComponent('Pedido não encontrado.')}`)

  // Confirmar retirada de um pedido que vai de caminhão daria baixa numa
  // mercadoria que ainda tem que sair — e ela sumiria da fila de carga.
  if (!ehRetirada(ped)) {
    redirect(`${ROTA}?erro=${encodeURIComponent(`O Pedido Nº ${ped.numero} é entrega, não retirada. Ele sai por romaneio.`)}`)
  }

  const situacao = situacaoRetirada(ped)
  const regra = podeConfirmarRetirada(perfil, situacao)
  if (!regra.ok) redirect(`${ROTA}?erro=${encodeURIComponent(regra.motivo)}`)

  const agora = new Date().toISOString()
  const patch = retirou
    ? { retirada_status: 'RETIRADO', retirado_em: agora, retirado_por: perfil.user_id, retirada_obs: obs || null }
    : // Não retirou: registra a tentativa, mas NÃO grava data de saída — a
      // mercadoria continua no galpão, e ele volta para a fila quando aparecer.
      { retirada_status: 'NAO_RETIRADO', retirado_em: null, retirado_por: perfil.user_id, retirada_obs: obs || null }

  const { error } = await db().from('toledo_pedidos').update(patch).eq('id', pedido_id)
  if (error) redirect(`${ROTA}?erro=${encodeURIComponent(`Erro ao registrar: ${error.message}`)}`)
  // Retirou: os parafusos saíram do galpão com ele (15/09/2026).
  if (retirou) await baixarPecasDeRevenda(pedido_id, perfil.user_id)

  await registrarEventoStatus({
    entidade: 'pedido',
    entidade_id: pedido_id,
    de: situacao,
    para: retirou ? 'RETIRADO' : 'NAO_RETIRADO',
    usuario_id: perfil.user_id,
    motivo: obs || null,
  })
  await auditar({
    usuario_id: perfil.user_id,
    acao: retirou ? 'pedido.retirado' : 'pedido.nao_retirado',
    entidade: 'pedido',
    entidade_id: pedido_id,
    antes: { retirada_status: ped.retirada_status },
    depois: patch,
  })

  revalidatePath(ROTA)
  revalidatePath(`/painel/pedidos/${pedido_id}`)
  redirect(
    `${ROTA}?ok=${encodeURIComponent(
      retirou ? `Pedido Nº ${ped.numero} retirado pelo cliente.` : `Pedido Nº ${ped.numero} marcado como NÃO retirado — segue pendente.`,
    )}`,
  )
}
