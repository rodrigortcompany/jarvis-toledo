// Regras puras de TESOURARIA (contas bancárias + movimentos de caixa).
// Saldo de uma conta = saldo inicial + entradas − saídas. SEM Next/Supabase.

export interface MovimentoCaixa {
  tipo: 'ENTRADA' | 'SAIDA'
  valor: number
}

/** Saldo atual da conta = saldo inicial + Σ(entradas) − Σ(saídas), 2 casas. */
export function saldoConta(saldoInicial: number, movimentos: MovimentoCaixa[]): number {
  const delta = movimentos.reduce(
    (a, m) => a + (m.tipo === 'ENTRADA' ? 1 : -1) * (Number.isFinite(m.valor) ? m.valor : 0),
    0,
  )
  return Math.round((saldoInicial + delta) * 100) / 100
}

/** Saldo consolidado = soma dos saldos das contas (2 casas). */
export function saldoConsolidado(saldos: number[]): number {
  return Math.round(saldos.reduce((a, s) => a + s, 0) * 100) / 100
}

/** Totais de um conjunto de movimentos: entradas, saídas e líquido. */
export function totaisMovimento(movimentos: MovimentoCaixa[]): { entradas: number; saidas: number; liquido: number } {
  let entradas = 0
  let saidas = 0
  for (const m of movimentos) {
    const v = Number.isFinite(m.valor) ? m.valor : 0
    if (m.tipo === 'ENTRADA') entradas += v
    else saidas += v
  }
  entradas = Math.round(entradas * 100) / 100
  saidas = Math.round(saidas * 100) / 100
  return { entradas, saidas, liquido: Math.round((entradas - saidas) * 100) / 100 }
}
