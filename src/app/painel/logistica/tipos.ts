// Payloads/linhas client-safe da Logística (Fase 3). Sem Next/Supabase.

export type ResultadoLog = { ok: true; id?: string } | { ok: false; erro: string }

export const TIPOS_VEICULO = ['Toco', 'Truck', 'Carreta', 'Bitrem', 'Outro'] as const

export interface CapacidadeInput {
  produto_id: string
  quantidade_max: number | string
}

export interface VeiculoPayload {
  id?: string
  identificacao: string
  placa: string | null
  tipo: string | null
  capacidade_peso_kg: number | string | null
  comprimento_util_m: number | string | null
  motorista_id: string | null
  ativo: boolean
  observacoes: string | null
  capacidades: CapacidadeInput[]
}

export interface VeiculoRow {
  id: string
  identificacao: string
  placa: string | null
  tipo: string | null
  capacidade_peso_kg: number | string | null
  comprimento_util_m: number | string | null
  motorista_id: string | null
  ativo: boolean
  observacoes: string | null
}

export interface CapacidadeRow {
  id: string
  veiculo_id: string
  produto_id: string
  quantidade_max: number
}

/** Item de catálogo para os selects do editor. */
export interface ProdutoOpcao {
  id: string
  nome: string
}
export interface MotoristaOpcao {
  user_id: string
  nome: string
}
