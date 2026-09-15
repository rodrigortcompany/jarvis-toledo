/**
 * MEDIDAS EM MILÍMETROS — como a fábrica lê e como a vendedora digita.
 *
 * Rodrigo, 15/09/2026, com o print de "10 × 5,00 m": "nessa parte colocar por
 * exemplo: Qtd: 10 x Tam: 5,000 mm — TODAS AS MEDIDAS DA PRODUÇÃO DEVEM VIR EM
 * MM — deixar todas as medidas para milímetros do orçamento e pedido também,
 * folha de produção, tudo em mm."
 *
 * Decisões dele no mesmo dia:
 *  - escrita "5.000 mm" (ponto no milhar: "5,000" em português é cinco milímetros);
 *  - a vendedora DIGITA em mm também;
 *  - metragem total e preço continuam em METRO — telha é vendida por metro linear.
 *
 * ⚠️ O BANCO NÃO MUDA DE UNIDADE. Continua `comprimento_m`, `pingadeira_tamanho_cm`,
 * `remonte_tamanho_cm`: preço, área, peso, carga e consumo fazem conta em metro
 * há meses, e trocar a unidade gravada mexeria em todos. O milímetro mora na
 * borda — o que se lê e o que se digita — e é convertido aqui, num lugar só.
 *
 * SEM I/O.
 */

const MILHAR = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0, useGrouping: true })

const finito = (v: unknown): number | null => {
  const n = Number(v)
  return v == null || v === '' || !Number.isFinite(n) ? null : n
}

/** Metros gravados → milímetros inteiros (5.4 → 5400). */
export function mmDeMetros(m: unknown): number | null {
  const n = finito(m)
  return n == null ? null : Math.round(n * 1000)
}

/** Centímetros gravados → milímetros inteiros (15 → 150). */
export function mmDeCm(cm: unknown): number | null {
  const n = finito(cm)
  return n == null ? null : Math.round(n * 10)
}

export const metrosDeMm = (mm: number): number => mm / 1000
export const cmDeMm = (mm: number): number => mm / 10

/** "5.000" — o número, sem a unidade. */
export function fmtMm(mm: number | null | undefined): string {
  return mm == null || !Number.isFinite(mm) ? '' : MILHAR.format(Math.round(mm))
}

/** "5.000 mm" direto de um comprimento em metros. Vazio quando não há medida. */
export function mmDoComprimento(m: unknown): string {
  const mm = mmDeMetros(m)
  return mm == null ? '' : `${fmtMm(mm)} mm`
}

/** "150 mm" direto de centímetros (pingadeira, remonte, largura especial). */
export function mmDosCm(cm: unknown): string {
  const mm = mmDeCm(cm)
  return mm == null ? '' : `${fmtMm(mm)} mm`
}

/** "Qtd: 10 x Tam: 5.000 mm" — a frase do pedido. */
export function qtdTam(quantidade: unknown, comprimentoM: unknown): string {
  return `Qtd: ${Number(quantidade)} x Tam: ${mmDoComprimento(comprimentoM)}`
}

// ── Digitação ───────────────────────────────────────────────────────────────

/** Só os dígitos do que foi digitado ("5.000" e "5000" são o mesmo). `null` vazio. */
export function lerMm(texto: unknown): number | null {
  const d = String(texto ?? '').replace(/\D/g, '')
  return d ? Number(d) : null
}

/** Enquanto se digita: "5000" vira "5.000". Vírgula e letra não entram. */
export function mascararMm(texto: unknown): string {
  const d = String(texto ?? '').replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 6)
  return d ? MILHAR.format(Number(d)) : ''
}

/**
 * Abaixo disso, o número digitado é METRO, não milímetro: ninguém faz telha de
 * 9 cm, mas "5" (de 5 metros) é o erro de quem passou meses digitando em metro.
 */
export const COMPRIMENTO_MIN_MM = 100
/** Pingadeira e remonte de menos de 1 cm são centímetro digitado no campo de mm. */
export const DETALHE_MIN_MM = 10

/** A frase que trava a medida digitada em metro. `null` quando está certo. */
export function avisoComprimentoMm(mm: number | null): string | null {
  if (mm == null) return null
  if (mm <= 0) return 'Comprimento inválido.'
  if (mm < COMPRIMENTO_MIN_MM) return `Digite em milímetros: 5 metros é ${fmtMm(5000)}.`
  return null
}

export function avisoDetalheMm(mm: number | null, oque: 'pingadeira' | 'remonte'): string | null {
  if (mm == null) return null
  if (mm <= 0) return `Tamanho ${oque === 'pingadeira' ? 'da pingadeira' : 'do remonte'} inválido.`
  if (mm < DETALHE_MIN_MM) return `Digite em milímetros: 10 cm é ${fmtMm(100)}.`
  return null
}

/** Para o campo de edição: comprimento gravado (m) → texto do campo ("5.400"). */
export function campoMmDeMetros(m: unknown): string {
  const mm = mmDeMetros(m)
  return mm == null ? '' : fmtMm(mm)
}

/** Para o campo de edição: tamanho gravado (cm) → texto do campo ("150"). */
export function campoMmDeCm(cm: unknown): string {
  const mm = mmDeCm(cm)
  return mm == null ? '' : fmtMm(mm)
}
