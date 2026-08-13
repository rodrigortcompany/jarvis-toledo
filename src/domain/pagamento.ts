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

export type SituacaoEntrada = 'SEM_ACORDO' | 'ABAIXO' | 'OK'

export interface ConferenciaEntrada {
  situacao: SituacaoEntrada
  /** Quanto falta para cumprir o combinado. Zero quando não falta nada. */
  falta: number
}

/**
 * A ENTRADA COMBINADA NA VENDA × A RECEBIDA NO CAIXA.
 *
 * 🔴 São dois números de donos diferentes, e é de propósito. A vendedora
 * registra o COMBINADO ao marcar Ganho ("fechei PIX com R$ 5.000 de entrada") —
 * é a condição da venda, e ela é quem estava na conversa com o cliente. O
 * financeiro registra o RECEBIDO, com comprovante e conta bancária. Promessa e
 * fato.
 *
 * Até 13/08/2026 os dois não se falavam: o financeiro clicava "Liberar mesmo
 * assim" sem ver o que tinha sido vendido. Liberar manda cortar bobina — é
 * irreversível, e o dado tem que estar na cara de quem decide.
 *
 * ⚠️ ISTO NÃO TRAVA NADA. Às vezes o cliente é bom e o dinheiro cai amanhã; a
 * decisão continua do financeiro. Ele só não decide sem saber.
 *
 * ⚠️ E NÃO SE PRÉ-PREENCHE o campo de recebido com o combinado. Campo de fato
 * preenchido com promessa vira clique de confirmação, e o caixa passa a
 * acreditar em dinheiro que ninguém viu cair — erro silencioso, que é o pior
 * modo de falha deste sistema. O financeiro digita olhando o comprovante.
 */
export function conferirEntrada(v: {
  combinada: number | null | undefined
  recebida: number | null | undefined
}): ConferenciaEntrada {
  const combinada = Number(v.combinada ?? 0)
  const recebida = Number(v.recebida ?? 0)

  // Venda sem entrada acordada não tem o que conferir. Dizer "faltam R$ 0"
  // encheria a tela de confirmação verde sobre um acordo que não existe.
  if (!Number.isFinite(combinada) || combinada <= 0) return { situacao: 'SEM_ACORDO', falta: 0 }

  // Meio centavo é arredondamento de PIX, não inadimplência — mesma tolerância
  // de `statusPagamento`.
  if (recebida + 0.005 >= combinada) return { situacao: 'OK', falta: 0 }

  return { situacao: 'ABAIXO', falta: Math.round((combinada - recebida) * 100) / 100 }
}
