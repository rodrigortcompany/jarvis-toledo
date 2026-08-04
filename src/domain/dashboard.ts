// Regras puras dos dashboards (agregação e período). SEM Next/Supabase.
// Datas em 'yyyy-mm-dd'; mês atual calculado sem aritmética de Date local
// (CONVENTIONS 8) — só manipulação de string a partir do "hoje" em SP.

import { somarDias } from './cadencia'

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

// ── Filtro de período ────────────────────────────────────────────────────────
export type PeriodoTipo =
  | 'mes_atual'
  | 'mes_passado'
  | '7d'
  | '30d'
  | '90d'
  | '6m'
  | 'ytd'
  | '12m'
  | 'tudo'
  | 'custom'

/**
 * Presets do filtro, na ordem em que aparecem na barra.
 *
 * REGRA (Rodrigo, 04/08/2026): mesma régua do print que ele mandou — mês atual,
 * mês passado, 7d, 30d, 90d, 6M, YTD, 12M, tudo e personalizado. Rótulos curtos
 * de propósito: a barra tem que caber numa linha.
 */
export const PERIODOS: { valor: PeriodoTipo; rotulo: string }[] = [
  { valor: 'mes_atual', rotulo: 'Mês atual' },
  { valor: 'mes_passado', rotulo: 'Mês passado' },
  { valor: '7d', rotulo: '7d' },
  { valor: '30d', rotulo: '30d' },
  { valor: '90d', rotulo: '90d' },
  { valor: '6m', rotulo: '6M' },
  { valor: 'ytd', rotulo: 'YTD' },
  { valor: '12m', rotulo: '12M' },
  { valor: 'tudo', rotulo: 'Tudo' },
  { valor: 'custom', rotulo: 'Personalizado' },
]

/** Intervalo [inicio, fim) — `fim` é EXCLUSIVO (comparar com `< fim`). */
export interface Intervalo {
  inicio: string
  fim: string
  rotulo: string
  tipo: PeriodoTipo
}

/**
 * Resolve o intervalo a partir do tipo escolhido. Default = últimos 30 dias.
 * `de`/`ate` (yyyy-mm-dd) só valem quando tipo='custom'.
 */
export function intervaloPeriodo(tipo: string, hojeISO: string, de?: string | null, ate?: string | null): Intervalo {
  const hoje = hojeISO.slice(0, 10)
  if (tipo === 'mes_atual') {
    const m = intervaloMesAtual(hoje)
    return { inicio: m.inicio, fim: m.proximo, rotulo: `Mês atual (${m.rotulo})`, tipo: 'mes_atual' }
  }
  if (tipo === 'mes_passado') {
    const [y, mo] = hoje.split('-').map(Number)
    const py = mo === 1 ? y - 1 : y
    const pm = mo === 1 ? 12 : mo - 1
    const inicio = `${py}-${String(pm).padStart(2, '0')}-01`
    const fim = `${y}-${String(mo).padStart(2, '0')}-01`
    return { inicio, fim, rotulo: `Mês passado (${MESES[pm - 1]}/${py})`, tipo: 'mes_passado' }
  }
  if (tipo === 'custom' && de && ate) {
    const a = de.slice(0, 10)
    const b = ate.slice(0, 10)
    const [ini, atef] = a <= b ? [a, b] : [b, a]
    return { inicio: ini, fim: somarDias(atef, 1), rotulo: `${ini} a ${atef}`, tipo: 'custom' }
  }
  // Janelas em dias corridos, todas INCLUINDO hoje (por isso -(n-1) e fim+1).
  const dias: Record<string, { d: number; rotulo: string; tipo: PeriodoTipo }> = {
    '7d': { d: 7, rotulo: 'Últimos 7 dias', tipo: '7d' },
    '30d': { d: 30, rotulo: 'Últimos 30 dias', tipo: '30d' },
    '90d': { d: 90, rotulo: 'Últimos 90 dias', tipo: '90d' },
    '6m': { d: 182, rotulo: 'Últimos 6 meses', tipo: '6m' },
    '12m': { d: 365, rotulo: 'Últimos 12 meses', tipo: '12m' },
  }
  const j = dias[tipo]
  if (j) return { inicio: somarDias(hoje, -(j.d - 1)), fim: somarDias(hoje, 1), rotulo: j.rotulo, tipo: j.tipo }

  // YTD — do dia 1º de janeiro até hoje. É o ano CORRENTE, não 12 meses.
  if (tipo === 'ytd') {
    const ano = hoje.slice(0, 4)
    return { inicio: `${ano}-01-01`, fim: somarDias(hoje, 1), rotulo: `Ano de ${ano}`, tipo: 'ytd' }
  }

  // TUDO — início bem antes de qualquer registro da Toledo. Não usa string vazia
  // porque as comparações do domínio são lexicográficas: '' passaria a valer
  // "tudo é depois", mas o rótulo e o tipo se perderiam nas telas.
  if (tipo === 'tudo') {
    return { inicio: '1900-01-01', fim: somarDias(hoje, 1), rotulo: 'Todo o período', tipo: 'tudo' }
  }

  // Default: últimos 30 dias (inclui hoje).
  return { inicio: somarDias(hoje, -29), fim: somarDias(hoje, 1), rotulo: 'Últimos 30 dias', tipo: '30d' }
}

/** Uma data 'yyyy-mm-dd...' cai no intervalo [inicio, fim)? */
export function dentroDoIntervalo(iso: string | null | undefined, r: Intervalo): boolean {
  if (!iso) return false
  const d = iso.slice(0, 10)
  return d >= r.inicio && d < r.fim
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
