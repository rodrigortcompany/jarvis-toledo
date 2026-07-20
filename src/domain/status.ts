// Transições de status + gate de pagamento — PLANO 1.3 (PEDIDO/EVENTO_STATUS) e 3.4.
// "Deu OK e foi pago, já vai para o PCP" (call 09:25) — pagamento é pré-condição.
// Toda violação: bloqueio OU alerta com override registrado em EVENTO_STATUS.

export type StatusPagamento = 'PENDENTE' | 'PARCIAL' | 'PAGO'
export type StatusOP = 'PENDENTE' | 'EM_PRODUCAO' | 'FINALIZADO'

const TRANSICOES_OP: Record<StatusOP, StatusOP[]> = {
  PENDENTE: ['EM_PRODUCAO'],
  EM_PRODUCAO: ['FINALIZADO', 'PENDENTE'], // voltar pra fila é permitido (erro operacional)
  FINALIZADO: [],
}

export type ResultadoTransicao =
  | { ok: true }
  | { ok: false; motivo: string; permite_override: boolean }

/** Pedido pode entrar na fila do PCP? Gate: PAGO (ou override registrado). */
export function podeEntrarFilaPCP(args: {
  status_pagamento: StatusPagamento
  receita_existe: boolean
}): ResultadoTransicao {
  if (!args.receita_existe) {
    return { ok: false, motivo: 'Produto sem receita cadastrada para a variante', permite_override: false }
  }
  if (args.status_pagamento !== 'PAGO') {
    return {
      ok: false,
      motivo: `Pagamento ${args.status_pagamento} — pedido só entra no PCP após PAGO`,
      permite_override: true, // liberação com override registrado (quem, quando, por quê)
    }
  }
  return { ok: true }
}

/** Transição de OP no Kanban. */
export function podeTransicionarOP(de: StatusOP, para: StatusOP): ResultadoTransicao {
  if (TRANSICOES_OP[de].includes(para)) return { ok: true }
  return { ok: false, motivo: `Transição ${de} → ${para} não permitida`, permite_override: false }
}

export interface EventoStatus {
  entidade: string
  entidade_id: string
  de: string
  para: string
  usuario_id: string
  motivo?: string | null
  override_validacao?: boolean
}

/** Monta o registro de EVENTO_STATUS (histórico + auditoria de overrides). */
export function montarEvento(e: EventoStatus): EventoStatus & { ts: string } {
  return { ...e, ts: new Date().toISOString() }
}
