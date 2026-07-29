// Dashboards — guards e mapa de visibilidade por papel. NÃO é 'use server'.
import { redirect } from 'next/navigation'
import { exigirPapel, exigirTelaDaRota } from '@/lib/data'
import type { Papel, Perfil } from '@/lib/supabase/server'

/** Guard de uma página de dashboard por área (admin sempre passa). */
export async function guardArea(...papeis: Papel[]): Promise<{ email: string; perfil: Perfil }> {
  try {
    return await exigirTelaDaRota(...papeis)
  } catch {
    redirect('/sem-acesso')
  }
}

/** Papéis que enxergam cada dashboard de área (admin vê todas). */
export const AREAS_PAPEIS: Record<string, Papel[]> = {
  comercial: ['vendedor', 'pcp', 'financeiro'],
  producao: ['pcp', 'producao'],
  financeiro: ['pcp', 'financeiro'],
  estoque: ['pcp'],
}

export const AREA_TITULO: Record<string, string> = {
  comercial: 'Comercial',
  producao: 'Produção (PCP)',
  financeiro: 'Financeiro',
  estoque: 'Estoque MP',
}

/** Chaves das áreas que um papel enxerga na tela inicial. */
export function areasVisiveis(papel: Papel): string[] {
  if (papel === 'admin') return ['comercial', 'producao', 'financeiro', 'estoque']
  return Object.entries(AREAS_PAPEIS)
    .filter(([, ps]) => ps.includes(papel))
    .map(([k]) => k)
}
