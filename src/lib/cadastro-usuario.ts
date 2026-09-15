// SALVAR O CADASTRO DE LOGIN — nome no perfil, e-mail e senha no Auth.
//
// Rodrigo, 14/09/2026: "o adm edita tudo. E cada usuário edita o seu próprio
// cadastro". Quem decide SE pode é a action que chama (admin ou a própria
// pessoa); aqui só se grava, na ordem certa.

import 'server-only'
import { db } from '@/lib/data'
import { authAdmin } from '@/lib/auth-admin'
import { erroDoAuth, type EdicaoCadastro } from '@/domain/cadastro-usuario'

export type ResultadoCadastro = { ok: true } | { ok: false; erro: string }

/**
 * 🔴 O LOGIN PRIMEIRO, o nome depois. Se o Auth recusar o e-mail (já é de outra
 * pessoa), nada muda — nome trocado com e-mail velho seria meia gravação que a
 * tela diria que "deu erro".
 *
 * E-mail trocado nasce confirmado: a pessoa entra com o novo no próximo login,
 * sem depender de e-mail de confirmação que ninguém da fábrica vai abrir.
 */
export async function salvarCadastro(userId: string, e: EdicaoCadastro): Promise<ResultadoCadastro> {
  if (e.mudouEmail || e.senha) {
    const atributos: { email?: string; email_confirm?: boolean; password?: string } = {}
    if (e.mudouEmail) {
      atributos.email = e.email
      atributos.email_confirm = true
    }
    if (e.senha) atributos.password = e.senha
    const { error } = await authAdmin().auth.admin.updateUserById(userId, atributos)
    if (error) return { ok: false, erro: erroDoAuth(error.message) }
  }
  if (e.mudouNome) {
    const { error } = await db().from('toledo_profiles').update({ nome: e.nome }).eq('user_id', userId)
    if (error) return { ok: false, erro: `O login foi salvo, mas o nome não: ${error.message}` }
  }
  return { ok: true }
}

/** O que vai para a auditoria: o que mudou, NUNCA a senha. */
export function auditoriaDoCadastro(antes: { nome: string; email: string | null }, e: EdicaoCadastro) {
  return {
    antes: { nome: antes.nome, email: antes.email },
    depois: { nome: e.nome, email: e.email, senha_alterada: e.senha !== null },
  }
}
