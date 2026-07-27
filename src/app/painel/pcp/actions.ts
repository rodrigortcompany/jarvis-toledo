'use server'

// Server actions do Kanban PCP — spec-kanban.md §7.
// Toda transição: exigirPapel → podeTransicionarOP → update →
// registrarEventoStatus → auditar → revalidatePath (CONVENTIONS #1/#2).

import { revalidatePath } from 'next/cache'
import { AcessoNegado, auditar, db, exigirPapel, registrarEventoStatus } from '@/lib/data'
import { avaliarPrazo, validarProgramacaoPCP } from '@/domain/entrega'
import { podeTransicionarOP, type StatusOP } from '@/domain/status'
import { MOTIVOS_CANCELAMENTO, STATUS_MAQUINA_LABEL, maquinaPrecisaAviso, type StatusMaquina } from '@/domain/kanban'
import { dispararNotificacao } from '@/app/painel/notificacoes/enviar'
import { alocarPedidoEmCarga } from '@/app/painel/logistica/auto'
import { aplicarConsumoTeorico } from '@/app/painel/estoque/actions'
import type { Perfil } from '@/lib/supabase/server'

export interface RespostaAcao {
  ok: boolean
  msg: string
  /** ADENDO A1: máquina fora de operação — repetir a chamada com motivo para confirmar. */
  precisaOverride?: boolean
}

const ROTA = '/painel/pcp'
const ENTIDADE = 'ordem_producao'

const STATUS_VALIDOS: readonly StatusOP[] = ['PENDENTE', 'EM_PRODUCAO', 'FINALIZADO'] as const

const ROTULO: Record<StatusOP, string> = {
  PENDENTE: 'Aguardando',
  EM_PRODUCAO: 'Produção',
  FINALIZADO: 'Finalizado',
}

function tratarErro(e: unknown): RespostaAcao {
  if (e instanceof AcessoNegado) return { ok: false, msg: e.message }
  return { ok: false, msg: 'Erro inesperado ao executar a ação. Tente novamente.' }
}

interface OpLinha {
  id: string
  status: StatusOP
  pedido_id: string
  pedido: { numero: number; prioridade: boolean } | null
}

async function buscarOP(opId: string): Promise<OpLinha | null> {
  const { data } = await db()
    .from('toledo_ordens_producao')
    .select('id, status, pedido_id, pedido:toledo_pedidos(numero, prioridade)')
    .eq('id', opId)
    .maybeSingle()
  return (data as unknown as OpLinha) ?? null
}

/** Núcleo da transição — usado pelo botão e pela ação em massa. */
async function moverUmaOP(
  perfil: Perfil,
  opId: string,
  para: StatusOP,
  opts: { notificar?: boolean } = {},
): Promise<RespostaAcao & { numero?: number; pedidoId?: string; faltaProgramacao?: boolean }> {
  const op = await buscarOP(opId)
  if (!op) return { ok: false, msg: 'Ordem de produção não encontrada' }
  const numero = op.pedido?.numero

  if (op.status === para) {
    return { ok: false, numero, msg: `Pedido ${numero ?? '?'} já está em ${ROTULO[para]}` }
  }
  const valida = podeTransicionarOP(op.status, para)
  if (!valida.ok) return { ok: false, numero, msg: `Pedido ${numero ?? '?'}: ${valida.motivo}` }

  // TRAVA DE PROGRAMAÇÃO (mapa mental 5.4): não entra em produção sem DATA PREVISTA
  // DE ENTREGA e CAMINHÃO (ou retirada pelo cliente). Kaique: "ela só manda pra
  // produção quando ela tem a data prevista — daí trava".
  if (para === 'EM_PRODUCAO') {
    const { data: ped } = await db()
      .from('toledo_pedidos')
      .select('data_prevista_pcp, veiculo_previsto_id, retirada_cliente')
      .eq('id', op.pedido_id)
      .maybeSingle()
    const prog = validarProgramacaoPCP({
      data_prevista: (ped?.data_prevista_pcp as string | null) ?? null,
      veiculo_id: (ped?.veiculo_previsto_id as string | null) ?? null,
      retirada_cliente: Boolean(ped?.retirada_cliente),
    })
    if (!prog.ok) return { ok: false, numero, msg: `Pedido ${numero ?? '?'}: ${prog.motivo}`, faltaProgramacao: true }
  }

  const patch: Record<string, unknown> = { status: para }
  if (para === 'EM_PRODUCAO') patch.entrada_ts = new Date().toISOString()
  if (para === 'FINALIZADO') patch.finalizado_ts = new Date().toISOString()
  if (para === 'PENDENTE') patch.entrada_ts = null // voltou pra fila: some o carimbo

  // Guard ATÔMICO de corrida (mesmo espírito do claim da migration 011): casa o
  // status lido. Se a OP mudou entre a leitura e o update (duplo-clique, 2 abas,
  // 2 operadores), a 2ª chamada casa 0 linhas e aborta — nada de evento, consumo
  // (baixa de estoque) nem carga em DOBRO.
  const { data: mudou, error } = await db()
    .from('toledo_ordens_producao')
    .update(patch)
    .eq('id', opId)
    .eq('status', op.status)
    .select('id')
  if (error) return { ok: false, numero, msg: `Pedido ${numero ?? '?'}: erro ao gravar (${error.message})` }
  if (!mudou || mudou.length === 0) {
    return { ok: false, numero, msg: `Pedido ${numero ?? '?'} já mudou de status — recarregue a tela.` }
  }

  await registrarEventoStatus({
    entidade: ENTIDADE,
    entidade_id: opId,
    de: op.status,
    para,
    usuario_id: perfil.user_id,
  })
  await auditar({
    usuario_id: perfil.user_id,
    acao: 'op.transicao_status',
    entidade: ENTIDADE,
    entidade_id: opId,
    antes: { status: op.status },
    depois: { status: para },
  })
  // Aviso automático ao cliente: pedido ENTROU EM PRODUÇÃO (best-effort). Em loop
  // (folha/massa) o caller silencia e dispara 1× por PEDIDO (evita spam de N msgs).
  if (para === 'EM_PRODUCAO' && opts.notificar !== false) {
    await dispararNotificacao('PRODUCAO', op.pedido_id, { usuarioId: perfil.user_id })
  }
  // OP finalizada dispara dois encadeamentos automáticos (ambos best-effort — nunca
  // derrubam a transição de status já gravada):
  if (para === 'FINALIZADO') {
    // (1) baixa do estoque o consumo teórico da OP (idempotente por ref 'OP:<id>').
    // Sem isto, estoque de bobina, custo médio/CMV e a tela de Capacidade são ficção.
    try {
      const rc = await aplicarConsumoTeorico(opId)
      if (!rc.ok) console.warn('[consumo-teorico] OP', opId, '—', rc.mensagem)
    } catch (e) {
      console.error('[consumo-teorico] falhou', opId, e)
    }
    // (2) se o pedido inteiro finalizou, entra sozinho numa carga automática por cidade.
    await alocarPedidoEmCarga(op.pedido_id)
  }
  return { ok: true, numero, pedidoId: op.pedido_id, msg: `Pedido ${numero ?? '?'} → ${ROTULO[para]}` }
}

/** Botões Aguardando / Produção / Finalizado (pcp e producao). */
export async function moverStatusOP(opId: string, para: StatusOP): Promise<RespostaAcao> {
  try {
    const { perfil } = await exigirPapel('pcp', 'producao')
    if (!STATUS_VALIDOS.includes(para)) return { ok: false, msg: 'Status inválido' }
    const r = await moverUmaOP(perfil, opId, para)
    revalidatePath(ROTA)
    return { ok: r.ok, msg: r.msg }
  } catch (e) {
    return tratarErro(e)
  }
}

/**
 * Impressão da folha do PCP → o pedido entra "Em produção" sozinho: avança TODAS
 * as OPs PENDENTE do pedido para EM_PRODUCAO (reusa moverUmaOP: guard atômico +
 * evento + auditoria + aviso PRODUÇÃO ao cliente). Best-effort — nunca bloqueia a
 * impressão; se quem imprime não for PCP/produção, apenas não move.
 */
export async function marcarPedidoEmProducao(pedidoId: string): Promise<RespostaAcao> {
  try {
    const { perfil } = await exigirPapel('pcp', 'producao')
    const { data: ops } = await db()
      .from('toledo_ordens_producao')
      .select('id')
      .eq('pedido_id', pedidoId)
      .eq('status', 'PENDENTE')
    let n = 0
    for (const op of ops ?? []) {
      const r = await moverUmaOP(perfil, op.id as string, 'EM_PRODUCAO', { notificar: false })
      if (r.ok) n += 1
    }
    // 1 aviso "em produção" pro pedido inteiro (não 1 por OP).
    if (n > 0) await dispararNotificacao('PRODUCAO', pedidoId, { usuarioId: perfil.user_id })
    revalidatePath(ROTA)
    return { ok: n > 0, msg: n > 0 ? `${n} ordem(ns) em produção.` : 'Nenhuma ordem pendente para iniciar.' }
  } catch (e) {
    return tratarErro(e)
  }
}

/** Ação em massa: "todas as <tipo> → produção" (call 08:03, spec §7.2). */
export async function moverEmMassaOP(opIds: string[], para: StatusOP): Promise<RespostaAcao> {
  try {
    const { perfil } = await exigirPapel('pcp', 'producao')
    if (!STATUS_VALIDOS.includes(para)) return { ok: false, msg: 'Status inválido' }
    const unicos = [...new Set(opIds)].filter(Boolean)
    if (unicos.length === 0) return { ok: false, msg: 'Nenhum pedido selecionado' }

    let movidos = 0
    const bloqueios: string[] = []
    const pedidosProducao = new Set<string>()
    for (const opId of unicos) {
      const r = await moverUmaOP(perfil, opId, para, { notificar: false }) // validação + evento próprio
      if (r.ok) {
        movidos += 1
        if (para === 'EM_PRODUCAO' && r.pedidoId) pedidosProducao.add(r.pedidoId)
      } else bloqueios.push(r.msg)
    }
    // 1 aviso "em produção" por PEDIDO (não por OP) — evita spam de WhatsApp.
    for (const pid of pedidosProducao) await dispararNotificacao('PRODUCAO', pid, { usuarioId: perfil.user_id })
    revalidatePath(ROTA)
    const resumo =
      bloqueios.length === 0
        ? `${movidos} movido(s) para ${ROTULO[para]}`
        : `${movidos} movido(s) · ${bloqueios.length} bloqueado(s) (${bloqueios.join('; ')})`
    return { ok: movidos > 0, msg: resumo }
  } catch (e) {
    return tratarErro(e)
  }
}

/** Toggle de prioridade do PEDIDO (só pcp; admin passa). */
export async function alternarPrioridade(opId: string): Promise<RespostaAcao> {
  try {
    const { perfil } = await exigirPapel('pcp')
    const op = await buscarOP(opId)
    if (!op || !op.pedido) return { ok: false, msg: 'Ordem de produção não encontrada' }

    const nova = !op.pedido.prioridade
    const { error } = await db().from('toledo_pedidos').update({ prioridade: nova }).eq('id', op.pedido_id)
    if (error) return { ok: false, msg: `Erro ao gravar (${error.message})` }

    await auditar({
      usuario_id: perfil.user_id,
      acao: 'pedido.prioridade',
      entidade: 'pedido',
      entidade_id: op.pedido_id,
      antes: { prioridade: op.pedido.prioridade },
      depois: { prioridade: nova },
    })
    revalidatePath(ROTA)
    return { ok: true, msg: nova ? `Prioridade ativada — Pedido ${op.pedido.numero}` : `Prioridade removida — Pedido ${op.pedido.numero}` }
  } catch (e) {
    return tratarErro(e)
  }
}

/**
 * Cancelar com motivo (só pcp) — spec §7.3.
 * PENDÊNCIA TÉCNICA: 'CANCELADO' ainda não existe no check da OP (migration
 * 00X_op_cancelado.sql) nem em TRANSICOES_OP de domain/status.ts. O guard de
 * transição está inline aqui até a extensão do domínio; quando a migration
 * aplicar, esta action passa a funcionar sem mudança de código.
 */
export async function cancelarOP(opId: string, motivo: string, detalhe: string): Promise<RespostaAcao> {
  try {
    const { perfil } = await exigirPapel('pcp')
    if (!(MOTIVOS_CANCELAMENTO as readonly string[]).includes(motivo)) {
      return { ok: false, msg: 'Selecione o motivo do cancelamento' }
    }
    const texto = detalhe.trim()
    if (motivo === 'OUTRO' && !texto) return { ok: false, msg: 'Descreva o motivo do cancelamento' }

    const op = await buscarOP(opId)
    if (!op) return { ok: false, msg: 'Ordem de produção não encontrada' }
    if (op.status === 'FINALIZADO') {
      return { ok: false, msg: `Pedido ${op.pedido?.numero ?? '?'} já finalizado — não pode ser cancelado` }
    }

    const { error } = await db().from('toledo_ordens_producao').update({ status: 'CANCELADO' }).eq('id', opId)
    if (error) {
      // Check constraint ainda sem 'CANCELADO' → migration pendente (spec §7.3)
      return { ok: false, msg: 'Cancelamento indisponível: migração de status CANCELADO ainda não aplicada. Avise o suporte.' }
    }

    const motivoCompleto = texto ? `${motivo}: ${texto}` : motivo
    await registrarEventoStatus({
      entidade: ENTIDADE,
      entidade_id: opId,
      de: op.status,
      para: 'CANCELADO',
      usuario_id: perfil.user_id,
      motivo: motivoCompleto,
    })
    await auditar({
      usuario_id: perfil.user_id,
      acao: 'op.cancelar',
      entidade: ENTIDADE,
      entidade_id: opId,
      antes: { status: op.status },
      depois: { status: 'CANCELADO', motivo: motivoCompleto },
    })
    // Cancelar a última OP bloqueadora pode tornar o pedido "totalmente finalizado"
    // (as OPs ativas restantes já em FINALIZADO). Como o gatilho normal da carga é só
    // o ramo FINALIZADO de moverUmaOP, disparamos aqui também — senão o pedido ficaria
    // preso fora da logística. Best-effort: auto.ts é try/catch e reavalia pronto+carga.
    await alocarPedidoEmCarga(op.pedido_id)

    revalidatePath(ROTA)
    return { ok: true, msg: `Pedido ${op.pedido?.numero ?? '?'} cancelado (${motivo})` }
  } catch (e) {
    return tratarErro(e)
  }
}

/**
 * Atribuir máquina à OP (só pcp) — PLANO 3.2: sugestão por tipo, confirmação manual.
 * ADENDO A1: máquina PARADA/MANUTENÇÃO/QUEBRADA não bloqueia de forma absoluta —
 * exige motivo (override registrado: quem, quando, por quê).
 */
export async function atribuirMaquina(opId: string, maquinaId: string, motivoOverride?: string): Promise<RespostaAcao> {
  try {
    const { perfil } = await exigirPapel('pcp')
    const op = await buscarOP(opId)
    if (!op) return { ok: false, msg: 'Ordem de produção não encontrada' }
    const numero = op.pedido?.numero ?? '?'

    let nome = 'nenhuma'
    let override: { status: StatusMaquina; motivo: string } | null = null
    const novoId = maquinaId || null
    if (novoId) {
      const { data: maquina } = await db()
        .from('toledo_maquinas')
        .select('id, nome, ativo, status_operacional, status_motivo')
        .eq('id', novoId)
        .maybeSingle()
      if (!maquina || !maquina.ativo) return { ok: false, msg: 'Máquina inválida ou inativa' }
      nome = maquina.nome as string

      const st = (maquina.status_operacional ?? 'OPERANDO') as StatusMaquina
      if (maquinaPrecisaAviso(st)) {
        const motivo = (motivoOverride ?? '').trim()
        if (!motivo) {
          const detalhe = maquina.status_motivo ? ` (${maquina.status_motivo})` : ''
          return {
            ok: false,
            precisaOverride: true,
            msg: `Máquina ${nome} está ${STATUS_MAQUINA_LABEL[st]}${detalhe} — informe o motivo para atribuir mesmo assim`,
          }
        }
        override = { status: st, motivo }
      }
    }

    const { error } = await db().from('toledo_ordens_producao').update({ maquina_id: novoId }).eq('id', opId)
    if (error) return { ok: false, msg: `Erro ao gravar (${error.message})` }

    await auditar({
      usuario_id: perfil.user_id,
      acao: override ? 'op.atribuir_maquina_override' : 'op.atribuir_maquina',
      entidade: ENTIDADE,
      entidade_id: opId,
      depois: {
        maquina_id: novoId,
        ...(override && {
          maquina_status_operacional: override.status,
          override_validacao: true,
          override_motivo: override.motivo,
        }),
      },
    })
    revalidatePath(ROTA)
    if (!novoId) return { ok: true, msg: `Máquina removida do Pedido ${numero}` }
    return {
      ok: true,
      msg: override
        ? `Máquina ${nome} (${STATUS_MAQUINA_LABEL[override.status]}) atribuída ao Pedido ${numero} — override registrado`
        : `Máquina ${nome} atribuída ao Pedido ${numero}`,
    }
  } catch (e) {
    return tratarErro(e)
  }
}


// ── PROGRAMAÇÃO DO PCP (mapa mental 5.4) ───────────────────────────────────
// "Quando passar de Pendente para Em Produção: quem é do PCP tem que colocar QUAL
//  DATA PREVISTA DE ENTREGA, E QUAL CAMINHÃO VAI CARREGAR."
// A Celeste programa assim hoje: "pedido 234 é o Vital, pedido 56 é o Elton".

export interface ProgramacaoPayload {
  pedidoId: string
  data_prevista: string | null
  veiculo_id: string | null
  retirada_cliente: boolean
}

/**
 * Grava a programação no pedido e, se tudo estiver completo, já manda as OPs
 * PENDENTE do pedido para EM_PRODUCAO — que é o gesto único que a Celeste faz.
 * O aviso ao cliente sai 1× por PEDIDO (não por OP), com a data REAL.
 */
export async function programarEIniciarProducao(p: ProgramacaoPayload): Promise<RespostaAcao> {
  try {
    const { perfil } = await exigirPapel('pcp', 'producao')

    const prog = validarProgramacaoPCP({
      data_prevista: p.data_prevista,
      veiculo_id: p.veiculo_id,
      retirada_cliente: p.retirada_cliente,
    })
    if (!prog.ok) return { ok: false, msg: prog.motivo }

    const { data: antes } = await db()
      .from('toledo_pedidos')
      .select('numero, data_prevista_pcp, veiculo_previsto_id, retirada_cliente, data_maxima_entrega')
      .eq('id', p.pedidoId)
      .maybeSingle()
    if (!antes) return { ok: false, msg: 'Pedido não encontrado' }

    const patch = {
      data_prevista_pcp: p.data_prevista,
      veiculo_previsto_id: p.retirada_cliente ? null : p.veiculo_id,
      retirada_cliente: p.retirada_cliente,
    }
    const { error } = await db().from('toledo_pedidos').update(patch).eq('id', p.pedidoId)
    if (error) return { ok: false, msg: `Erro ao gravar a programação (${error.message})` }

    await auditar({
      usuario_id: perfil.user_id,
      acao: 'pedido.programar_producao',
      entidade: 'toledo_pedidos',
      entidade_id: p.pedidoId,
      antes: {
        data_prevista_pcp: antes.data_prevista_pcp,
        veiculo_previsto_id: antes.veiculo_previsto_id,
        retirada_cliente: antes.retirada_cliente,
      },
      depois: patch,
    })

    // Avisa se o PCP estourou o prazo prometido pelo comercial — informa, não bloqueia.
    const prazo = avaliarPrazo({
      data_maxima: (antes.data_maxima_entrega as string | null) ?? null,
      data_prevista: p.data_prevista,
    })
    const alerta = prazo.situacao === 'ESTOURA' ? ` ⚠️ ${prazo.aviso}` : ''

    // Move as OPs pendentes do pedido (a trava acima já está satisfeita).
    const { data: ops } = await db()
      .from('toledo_ordens_producao')
      .select('id')
      .eq('pedido_id', p.pedidoId)
      .eq('status', 'PENDENTE')
    let n = 0
    for (const op of ops ?? []) {
      const r = await moverUmaOP(perfil, op.id as string, 'EM_PRODUCAO', { notificar: false })
      if (r.ok) n += 1
    }
    if (n > 0) await dispararNotificacao('PRODUCAO', p.pedidoId, { usuarioId: perfil.user_id })

    revalidatePath(ROTA)
    return {
      ok: true,
      msg:
        n > 0
          ? `Pedido ${antes.numero} programado e em produção (${n} ordem${n > 1 ? 'ns' : ''}).${alerta}`
          : `Programação salva para o pedido ${antes.numero}.${alerta}`,
    }
  } catch (e) {
    return tratarErro(e)
  }
}
