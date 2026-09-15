// Módulo CADASTROS — helpers compartilhados (guard, parsing, tipos de linha).
// Sem regra de negócio pesada aqui: cálculo/explosão vive em src/domain/*.

import { redirect } from 'next/navigation'
import { exigirPapel, exigirTelaDaRota } from '@/lib/data'
import type { Perfil } from '@/lib/supabase/server'
import type { BadgeVariante } from '@/components/ui'

/** Guard padrão do módulo: PCP (admin sempre passa). Sem papel → /sem-acesso. */
export async function guardCadastros(): Promise<{ email: string; perfil: Perfil }> {
  try {
    return await exigirTelaDaRota('pcp')
  } catch {
    redirect('/sem-acesso')
  }
}

// ── Constantes de domínio (espelham os CHECKs do 001_nucleo.sql) ──

export const TIPOS_PRODUTO = [
  { valor: 'TRAPEZIO_25', rotulo: 'Trapézio 25' },
  { valor: 'TRAPEZIO_40', rotulo: 'Trapézio 40' },
  { valor: 'TRAPEZIO_100', rotulo: 'Trapézio 100' },
  { valor: 'SANDUICHE', rotulo: 'Sanduíche' },
  { valor: 'FORRO', rotulo: 'Forro' },
  { valor: 'CUMIEIRA', rotulo: 'Cumieira' },
  { valor: 'PARAFUSO', rotulo: 'Parafuso' },
  { valor: 'OUTRO', rotulo: 'Outro' },
] as const

export function rotuloTipoProduto(tipo: string): string {
  return TIPOS_PRODUTO.find((t) => t.valor === tipo)?.rotulo ?? tipo
}

export const CATEGORIAS_MATERIAL = [
  { valor: 'BOBINA', rotulo: 'Bobina (aço)' },
  { valor: 'ISOLANTE', rotulo: 'Isolante (EPS/PIR)' },
  { valor: 'COLA', rotulo: 'Cola' },
  { valor: 'FILME', rotulo: 'Filme' },
  { valor: 'OUTRO', rotulo: 'Outro' },
] as const

export const UNIDADES_MATERIAL = [
  { valor: 'kg', rotulo: 'kg' },
  { valor: 'un', rotulo: 'un (chapa/m²)' },
  { valor: 'm2', rotulo: 'm²' },
  { valor: 'm', rotulo: 'm' },
] as const

export function rotuloUnidade(u: string): string {
  return u === 'm2' ? 'm²' : u
}

export const FACES = [
  { valor: 'FACE_SUPERIOR', rotulo: 'Face superior' },
  { valor: 'FACE_INFERIOR', rotulo: 'Face inferior' },
] as const

export type FaceValor = 'FACE_SUPERIOR' | 'FACE_INFERIOR'

// ── Parsing de formulário (aceita vírgula decimal pt-BR) ──

export function num(v: FormDataEntryValue | null): number | null {
  const s = String(v ?? '').trim()
  if (!s) return null
  let norm: string
  if (s.includes(',')) {
    // Vírgula = decimal pt-BR; pontos são separador de milhar ("1.500,00").
    norm = s.replace(/\./g, '').replace(',', '.')
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) {
    // Só pontos agrupando milhares ("1.500", "1.234.567") = inteiro — NUNCA 1,5.
    norm = s.replace(/\./g, '')
  } else {
    norm = s
  }
  const n = Number(norm)
  return Number.isFinite(n) ? n : null
}

export function texto(v: FormDataEntryValue | null): string | null {
  const s = String(v ?? '').trim()
  return s || null
}

/** Lista separada por vírgula / ponto-e-vírgula / quebra de linha. */
export function parseLista(v: FormDataEntryValue | null): string[] {
  return String(v ?? '')
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
}

/** Cor como chave de match: MAIÚSCULA sem acento (spec-catalogo §5). */
export function normalizarCor(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .trim()
}

export interface IsolanteAtributo {
  tipo: string
  espessuras_mm: number[]
}

/** Uma linha por isolante: "EPS TRAPEZIO: 30, 50". */
export function parseIsolantes(v: FormDataEntryValue | null): { isolantes: IsolanteAtributo[]; erro?: string } {
  const textoBruto = String(v ?? '').trim()
  if (!textoBruto) return { isolantes: [] }
  const isolantes: IsolanteAtributo[] = []
  for (const linha of textoBruto.split('\n')) {
    const l = linha.trim()
    if (!l) continue
    const idx = l.indexOf(':')
    if (idx <= 0) return { isolantes: [], erro: `Linha de isolante inválida: "${l}" — use o formato "EPS TRAPEZIO: 30, 50"` }
    const tipo = l.slice(0, idx).trim().toUpperCase()
    const espessuras = l
      .slice(idx + 1)
      .split(',')
      .map((e) => num(e.trim()))
      .filter((n): n is number => n != null && n > 0)
    if (espessuras.length === 0) return { isolantes: [], erro: `Linha de isolante sem espessura válida: "${l}"` }
    isolantes.push({ tipo, espessuras_mm: espessuras })
  }
  return { isolantes }
}

// ── Tipos de linha (tabelas toledo_*) ──

export interface AtributosProduto {
  cores?: string[]
  isolantes?: IsolanteAtributo[]
  semi?: boolean
}

export interface ProdutoRow {
  id: string
  nome: string
  tipo: string
  largura_util_m: number
  comprimento_max_m: number
  peso_extra_fixo_kg_m2: number | null
  atributos: AtributosProduto
  ativo: boolean
  /**
   * Tipo na matriz de preço do Kaique (TELHA SIMPLES | TELHA TERMO | …).
   * É o TIPO de verdade da telha; `tipo` acima guarda só o perfil interno que
   * máquinas e receitas indexam.
   */
  matriz_tipo: string | null
  matriz_maquina: string | null
  /** 'M' telha por metro · 'UN' peça por unidade (migration 078). */
  unidade_venda: string
  /** Preço final por peça (parafuso). */
  preco_unitario: number | null
  /** Material do estoque que sai na expedição (peça de revenda). */
  material_revenda_id: string | null
}

export interface MaterialRow {
  id: string
  nome: string
  categoria: string
  unidade: string
  peso_kg_por_unidade: number | null
  custo_medio: number | null
  custo_referencia: number | null
  estoque_atual: number
  min_bobinas: number | null
  min_kg: number | null
  ativo: boolean
}

/** Status BAIXO/OK — paridade print 088 (spec-catalogo §7.1). */
export function estoqueBaixo(m: Pick<MaterialRow, 'estoque_atual' | 'min_kg' | 'min_bobinas'>): boolean {
  if (m.min_kg != null) return Number(m.estoque_atual) < Number(m.min_kg)
  if (m.min_bobinas != null) return Number(m.estoque_atual) < Number(m.min_bobinas)
  return false
}

// ── Status operacional da máquina (ADENDO A1 · migration 002) ──

export const STATUS_MAQUINA: readonly { valor: string; rotulo: string; v: BadgeVariante }[] = [
  { valor: 'OPERANDO', rotulo: 'Operando', v: 'verde' },
  { valor: 'PARADA', rotulo: 'Parada', v: 'amarelo' },
  { valor: 'MANUTENCAO', rotulo: 'Em manutenção', v: 'laranja' },
  { valor: 'QUEBRADA', rotulo: 'Quebrada', v: 'vermelho' },
] as const

export function infoStatusMaquina(status: string): { rotulo: string; v: BadgeVariante } {
  return STATUS_MAQUINA.find((s) => s.valor === status) ?? { rotulo: status, v: 'cinza' }
}

export interface MaquinaRow {
  id: string
  nome: string
  tipos_produto: string[]
  largura_util_m: number | null
  largura_bobina_aceita: number | null
  capacidade_m2_dia: number | null
  status_operacional: string
  status_motivo: string | null
  status_desde: string
  ativo: boolean
}

export interface ClienteRow {
  id: string
  tipo: 'PF' | 'PJ'
  nome: string
  cpf_cnpj: string | null
  inscricao_estadual: string | null
  sem_inscricao_estadual: boolean
  telefones: string[]
  email: string | null
  vendedor_dono_id: string | null
}

export interface EnderecoRow {
  id: string
  cliente_id: string
  rotulo: string | null
  logradouro: string | null
  numero: string | null
  bairro: string | null
  cidade: string | null
  uf: string | null
  cep: string | null
  geocode_status: 'AUTO' | 'MANUAL' | 'PENDENTE'
  janela_descarga: string | null
  condicoes_descarga: string | null
}

export interface ReceitaBaseItemRow {
  id: string
  receita_id: string
  material_id: string
  qtd_por_metro: number
  papel: FaceValor | null
}

export interface ReceitaVarianteRow {
  id: string
  receita_id: string
  nome: string
  tipo_isolante: string | null
  espessura_mm: number | null
}

export interface ReceitaVarianteItemRow {
  id: string
  variante_id: string
  material_id: string
  qtd_por_metro: number
}

export interface PinturaRow {
  id: string
  cor: string
  face: FaceValor
  material_id: string
}
