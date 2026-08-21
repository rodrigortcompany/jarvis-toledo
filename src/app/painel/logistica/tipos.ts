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

// ── Romaneio (a carga de um caminhão) ────────────────────────────────────────
export interface RomaneioPayload {
  veiculo_id: string | null
  motorista_id: string | null
  data_prevista: string | null
  observacoes: string | null
  pedido_ids: string[]
}

export interface VeiculoOpcao {
  id: string
  identificacao: string
  capacidade_peso_kg: number | string | null
}

/** Pedido pronto para carga (OP finalizada), disponível pra montar romaneio. */
export interface PedidoProntoOpcao {
  id: string
  numero: number
  cliente: string
  cidade: string | null
  peso_kg: number
  area_m2: number
  /** Data prometida ao cliente — quem monta a carga precisa ver o que vence primeiro. */
  previsao_entrega: string | null
  /**
   * 🔴 EM QUANTOS LOTES ESTE PEDIDO SAIU DA PRODUÇÃO.
   *
   * Pedido com dois modelos de telha vira DUAS ordens de produção, e no pátio
   * são dois lotes separados. Quem carrega achava o primeiro, conferia o número
   * do pedido e fechava o caminhão — metade da obra ficava para trás (Rodrigo,
   * 19/08/2026: "acontece muito isso hoje, a gente tem que evitar").
   *
   * O romaneio carrega o pedido INTEIRO; o que faltava era dizer quantos lotes
   * procurar. Ver `domain/parte-do-pedido`.
   */
  partes: number
  /** Caminhão escolhido lá no PCP, ao programar a produção. */
  veiculoId: string | null
  veiculoNome: string | null
  veiculoCapacidadeKg: number | null
}
