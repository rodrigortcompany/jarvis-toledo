// Apoio PURO do módulo Estoque MP — sem imports de Next/Supabase (CONVENTIONS).
// Regras de tela do print 088 (status BAIXO/OK, custo médio × referência) e
// normalização do consumo_calculado gravado pelo Kanban do PCP (PLANO 3.6).

export type TipoMovimentacao = 'ENTRADA' | 'CONSUMO' | 'AJUSTE'

/** Sinal aplicado ao saldo: ENTRADA/AJUSTE somam (AJUSTE aceita negativo), CONSUMO subtrai. */
export function deltaEstoque(tipo: TipoMovimentacao, qtd: number): number {
  return tipo === 'CONSUMO' ? -qtd : qtd
}

export type StatusEstoque = 'BAIXO' | 'OK' | 'SEM_MINIMO'

/**
 * BAIXO/OK — paridade print 088. Na Fase 1 (sem bobina física) o mínimo em kg
 * manda; material sem min_kg cai no min_bobinas (spec-catalogo §7.1).
 */
export function statusEstoque(m: {
  estoque_atual: number
  min_kg: number | null
  min_bobinas: number | null
}): StatusEstoque {
  const minimo = m.min_kg ?? m.min_bobinas
  if (minimo == null) return 'SEM_MINIMO'
  return Number(m.estoque_atual) < Number(minimo) ? 'BAIXO' : 'OK'
}

/** Custo em vigor: médio; material sem entradas (zerado) usa o de referência (print 088, "Preta"). */
export function custoEfetivo(m: {
  custo_medio: number | null
  custo_referencia: number | null
}): { valor: number | null; origem: 'MEDIO' | 'REFERENCIA' } {
  if (m.custo_medio != null) return { valor: Number(m.custo_medio), origem: 'MEDIO' }
  return { valor: m.custo_referencia != null ? Number(m.custo_referencia) : null, origem: 'REFERENCIA' }
}

/** Custo médio ponderado após uma ENTRADA com custo unitário informado. */
export function custoMedioPonderado(
  estoqueAntes: number,
  custoAntes: number | null,
  qtdEntrada: number,
  custoUnitario: number,
): number {
  const base = Math.max(Number(estoqueAntes), 0)
  if (custoAntes == null || base <= 0) return custoUnitario
  return (base * Number(custoAntes) + qtdEntrada * custoUnitario) / (base + qtdEntrada)
}

/** Parse de número vindo de form (aceita vírgula OU ponto decimal). Vazio/inválido → null. */
export function numeroForm(v: FormDataEntryValue | null): number | null {
  const s = String(v ?? '').trim()
  if (!s) return null
  const n = Number(s.replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

// ── Consumo teórico (PLANO 3.6) ─────────────────────────────────────────────

export interface ConsumoMaterial {
  material_id: string
  qtd: number
}

/**
 * Normaliza o `consumo_calculado` (JSONB) gravado na OP pelo Kanban ao finalizar.
 * Formato tolerante: array direto ou objeto com `itens`/`materiais`/`consumo`;
 * quantidade em `qtd` | `qtd_total` | `qtd_por_metro` (nome que o domain
 * `consumoTeorico()` devolve já multiplicado pela área) | `quantidade`.
 * Consolida por material e descarta qtd ≤ 0.
 */
export function normalizarConsumoCalculado(raw: unknown): ConsumoMaterial[] {
  let lista: unknown = raw
  if (lista && typeof lista === 'object' && !Array.isArray(lista)) {
    const o = lista as Record<string, unknown>
    lista = o.itens ?? o.materiais ?? o.consumo ?? null
  }
  if (!Array.isArray(lista)) return []
  const mapa = new Map<string, number>()
  for (const e of lista) {
    if (!e || typeof e !== 'object') continue
    const o = e as Record<string, unknown>
    const id =
      typeof o.material_id === 'string' ? o.material_id : typeof o.materialId === 'string' ? o.materialId : null
    const qtd = Number(o.qtd ?? o.qtd_total ?? o.qtd_por_metro ?? o.quantidade ?? NaN)
    if (!id || !Number.isFinite(qtd) || qtd <= 0) continue
    mapa.set(id, (mapa.get(id) ?? 0) + qtd)
  }
  return [...mapa.entries()].map(([material_id, qtd]) => ({ material_id, qtd }))
}

// ── Período em America/Sao_Paulo (UTC-3 fixo desde 2019) ────────────────────
// Fronteiras com offset explícito — nada de setDate()/aritmética de mês
// (CONVENTIONS regra 8). Duplicado de propósito em relatorios/apoio.ts para
// manter os módulos independentes no desenvolvimento paralelo.

function ymdSP(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d)
}

/** Hoje (ou hoje ± desloc dias) no fuso da fábrica, formato YYYY-MM-DD. */
export function diaSP(deslocDias = 0): string {
  return ymdSP(new Date(Date.now() + deslocDias * 86_400_000))
}

/** Primeiro dia do mês corrente em SP (YYYY-MM-01). */
export function inicioMesSP(): string {
  return `${diaSP().slice(0, 7)}-01`
}

/** 00:00:00 do dia (SP) como ISO com offset — para gte() no banco. */
export function inicioDiaSPISO(dataISO: string): string {
  return `${dataISO}T00:00:00.000-03:00`
}

/** 23:59:59.999 do dia (SP) como ISO com offset — para lte() no banco (fim inclusivo). */
export function fimDiaSPISO(dataISO: string): string {
  return `${dataISO}T23:59:59.999-03:00`
}

/** Sanitiza YYYY-MM-DD vindo da URL; inválido/ausente → fallback. */
export function dataURLValida(v: string | undefined, fallback: string): string {
  return v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : fallback
}
