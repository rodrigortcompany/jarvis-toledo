// Payloads/linhas client-safe do módulo Notificações. Sem Next/Supabase.
import type { EventoNotif, MidiaAnexo } from '@/domain/notificacao'

export type ResultadoNotif = { ok: true; msg?: string } | { ok: false; erro: string }

export interface ConfigRow {
  base_url: string | null
  instancia: string | null
  token: string | null
  numero_remetente: string | null
  ativo: boolean
}

export interface TemplateRow {
  id: string
  evento: EventoNotif
  nome: string
  ativo: boolean
  corpo: string
  midia: MidiaAnexo[]
  offset_dias: number
}

export interface EnvioRow {
  id: string
  evento: string
  telefone: string | null
  corpo: string | null
  status: string
  erro: string | null
  agendado_para: string | null
  enviado_em: string | null
  teste: boolean
  created_at: string
  pedido: { numero: number } | null
  cliente: { nome: string } | null
}
