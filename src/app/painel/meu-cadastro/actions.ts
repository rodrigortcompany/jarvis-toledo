'use server'

// MEU CADASTRO — cada pessoa edita o próprio nome, e-mail de login e senha
// (Rodrigo, 14/09/2026: "cada usuário edita o seu próprio cadastro").
//
// 🔴 O ALVO VEM DA SESSÃO, NUNCA DO FORMULÁRIO. Não existe `user_id` no form: se
// existisse, bastaria trocar o valor no navegador para editar a conta de outra
// pessoa. Quem edita outra pessoa é o admin, em Equipe.

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { auditar } from '@/lib/data'
import { usuarioAtual } from '@/lib/supabase/server'
import { senhaConfere } from '@/lib/auth-admin'
import { auditoriaDoCadastro, salvarCadastro } from '@/lib/cadastro-usuario'
import { lerEdicaoCadastro, precisaDaSenhaAtual } from '@/domain/cadastro-usuario'

const ROTA = '/painel/meu-cadastro'

function ir(tipo: 'ok' | 'erro', msg: string): never {
  redirect(`${ROTA}?${tipo}=${encodeURIComponent(msg)}`)
}

export async function salvarMeuCadastro(fd: FormData): Promise<void> {
  const eu = await usuarioAtual()
  if (!eu) redirect('/sem-acesso')
  const userId = eu.perfil.user_id

  const lido = lerEdicaoCadastro(
    { nome: fd.get('nome'), email: fd.get('email'), senha: fd.get('senha'), confirmacao: fd.get('confirmacao') },
    { nome: eu.perfil.nome, email: eu.email },
  )
  if (!lido.ok) ir('erro', lido.erro)
  const e = lido.valor
  if (!e.mudouNome && !e.mudouEmail && !e.senha) ir('ok', 'Nada mudou.')

  // Trocar e-mail ou senha pede a atual — sessão aberta em computador alheio não
  // basta para tomar a conta.
  if (precisaDaSenhaAtual(e) && !(await senhaConfere(eu.email, String(fd.get('senha_atual') ?? '')))) {
    ir('erro', 'Senha atual incorreta. Para trocar e-mail ou senha, confirme a senha de hoje.')
  }

  const r = await salvarCadastro(userId, e)
  if (!r.ok) ir('erro', r.erro)

  await auditar({
    usuario_id: userId,
    acao: 'meu_cadastro.editar',
    entidade: 'profile',
    entidade_id: userId,
    ...auditoriaDoCadastro({ nome: eu.perfil.nome, email: eu.email }, e),
  })
  revalidatePath('/painel', 'layout')
  ir('ok', e.mudouEmail ? `Cadastro salvo. No próximo login, entre com ${e.email}.` : 'Cadastro salvo.')
}
