// Comercial (config do time de vendas) — helpers de servidor. NÃO é 'use server';
// importado por pages e actions. Regra pura vive em src/domain/cadencia.ts.

import { redirect } from 'next/navigation'
import { exigirPapel, exigirTelaDaRota } from '@/lib/data'
import type { Perfil } from '@/lib/supabase/server'

/**
 * Config comercial (vendedoras, metas, alçada, cadências) = GESTÃO apenas:
 * admin + pcp. Vendedora NÃO configura (só opera o funil). Redireciona se não for.
 */
export async function guardComercial(): Promise<{ email: string; perfil: Perfil }> {
  try {
    return await exigirTelaDaRota('pcp') // admin sempre passa
  } catch {
    redirect('/sem-acesso')
  }
}
