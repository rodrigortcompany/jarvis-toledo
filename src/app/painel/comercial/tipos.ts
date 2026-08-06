// Payloads client↔server do módulo Comercial. Sem imports de Next/Supabase (client-safe).

import type { CanalTarefa, TipoFunilCadencia } from '@/domain/cadencia'

export type ResultadoComercial = { ok: true; id?: string } | { ok: false; erro: string }

// ── Cadência (editada por um Client Component com passos dinâmicos) ───────────
export interface PassoPayload {
  offset_dias: number
  canal: CanalTarefa
  titulo: string
}
export interface CadenciaPayload {
  /** presente ao editar; ausente ao criar */
  id?: string
  nome: string
  descricao: string | null
  tipo_funil: TipoFunilCadencia
  ativo: boolean
  padrao: boolean
  passos: PassoPayload[]
}

// ── Linhas de leitura (PostgREST) ────────────────────────────────────────────
export interface CadenciaRow {
  id: string
  nome: string
  descricao: string | null
  ativo: boolean
  tipo_funil: TipoFunilCadencia
  padrao: boolean
}
export interface PassoRow {
  id: string
  cadencia_id: string
  ordem: number
  offset_dias: number
  canal: string
  titulo: string
}
export interface VendedorConfigRow {
  user_id: string
  apelido: string | null
  telefone: string | null
  whatsapp: string | null
  email_comercial: string | null
  meta_mensal_valor: number | string | null
  meta_mensal_m2: number | string | null
  alcada_desconto_pct: number | string | null
  /** Ramal na central API4COM (click-to-call). */
  ramal_api4com?: string | null
  cadencia_id: string | null
  ativo: boolean
}
