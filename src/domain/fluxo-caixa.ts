// Regras puras de FLUXO DE CAIXA: resumo mensal (realizado), projeção de saldo
// (a partir do caixa atual + a receber − a pagar) e runway. SEM I/O.

const round2 = (n: number) => Math.round(n * 100) / 100

// ── Aritmética de mês 'YYYY-MM' (sem Date, seguro em qualquer fuso) ──────────
/** Desloca um mês 'YYYY-MM' por `delta` meses (pode ser negativo). */
export function shiftMes(mes: string, delta: number): string {
  const [y, m] = mes.split('-').map(Number)
  const idx = y * 12 + (m - 1) + delta
  const yy = Math.floor(idx / 12)
  const mm = (idx % 12) + 1
  return `${yy}-${String(mm).padStart(2, '0')}`
}
/** Sequência de `n` meses a partir de `mesInicio` (inclusive). */
export function mesesSequencia(mesInicio: string, n: number): string[] {
  return Array.from({ length: Math.max(0, n) }, (_, i) => shiftMes(mesInicio, i))
}

export interface Lancamento {
  data: string | null // 'YYYY-MM-DD'
  valor: number
}
export interface ResumoMes {
  mes: string
  entradas: number
  saidas: number
  liquido: number
}

/** Consolida entradas e saídas por mês, nos meses pedidos (na ordem dada). */
export function resumoMensal(entradas: Lancamento[], saidas: Lancamento[], meses: string[]): ResumoMes[] {
  const mapE = new Map<string, number>()
  const mapS = new Map<string, number>()
  for (const e of entradas) if (e.data) mapE.set(e.data.slice(0, 7), round2((mapE.get(e.data.slice(0, 7)) ?? 0) + e.valor))
  for (const s of saidas) if (s.data) mapS.set(s.data.slice(0, 7), round2((mapS.get(s.data.slice(0, 7)) ?? 0) + s.valor))
  return meses.map((mes) => {
    const ent = mapE.get(mes) ?? 0
    const sai = mapS.get(mes) ?? 0
    return { mes, entradas: ent, saidas: sai, liquido: round2(ent - sai) }
  })
}

export interface ItemVencimento {
  vencimento: string | null
  valor: number
}

/**
 * Distribui itens (a receber / a pagar) nos meses projetados pelo vencimento.
 * Vencido (antes do 1º mês) cai no 1º mês (esperado o quanto antes); além do
 * horizonte é ignorado; sem vencimento não projeta.
 */
export function bucketPorMes(itens: ItemVencimento[], meses: string[]): Map<string, number> {
  const map = new Map<string, number>()
  if (meses.length === 0) return map
  const primeiro = meses[0]
  const ultimo = meses[meses.length - 1]
  for (const it of itens) {
    if (!it.vencimento) continue
    let mes = it.vencimento.slice(0, 7)
    if (mes < primeiro) mes = primeiro
    if (mes > ultimo) continue
    map.set(mes, round2((map.get(mes) ?? 0) + it.valor))
  }
  return map
}

export interface ProjecaoMes extends ResumoMes {
  saldoFim: number
}

/** Projeta o saldo acumulado mês a mês a partir do saldo inicial. */
export function projetarSaldo(saldoInicial: number, resumo: ResumoMes[]): ProjecaoMes[] {
  let saldo = round2(saldoInicial)
  return resumo.map((r) => {
    saldo = round2(saldo + r.liquido)
    return { ...r, saldoFim: saldo }
  })
}

/** Menor saldo projetado (ponto de aperto) e o mês em que acontece. */
export function menorSaldo(proj: ProjecaoMes[]): { mes: string; saldo: number } | null {
  if (proj.length === 0) return null
  return proj.reduce(
    (min, p) => (p.saldoFim < min.saldo ? { mes: p.mes, saldo: p.saldoFim } : min),
    { mes: proj[0].mes, saldo: proj[0].saldoFim },
  )
}

/**
 * Runway em meses = saldo atual ÷ queima média mensal. Queima ≤ 0 (não queima
 * caixa) → null (fôlego indefinido).
 */
export function runwayMeses(saldoAtual: number, queimaMensal: number): number | null {
  if (queimaMensal <= 0) return null // não queima → fôlego indefinido
  if (saldoAtual <= 0) return 0 // já no vermelho → sem fôlego (nunca meses negativos)
  return Math.floor(saldoAtual / queimaMensal)
}

/**
 * Queima média mensal (saídas − entradas) do realizado; 0 se não queima.
 * Divide só pelos meses COM movimento — meses zerados não diluem a média
 * (senão o runway infla no começo, quando quase todo mês está vazio).
 */
export function queimaMedia(resumo: ResumoMes[]): number {
  const ativos = resumo.filter((r) => r.entradas !== 0 || r.saidas !== 0)
  if (ativos.length === 0) return 0
  const total = ativos.reduce((a, r) => a + (r.saidas - r.entradas), 0)
  return round2(Math.max(0, total / ativos.length))
}
