// Regras puras dos dashboards (agregação e período). SEM Next/Supabase.
// Datas em 'yyyy-mm-dd'; mês atual calculado sem aritmética de Date local
// (CONVENTIONS 8) — só manipulação de string a partir do "hoje" em SP.

const MESES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
]

/** Intervalo [inicio, proximo) do mês atual a partir do "hoje" (yyyy-mm-dd em SP). */
export function intervaloMesAtual(hojeISO: string): { inicio: string; proximo: string; rotulo: string } {
  const [y, m] = hojeISO.slice(0, 10).split('-').map(Number)
  const mm = String(m).padStart(2, '0')
  const proY = m === 12 ? y + 1 : y
  const proM = m === 12 ? 1 : m + 1
  return {
    inicio: `${y}-${mm}-01`,
    proximo: `${proY}-${String(proM).padStart(2, '0')}-01`,
    rotulo: `${MESES[m - 1]}/${y}`,
  }
}

/** Percentual (0..100, 1 casa) de parte/total. 0 se total<=0. */
export function pct(parte: number, total: number): number {
  if (total <= 0) return 0
  return Math.round((parte / total) * 1000) / 10
}

/** Soma segura de um campo numérico (aceita number|string|null). */
export function somar<T>(linhas: T[], campo: (t: T) => number | string | null | undefined): number {
  let s = 0
  for (const l of linhas) {
    const v = campo(l)
    const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : 0
    if (Number.isFinite(n)) s += n
  }
  return Math.round(s * 100) / 100
}

/** Agrupa contagem por chave (ex.: status). */
export function contarPor<T>(linhas: T[], chave: (t: T) => string): Record<string, number> {
  const r: Record<string, number> = {}
  for (const l of linhas) {
    const k = chave(l)
    r[k] = (r[k] ?? 0) + 1
  }
  return r
}

export type TomKpi = 'cinza' | 'verde' | 'vermelho' | 'laranja' | 'amarelo' | 'azul' | 'roxo' | 'ouro'

/** Um cartão de número no dashboard. */
export interface Kpi {
  titulo: string
  valor: string
  sub?: string
  tom?: TomKpi
}
