'use server'

// Equipe (Fase 2 / CRM) — server actions administrativas. O admin cria os logins
// do time (auth user + perfil), alterna ativo e troca papel. Admin-only.
// CONVENTIONS #1: exigirPapel no topo. #2: auditar() em toda mutação.

// `server-only` além do 'use server': este arquivo lê a SERVICE ROLE KEY pra
// falar com a Admin API do Auth. Se alguém tirar o 'use server' num refactor,
// o build QUEBRA aqui em vez de a chave escorregar pro bundle do navegador.
import 'server-only'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@supabase/supabase-js'
import { AcessoNegado, auditar, db, exigirPapel } from '@/lib/data'
import { guardEquipe } from '@/app/painel/crm/shared'
import { papelValido } from '@/app/painel/equipe/papeis'
import type { NovaVendedoraPayload, ResultadoCRM } from '@/app/painel/crm/tipos'

const ROTA = '/painel/equipe'

function limpo(s: string | null | undefined): string | null {
  const t = String(s ?? '').trim()
  return t || null
}

/**
 * Client Admin do Supabase Auth (service role). Único ponto que fala com a
 * Admin API — precisa da SERVICE_ROLE_KEY; NUNCA exposto ao browser.
 */
function authAdmin() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

// ── Criar pessoa (auth user + perfil) ───────────────────────────────────────

export async function criarPessoa(payload: NovaVendedoraPayload): Promise<ResultadoCRM> {
  try {
    // ⚠️ exigirPapel('admin') com o argumento: SEM ele a checagem é desligada
    // e qualquer usuário logado poderia criar login e escolher o papel.
    const { perfil } = await exigirPapel('admin')
    const nome = limpo(payload.nome)
    const email = limpo(payload.email)?.toLowerCase() ?? null
    const senha = String(payload.senha ?? '')

    if (!nome) return { ok: false, erro: 'Informe o nome da pessoa.' }
    if (!email || !email.includes('@') || email.length < 5) return { ok: false, erro: 'Informe um e-mail válido para o login.' }
    if (senha.length < 6) return { ok: false, erro: 'A senha precisa de pelo menos 6 caracteres.' }
    if (!papelValido(payload.papel)) return { ok: false, erro: 'Selecione um papel válido.' }

    // 1) Cria o usuário no Supabase Auth já confirmado (login liberado na hora).
    const admin = authAdmin()
    const { data: criado, error: authErr } = await admin.auth.admin.createUser({
      email,
      password: senha,
      email_confirm: true,
    })
    if (authErr || !criado?.user) {
      const m = authErr?.message ?? ''
      if (/already|registered|exist|duplicate/i.test(m)) {
        return { ok: false, erro: 'Já existe um acesso com esse e-mail.' }
      }
      return { ok: false, erro: `Não deu pra criar o acesso: ${m || 'erro no Auth'}.` }
    }
    const userId = criado.user.id

    // 2) Cria o perfil Toledo. Se falhar, remove o auth user pra não deixar órfão.
    const insert = { user_id: userId, nome, papel: payload.papel, ativo: true }
    const { error: perfilErr } = await db().from('toledo_profiles').insert(insert)
    if (perfilErr) {
      await admin.auth.admin.deleteUser(userId).catch(() => {})
      if (/duplicate|unique|already/i.test(perfilErr.message)) {
        return { ok: false, erro: 'Essa pessoa já tem um perfil cadastrado.' }
      }
      return { ok: false, erro: `Acesso criado, mas falhou o perfil: ${perfilErr.message}.` }
    }

    await auditar({
      usuario_id: perfil.user_id,
      acao: 'equipe.criar_pessoa',
      entidade: 'profile',
      entidade_id: userId,
      depois: { nome, papel: payload.papel, email },
    })
    revalidatePath(ROTA)
    return { ok: true, id: userId }
  } catch (e) {
    if (e instanceof AcessoNegado) return { ok: false, erro: e.message }
    return { ok: false, erro: `Falha ao criar pessoa: ${e instanceof Error ? e.message : 'erro'}` }
  }
}

// ── Ativar / desativar acesso ────────────────────────────────────────────────

export async function alternarAtivoPessoa(fd: FormData): Promise<void> {
  const { perfil } = await guardEquipe() // admin (redireciona /sem-acesso se não for)
  const userId = String(fd.get('user_id') ?? '')
  const ativar = String(fd.get('ativar') ?? '') === 'true'
  if (!userId) redirect(`${ROTA}?erro=${encodeURIComponent('Pessoa não informada.')}`)

  const { data: alvo } = await db()
    .from('toledo_profiles')
    .select('user_id, nome, ativo')
    .eq('user_id', userId)
    .maybeSingle()
  if (!alvo) redirect(`${ROTA}?erro=${encodeURIComponent('Pessoa não encontrada.')}`)

  // Trava de segurança: o admin logado não pode desativar o próprio acesso.
  if (userId === perfil.user_id && !ativar) {
    redirect(`${ROTA}?erro=${encodeURIComponent('Você não pode desativar o seu próprio acesso.')}`)
  }
  if (alvo!.ativo === ativar) redirect(ROTA) // nada a fazer

  const { error } = await db().from('toledo_profiles').update({ ativo: ativar }).eq('user_id', userId)
  if (error) redirect(`${ROTA}?erro=${encodeURIComponent(`Erro ao atualizar: ${error.message}`)}`)

  await auditar({
    usuario_id: perfil.user_id,
    acao: 'equipe.alternar_ativo',
    entidade: 'profile',
    entidade_id: userId,
    antes: { ativo: alvo!.ativo },
    depois: { ativo: ativar },
  })
  revalidatePath(ROTA)
  redirect(`${ROTA}?ok=${encodeURIComponent(ativar ? `Acesso de ${alvo!.nome} reativado.` : `Acesso de ${alvo!.nome} desativado.`)}`)
}

// ── Trocar papel ─────────────────────────────────────────────────────────────

export async function mudarPapel(fd: FormData): Promise<void> {
  const { perfil } = await guardEquipe() // admin
  const userId = String(fd.get('user_id') ?? '')
  const papel = String(fd.get('papel') ?? '')
  if (!userId) redirect(`${ROTA}?erro=${encodeURIComponent('Pessoa não informada.')}`)
  if (!papelValido(papel)) redirect(`${ROTA}?erro=${encodeURIComponent('Papel inválido.')}`)

  const { data: alvo } = await db()
    .from('toledo_profiles')
    .select('user_id, nome, papel')
    .eq('user_id', userId)
    .maybeSingle()
  if (!alvo) redirect(`${ROTA}?erro=${encodeURIComponent('Pessoa não encontrada.')}`)

  // Trava: o admin logado não pode remover o próprio acesso de administrador
  // (evita se trancar pra fora da gestão da equipe).
  if (userId === perfil.user_id && papel !== 'admin') {
    redirect(`${ROTA}?erro=${encodeURIComponent('Você não pode tirar o seu próprio acesso de administrador.')}`)
  }
  if (alvo!.papel === papel) redirect(ROTA) // sem mudança

  const { error } = await db().from('toledo_profiles').update({ papel }).eq('user_id', userId)
  if (error) redirect(`${ROTA}?erro=${encodeURIComponent(`Erro ao atualizar: ${error.message}`)}`)

  await auditar({
    usuario_id: perfil.user_id,
    acao: 'equipe.mudar_papel',
    entidade: 'profile',
    entidade_id: userId,
    antes: { papel: alvo!.papel },
    depois: { papel },
  })
  revalidatePath(ROTA)
  redirect(`${ROTA}?ok=${encodeURIComponent(`Papel de ${alvo!.nome} atualizado.`)}`)
}
