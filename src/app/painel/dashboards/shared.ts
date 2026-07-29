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

/**
 * Tela do dashboard de cada área. A home reusa isto pra decidir quais BLOCOS
 * mostrar, então o bloco acompanha a permissão de tela em vez do papel cru.
 */
export const AREA_TELA: Record<string, string> = {
  comercial: '/painel/dashboards/comercial',
  producao: '/painel/dashboards/producao',
  financeiro: '/painel/dashboards/financeiro',
  estoque: '/painel/dashboards/estoque',
}

/**
 * Chaves das áreas que ESTA PESSOA enxerga na tela inicial.
 *
 * ⚠️ Olha as TELAS, não o papel. Achado testando de verdade em produção: uma
 * vendedora com cargo de Logística ficou com o menu Comercial escondido e
 * mesmo assim a home dela estampava "VALOR NO FUNIL R$ 11.453". Esconder o
 * menu não é esconder o dado — cada bloco precisa da própria checagem.
 */
export function areasVisiveis(perfil: { papel: Papel; telas: string[] }): string[] {
  if (perfil.papel === 'admin') return Object.keys(AREA_TELA)
  return Object.entries(AREA_TELA)
    .filter(([, tela]) => perfil.telas.includes(tela))
    .map(([k]) => k)
}
