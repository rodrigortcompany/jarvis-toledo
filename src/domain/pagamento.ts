// Regras puras de pagamento do pedido (entrada + parcelas → % pago / saldo).
// SEM Next/Supabase. O status_pagamento do pedido é DERIVADO do total pago vs total.

export type TipoPagamento = 'ENTRADA' | 'PARCELA'
export type StatusPagamento = 'PENDENTE' | 'PARCIAL' | 'PAGO'

/** Soma dos pagamentos (2 casas). */
export function somaPagamentos(pagamentos: { valor: number }[]): number {
  return Math.round(pagamentos.reduce((a, p) => a + (Number.isFinite(p.valor) ? p.valor : 0), 0) * 100) / 100
}

/** Status derivado: PAGO quando quita (tolerância de meio centavo); PARCIAL se >0. */
export function statusPagamento(pago: number, total: number): StatusPagamento {
  if (total > 0 && pago + 0.005 >= total) return 'PAGO'
  if (pago > 0) return 'PARCIAL'
  return 'PENDENTE'
}

/**
 * % pago (0–100, 1 casa). Total 0 → 100 se houve pagamento, senão 0.
 *
 * ⚠️ NUNCA mostra 100% com saldo em aberto. O arredondamento fazia 99,99 de 100
 * virar "100%" ao lado de "saldo R$ 0,01" e "PARCIAL" — três informações na
 * mesma tela contando histórias diferentes. Quem olha barra de progresso cheia
 * entende "quitado", e aqui isso liberaria a cobrança na cabeça da pessoa.
 * Só chega a 100% quem `statusPagamento` considera PAGO.
 */
export function percentualPago(pago: number, total: number): number {
  if (total <= 0) return pago > 0 ? 100 : 0
  const pct = Math.max(0, Math.round((pago / total) * 1000) / 10)
  if (pct >= 100 && statusPagamento(pago, total) !== 'PAGO') return 99.9
  return Math.min(100, pct)
}

/** Saldo a receber (nunca negativo, 2 casas). */
export function saldoAReceber(pago: number, total: number): number {
  return Math.max(0, Math.round((total - pago) * 100) / 100)
}
