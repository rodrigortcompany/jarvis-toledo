// Regras puras de FORNECEDOR (validação/normalização de CNPJ + categorias de
// compra da fábrica). SEM Next/Supabase.

export function soDigitos(s: string): string {
  return String(s ?? '').replace(/\D/g, '')
}

/** Valida CNPJ pelos 2 dígitos verificadores (módulo 11). Aceita com/sem máscara. */
export function validarCNPJ(cnpj: string): boolean {
  const n = soDigitos(cnpj)
  if (n.length !== 14) return false
  if (/^(\d)\1{13}$/.test(n)) return false // todos iguais
  const dv = (base: string, pesos: number[]): number => {
    const soma = base.split('').reduce((a, d, i) => a + Number(d) * pesos[i], 0)
    const r = soma % 11
    return r < 2 ? 0 : 11 - r
  }
  const p1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
  const p2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
  const d1 = dv(n.slice(0, 12), p1)
  const d2 = dv(n.slice(0, 12) + d1, p2)
  return n.endsWith(`${d1}${d2}`)
}

/** Formata 14 dígitos como 00.000.000/0000-00 (retorna cru se não tiver 14). */
export function formatarCNPJ(cnpj: string): string {
  const n = soDigitos(cnpj)
  if (n.length !== 14) return cnpj
  return `${n.slice(0, 2)}.${n.slice(2, 5)}.${n.slice(5, 8)}/${n.slice(8, 12)}-${n.slice(12)}`
}

/** Categorias de compra de uma fábrica de telhas (para classificar o fornecedor). */
export const CATEGORIAS_COMPRA = [
  'ACO_BOBINA',
  'ISOLANTE_EPS',
  'FILME',
  'ENERGIA',
  'TRANSPORTE',
  'MANUTENCAO',
  'SERVICOS',
  'OUTROS',
] as const
export type CategoriaCompra = (typeof CATEGORIAS_COMPRA)[number]

export const ROTULO_CATEGORIA: Record<CategoriaCompra, string> = {
  ACO_BOBINA: 'Aço / Bobina',
  ISOLANTE_EPS: 'Isolante / EPS',
  FILME: 'Filme plástico',
  ENERGIA: 'Energia',
  TRANSPORTE: 'Transporte / Frete',
  MANUTENCAO: 'Manutenção',
  SERVICOS: 'Serviços (contador, etc.)',
  OUTROS: 'Outros',
}

export function rotuloCategoria(c: string | null): string {
  return (c && ROTULO_CATEGORIA[c as CategoriaCompra]) || 'Sem categoria'
}
