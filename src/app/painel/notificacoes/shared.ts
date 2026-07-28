// Notificações — guard. Admin-only (mexe em canal/templates que falam com o cliente).
import { redirect } from 'next/navigation'
import { exigirPapel } from '@/lib/data'
import type { Perfil } from '@/lib/supabase/server'

export async function guardNotif(): Promise<{ email: string; perfil: Perfil }> {
  try {
    // ⚠️ exigirPapel('admin') com o argumento: SEM ele a checagem é desligada.
    return await exigirPapel('admin')
  } catch {
    redirect('/sem-acesso')
  }
}
