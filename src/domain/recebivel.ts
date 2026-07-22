// Regras puras de CONTAS A RECEBER: aging por faixa de atraso, DSO e gerador de
// parcelas previstas. O SALDO real vem do ledger de pagamento do pedido
// (saldoAReceber, em pagamento.ts); aqui cuidamos de VENCIMENTO e faixa. Sem I/O.

/** Datas 'YYYY-MM-DD' — ancoragem UTC explícita (CONVENTIONS 8). */
function toUTC(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number)
  return Date.UTC(y, (m ?? 1) - 1, d ?? 1)
}
function diffDias(from: string, to: string): number {
  return Math.round((toUTC(to) - toUTC(from)) / 86_400_000)
}
function addDias(ymd: string, dias: number): string {
  const dt = new Date(toUTC(ymd) + dias * 86_400_000)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${dt.getUTCFullYear()}-${p(dt.getUTCMonth() + 1)}-${p(dt.getUTCDate())}`
}
const round2 = (n: number) => Math.round(n * 100) / 100

// ── Aging (faixas de atraso do recebível) ────────────────────────────────────
export type FaixaAging = 'A_VENCER' | 'D1_30' | 'D31_60' | 'D61_90' | 'D90_MAIS'
export const AGING_ORDEM: FaixaAging[] = ['A_VENCER', 'D1_30', 'D31_60', 'D61_90', 'D90_MAIS']
export const ROTULO_AGING: Record<FaixaAging, string> = {
  A_VENCER: 'A vencer',
  D1_30: 'Atraso 1–30d',
  D31_60: 'Atraso 31–60d',
  D61_90: 'Atraso 61–90d',
  D90_MAIS: 'Atraso 90+d',
}

/** Faixa de aging pelo atraso (hoje − vencimento). Sem vencimento → A vencer. */
export function faixaAging(vencimento: string | null, hoje: string): FaixaAging {
  if (!vencimento) return 'A_VENCER'
  const atraso = diffDias(vencimento, hoje)
  if (atraso <= 0) return 'A_VENCER'
  if (atraso <= 30) return 'D1_30'
  if (atraso <= 60) return 'D31_60'
  if (atraso <= 90) return 'D61_90'
  return 'D90_MAIS'
}

export interface ItemAging {
  vencimento: string | null
  saldo: number
}

/** Distribui o saldo real dos pedidos por faixa de aging (ignora saldo ≤ 0). */
export function agingPedidos(itens: ItemAging[], hoje: string): Record<FaixaAging, { n: number; valor: number }> {
  const base: Record<FaixaAging, { n: number; valor: number }> = {
    A_VENCER: { n: 0, valor: 0 },
    D1_30: { n: 0, valor: 0 },
    D31_60: { n: 0, valor: 0 },
    D61_90: { n: 0, valor: 0 },
    D90_MAIS: { n: 0, valor: 0 },
  }
  for (const it of itens) {
    if (it.saldo <= 0) continue
    const f = faixaAging(it.vencimento, hoje)
    base[f].n += 1
    base[f].valor = round2(base[f].valor + it.saldo)
  }
  return base
}

/** Total vencido (todas as faixas de atraso). */
export function totalVencido(aging: Record<FaixaAging, { n: number; valor: number }>): number {
  return round2(aging.D1_30.valor + aging.D31_60.valor + aging.D61_90.valor + aging.D90_MAIS.valor)
}

/**
 * DSO (prazo médio de recebimento, em dias) = carteira ÷ recebido no período ×
 * dias do período. Sem recebimento no período → indefinido (null).
 */
export function dso(carteira: number, recebidoPeriodo: number, dias: number): number | null {
  if (recebidoPeriodo <= 0) return null
  return Math.round((carteira / recebidoPeriodo) * dias)
}

// ── Gerador de parcelas previstas (condição de pagamento) ────────────────────
export interface ParcelaGerada {
  parcela: number
  vencimento: string
  valor: number
}
export const CONDICOES = [
  { valor: 'AVISTA', rotulo: 'À vista' },
  { valor: 'D30', rotulo: '30 dias' },
  { valor: 'ENTRADA_30', rotulo: 'Entrada + 30' },
  { valor: 'D30_60_90', rotulo: '30/60/90' },
  { valor: 'D28_28_28', rotulo: '28/56/84' },
] as const

/** Gera as parcelas previstas dividindo o total (centavos exatos na última). */
export function planoParcelas(total: number, condicao: string, dataBase: string): ParcelaGerada[] {
  const cents = Math.round(total * 100)
  const gerar = (dias: number[]): ParcelaGerada[] => {
    const n = dias.length
    const base = Math.floor(cents / n)
    const resto = cents - base * n
    return dias.map((d, i) => ({
      parcela: i + 1,
      vencimento: addDias(dataBase, d),
      valor: (base + (i === n - 1 ? resto : 0)) / 100,
    }))
  }
  switch (condicao) {
    case 'D30':
      return gerar([30])
    case 'ENTRADA_30':
      return gerar([0, 30])
    case 'D30_60_90':
      return gerar([30, 60, 90])
    case 'D28_28_28':
      return gerar([28, 56, 84])
    case 'AVISTA':
    default:
      return gerar([0])
  }
}
