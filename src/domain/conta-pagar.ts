// Regras puras de CONTAS A PAGAR (títulos + baixas). Espelho invertido de
// pagamento.ts: um título a pagar recebe baixas até quitar; o status EXIBIDO é
// derivado do total pago vs valor E do vencimento (VENCIDO quando ainda deve e a
// data já passou). SEM Next/Supabase — testável isoladamente.

export type StatusTituloArmazenado = 'ABERTO' | 'PARCIAL' | 'PAGO' | 'CANCELADO'
export type StatusTitulo = StatusTituloArmazenado | 'VENCIDO'

/** Datas em 'YYYY-MM-DD'. Ancoragem UTC explícita (nada de setDate) — CONVENTIONS 8. */
function toUTC(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number)
  return Date.UTC(y, (m ?? 1) - 1, d ?? 1)
}
/** Dias inteiros de `from` até `to` (to − from). */
function diffDias(from: string, to: string): number {
  return Math.round((toUTC(to) - toUTC(from)) / 86_400_000)
}

/** Soma das baixas (2 casas). */
export function somaBaixas(baixas: { valor: number }[]): number {
  return Math.round(baixas.reduce((a, b) => a + (Number.isFinite(b.valor) ? b.valor : 0), 0) * 100) / 100
}

/** Saldo a pagar (nunca negativo, 2 casas). */
export function saldoAPagar(pago: number, valor: number): number {
  return Math.max(0, Math.round((valor - pago) * 100) / 100)
}

/** Status pelo total pago vs valor (ignora vencimento): PAGO quita, PARCIAL >0. */
export function statusPorPago(pago: number, valor: number): 'ABERTO' | 'PARCIAL' | 'PAGO' {
  if (valor > 0 && pago + 0.005 >= valor) return 'PAGO'
  if (pago > 0) return 'PARCIAL'
  return 'ABERTO'
}

/**
 * Status EXIBIDO: respeita PAGO/CANCELADO; se ainda deve e o vencimento já
 * passou (vencimento < hoje), vira VENCIDO; senão mantém ABERTO/PARCIAL.
 */
export function statusTitulo(
  armazenado: StatusTituloArmazenado,
  vencimento: string | null,
  hoje: string,
): StatusTitulo {
  if (armazenado === 'PAGO' || armazenado === 'CANCELADO') return armazenado
  if (vencimento && vencimento < hoje) return 'VENCIDO'
  return armazenado
}

/** Título "em aberto" = ainda deve dinheiro (ABERTO ou PARCIAL). */
export function estaEmAberto(armazenado: StatusTituloArmazenado): boolean {
  return armazenado === 'ABERTO' || armazenado === 'PARCIAL'
}

/** Dias até o vencimento (negativo = atrasado). null se sem vencimento. */
export function diasAteVencimento(vencimento: string | null, hoje: string): number | null {
  return vencimento ? diffDias(hoje, vencimento) : null
}

// ── Agenda de pagamentos (faixas de vencimento) ─────────────────────────────
export type FaixaVencimento = 'VENCIDO' | 'HOJE' | 'ATE_7D' | 'ATE_30D' | 'FUTURO'
export const FAIXAS_ORDEM: FaixaVencimento[] = ['VENCIDO', 'HOJE', 'ATE_7D', 'ATE_30D', 'FUTURO']
export const ROTULO_FAIXA: Record<FaixaVencimento, string> = {
  VENCIDO: 'Vencido',
  HOJE: 'Vence hoje',
  ATE_7D: 'Próximos 7 dias',
  ATE_30D: 'Próximos 30 dias',
  FUTURO: 'Depois de 30 dias',
}

export function faixaVencimento(vencimento: string | null, hoje: string): FaixaVencimento {
  const d = diasAteVencimento(vencimento, hoje)
  if (d == null) return 'FUTURO'
  if (d < 0) return 'VENCIDO'
  if (d === 0) return 'HOJE'
  if (d <= 7) return 'ATE_7D'
  if (d <= 30) return 'ATE_30D'
  return 'FUTURO'
}

export interface TituloResumo {
  vencimento: string | null
  saldo: number
  armazenado: StatusTituloArmazenado
}

/** Total ainda a pagar (só títulos em aberto, 2 casas). */
export function totalEmAberto(titulos: TituloResumo[]): number {
  return Math.round(titulos.filter((t) => estaEmAberto(t.armazenado)).reduce((a, t) => a + t.saldo, 0) * 100) / 100
}

/** Resumo da agenda por faixa de vencimento (só títulos em aberto). */
export function resumoAgenda(titulos: TituloResumo[], hoje: string): Record<FaixaVencimento, { n: number; valor: number }> {
  const base: Record<FaixaVencimento, { n: number; valor: number }> = {
    VENCIDO: { n: 0, valor: 0 },
    HOJE: { n: 0, valor: 0 },
    ATE_7D: { n: 0, valor: 0 },
    ATE_30D: { n: 0, valor: 0 },
    FUTURO: { n: 0, valor: 0 },
  }
  for (const t of titulos) {
    if (!estaEmAberto(t.armazenado)) continue
    const f = faixaVencimento(t.vencimento, hoje)
    base[f].n += 1
    base[f].valor = Math.round((base[f].valor + t.saldo) * 100) / 100
  }
  return base
}
