// O LOGIN DO SISTEMA PELO LADO DO SERVIDOR — a Admin API do Supabase Auth.
//
// Saiu de `equipe/actions.ts` em 14/09/2026 para servir também a edição de
// cadastro (admin editando alguém e cada pessoa editando a si mesma).
//
// `server-only`: este arquivo lê a SERVICE ROLE KEY. Se algum componente client
// importar isto, o build QUEBRA aqui em vez de a chave escorregar pro navegador.
import 'server-only'
import { createClient } from '@supabase/supabase-js'

/** Client Admin do Auth (service role). NUNCA exposto ao browser. */
export function authAdmin() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

/**
 * A senha confere? Usa um cliente ANÔNIMO descartável, sem cookie: a sessão de
 * quem está na tela não é tocada.
 *
 * ⚠️ Não chamar `signOut` neste cliente — o padrão do supabase-js é `global`, e
 * derrubaria TODAS as sessões da pessoa, inclusive a da tela que pediu a conferência.
 */
export async function senhaConfere(email: string, senha: string): Promise<boolean> {
  if (!email || !senha) return false
  const anonimo = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error } = await anonimo.auth.signInWithPassword({ email, password: senha })
  return !error && Boolean(data.user)
}

/** E-mail de login da pessoa (o perfil não guarda). `null` se o Auth não responder. */
export async function emailDoLogin(userId: string): Promise<string | null> {
  const { data, error } = await authAdmin().auth.admin.getUserById(userId)
  if (error) return null
  return data.user?.email ?? null
}
