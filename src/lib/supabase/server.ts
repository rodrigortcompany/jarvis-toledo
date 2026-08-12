// Segura a SERVICE_ROLE_KEY: 'server-only' falha o build se um Client Component
// fizer import de VALOR daqui (imports de tipo — Perfil/Papel — seguem ok).
import 'server-only'
import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import { createClient } from '@supabase/supabase-js'
import { TODAS_AS_TELAS, telasPadraoDoPapel } from '@/app/painel/nav'
import {
  normalizarTelas,
  origemDaPermissao,
  telasPermitidas,
  type FontesDePermissao,
  type OrigemPermissao,
} from '@/domain/permissoes'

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
  /** Cargo (template de telas). null = sem cargo. */
  cargo_id: string | null
  cargo_nome: string | null
  /**
   * Telas que esta pessoa enxerga, JÁ RESOLVIDAS (usuário > cargo > papel).
   * Quem decide é `podeVerTela` no domínio; aqui só chega o resultado, pra
   * ninguém ter que repetir a regra de precedência em 30 lugares.
   */
  telas: string[]
  /** De onde a permissão veio — a tela de Equipe explica isso pro admin. */
  origem_permissao: OrigemPermissao
  /** Pode aprovar desconto acima da alçada (Kaique, Jefferson). Admin sempre. */
  aprova_desconto: boolean
  /** Pode liberar pedido para a produção. Separada de `aprova_desconto`: margem × caixa. */
  libera_producao: boolean
}

/**
 * Usuário logado + perfil Toledo. Retorna null se não logado, sem perfil, ou
 * com perfil inativo (desativar alguém na Equipe corta o acesso na requisição
 * seguinte).
 *
 * Resolve as telas AQUI, num lugar só: uma query a mais (o cargo) em troca de
 * a regra de acesso existir uma vez. Sessão é chamada em toda página, então o
 * join é embutido em vez de virar uma segunda ida ao banco.
 */
export async function usuarioAtual(): Promise<{ email: string; perfil: Perfil } | null> {
  const session = await supabaseSession()
  const {
    data: { user },
  } = await session.auth.getUser()
  if (!user) return null

  const svc = supabaseService()
  const { data } = await svc
    .from('toledo_profiles')
    .select('user_id, nome, papel, ativo, telas, cargo_id, aprova_desconto, libera_producao, cargo:cargo_id(nome, telas, ativo)')
    .eq('user_id', user.id)
    .maybeSingle()

  if (!data || !data.ativo) return null
  const row = data as unknown as {
    user_id: string
    nome: string
    papel: Papel
    ativo: boolean
    telas: unknown
    cargo_id: string | null
    aprova_desconto: boolean | null
    libera_producao: boolean | null
    cargo: { nome: string; telas: unknown; ativo: boolean } | null
  }

  // Cargo DESATIVADO não vale: some da resolução e a pessoa cai pro padrão do
  // papel. Sem isso, desativar um cargo não teria efeito nenhum sobre quem já
  // estava nele — que é justamente o que o admin espera ao desativá-lo.
  const cargoAtivo = row.cargo?.ativo ? row.cargo : null

  const fontes: FontesDePermissao = {
    papel: row.papel,
    telasUsuario: normalizarTelas(row.telas, TODAS_AS_TELAS),
    telasCargo: cargoAtivo ? normalizarTelas(cargoAtivo.telas, TODAS_AS_TELAS) : null,
    padraoDoPapel: telasPadraoDoPapel(row.papel),
  }

  const perfil: Perfil = {
    user_id: row.user_id,
    nome: row.nome,
    papel: row.papel,
    ativo: row.ativo,
    cargo_id: cargoAtivo ? row.cargo_id : null,
    cargo_nome: cargoAtivo?.nome ?? null,
    telas: telasPermitidas(fontes, TODAS_AS_TELAS),
    origem_permissao: origemDaPermissao(fontes),
    aprova_desconto: Boolean(row.aprova_desconto),
    libera_producao: Boolean(row.libera_producao),
  }
  return { email: user.email ?? '', perfil }
}
