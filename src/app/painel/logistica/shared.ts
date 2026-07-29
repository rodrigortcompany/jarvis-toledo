// Logística (Fase 3) — guard. Logística + PCP (gestão da frota/expedição). Admin passa.
import { redirect } from 'next/navigation'
import { exigirPapel, exigirTelaDaRota } from '@/lib/data'
import type { Perfil } from '@/lib/supabase/server'

export async function guardLogistica(): Promise<{ email: string; perfil: Perfil }> {
  try {
    return await exigirTelaDaRota('logistica', 'pcp')
  } catch {
    redirect('/sem-acesso')
  }
}
