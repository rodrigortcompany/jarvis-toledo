// Segura a SERVICE_ROLE_KEY: 'server-only' falha o build se um Client Component
// fizer import de VALOR daqui (imports de tipo — Perfil/Papel — seguem ok).
import 'server-only'
import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import { createClient } from '@supabase/supabase-js'

/** Client de sessão (auth do usuário logado) — lê cookies. */
export async function supabaseSession() {
  const cookieStore = await cookies()
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options))
          } catch {
            // Server Component sem resposta mutável — middleware cuida do refresh
          }
        },
      },
    },
  )
}

/**
 * Client de serviço (service role) — ÚNICO caminho de acesso a dados.
 * Todas as tabelas toledo_* têm RLS ligado sem policies: anon/authenticated não leem nada.
 * NUNCA importar em Client Component.
 */
export function supabaseService() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  })
}

export type Papel = 'admin' | 'vendedor' | 'pcp' | 'producao' | 'logistica' | 'motorista' | 'financeiro'

export interface Perfil {
  user_id: string
  nome: string
  papel: Papel
  ativo: boolean
}

/** Usuário logado + perfil Toledo. Retorna null se não logado ou sem perfil ativo. */
export async function usuarioAtual(): Promise<{ email: string; perfil: Perfil } | null> {
  const session = await supabaseSession()
  const {
    data: { user },
  } = await session.auth.getUser()
  if (!user) return null

  const svc = supabaseService()
  const { data: perfil } = await svc
    .from('toledo_profiles')
    .select('user_id, nome, papel, ativo')
    .eq('user_id', user.id)
    .maybeSingle()

  if (!perfil || !perfil.ativo) return null
  return { email: user.email ?? '', perfil: perfil as Perfil }
}
