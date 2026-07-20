// CRM (Fase 2) — helpers de servidor compartilhados. Guards, escopo por
// vendedora, badges e tipos de linha. NÃO é 'use server'; importado pelas pages
// e actions do módulo. Regra pura vive em src/domain/crm.ts.

import { redirect } from 'next/navigation'
import { exigirPapel } from '@/lib/data'
import type { Perfil } from '@/lib/supabase/server'
import type { BadgeVariante } from '@/components/ui'
import { corEtapa, type EtapaFunil } from '@/domain/crm'

// Estilos de UI vivem em ./estilos (client-safe) e são re-exportados aqui para os
// Server Components. O Client Component do board importa direto de ./estilos.
export { TEMP_ESTILO } from './estilos'

/** Leitura do CRM: vendedor, pcp (gestão) e financeiro. Admin sempre passa. */
export async function guardCRM(): Promise<{ email: string; perfil: Perfil }> {
  try {
    return await exigirPapel('vendedor', 'pcp', 'financeiro')
  } catch {
    redirect('/sem-acesso')
  }
}

/** Gestão de equipe (criar/editar vendedoras) — admin apenas. */
export async function guardEquipe(): Promise<{ email: string; perfil: Perfil }> {
  try {
    return await exigirPapel() // só admin
  } catch {
    redirect('/sem-acesso')
  }
}

/**
 * Escopo de visão do funil: uma VENDEDORA vê só a própria carteira; admin/pcp/
 * financeiro (gestão) veem todas e podem filtrar por vendedora.
 * Retorna o vendedor_id a fixar no filtro, ou null (vê todos).
 */
export function escopoVendedor(perfil: Perfil): string | null {
  return perfil.papel === 'vendedor' ? perfil.user_id : null
}

export function podeGerirFunil(perfil: Perfil): boolean {
  return perfil.papel === 'admin' || perfil.papel === 'pcp'
}

/** Badge da etapa (usa a cor do domínio → variante do ui). */
export function badgeEtapa(etapa: string): { v: BadgeVariante } {
  return { v: corEtapa(etapa) as BadgeVariante }
}

// ── Tipos de linha (tabelas toledo_negocios / toledo_atividades_crm) ──

export interface NegocioRow {
  id: string
  cliente_id: string | null
  contato_nome: string | null
  contato_telefone: string | null
  vendedor_id: string | null
  etapa: EtapaFunil
  tipo_funil: 'NOVO' | 'RECORRENCIA'
  origem: string | null
  cidade: string | null
  valor_estimado: number | string | null
  motivo_perda: string | null
  motivo_perda_obs: string | null
  pedido_id: string | null
  criado_em: string
  atualizado_em: string
  ganho_em: string | null
  perdido_em: string | null
}

export interface AtividadeRow {
  id: string
  negocio_id: string
  tipo: string
  texto: string | null
  data_tarefa: string | null
  concluida: boolean
  concluida_em: string | null
  usuario_id: string | null
  ts: string
}

export interface VendedoraRow {
  user_id: string
  nome: string
  papel: string
  ativo: boolean
}
