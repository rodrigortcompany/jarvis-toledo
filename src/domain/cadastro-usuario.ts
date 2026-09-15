/**
 * O CADASTRO DE QUEM ENTRA NO SISTEMA — nome, e-mail de login e senha.
 *
 * Rodrigo, 14/09/2026: "coloque função de editar usuário (nome, email, senha), o
 * adm edita tudo. E cada usuário edita o seu próprio cadastro".
 *
 * Só validação, sem I/O: a mesma regra vale para o admin editando alguém, para a
 * pessoa editando a si mesma e para a criação de login em Equipe.
 */

/** 8, não 6: a senha é a única coisa entre a internet e a carteira de clientes. */
export const SENHA_MINIMA = 8

export type Validado<T> = { ok: true; valor: T } | { ok: false; erro: string }

export function validarNome(bruto: unknown): Validado<string> {
  const nome = String(bruto ?? '').replace(/\s+/g, ' ').trim()
  if (nome.length < 2) return { ok: false, erro: 'Informe o nome.' }
  if (nome.length > 80) return { ok: false, erro: 'Nome muito longo (máximo 80 caracteres).' }
  return { ok: true, valor: nome }
}

export function validarEmail(bruto: unknown): Validado<string> {
  const email = String(bruto ?? '').trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { ok: false, erro: 'Informe um e-mail válido — é ele que entra no login.' }
  return { ok: true, valor: email }
}

export function validarSenhaNova(senha: unknown, confirmacao?: unknown): Validado<string> {
  const s = String(senha ?? '')
  if (s.length < SENHA_MINIMA) return { ok: false, erro: `A senha precisa de pelo menos ${SENHA_MINIMA} caracteres.` }
  if (s.length > 72) return { ok: false, erro: 'Senha muito longa (máximo 72 caracteres).' }
  if (confirmacao !== undefined && String(confirmacao ?? '') !== s) return { ok: false, erro: 'A confirmação não bate com a senha nova.' }
  return { ok: true, valor: s }
}

export interface EdicaoCadastro {
  nome: string
  email: string
  /** `null` quando o campo de senha nova veio vazio — a senha não muda. */
  senha: string | null
  mudouNome: boolean
  mudouEmail: boolean
}

/**
 * Lê o formulário de edição. Senha em branco mantém a atual; com senha, exige a
 * confirmação igual.
 */
export function lerEdicaoCadastro(
  campos: { nome: unknown; email: unknown; senha?: unknown; confirmacao?: unknown },
  atual: { nome: string; email: string | null },
): Validado<EdicaoCadastro> {
  const nome = validarNome(campos.nome)
  if (!nome.ok) return nome
  const email = validarEmail(campos.email)
  if (!email.ok) return email
  let senha: string | null = null
  if (String(campos.senha ?? '') !== '') {
    const s = validarSenhaNova(campos.senha, campos.confirmacao ?? '')
    if (!s.ok) return s
    senha = s.valor
  }
  return {
    ok: true,
    valor: {
      nome: nome.valor,
      email: email.valor,
      senha,
      mudouNome: nome.valor !== atual.nome,
      mudouEmail: email.valor !== (atual.email ?? '').toLowerCase(),
    },
  }
}

/**
 * Na PRÓPRIA conta, trocar e-mail ou senha pede a senha atual: quem senta num
 * computador com a sessão aberta não pode tomar o login de quem saiu da mesa.
 * Trocar só o nome não pede.
 */
export function precisaDaSenhaAtual(e: Pick<EdicaoCadastro, 'mudouEmail' | 'senha'>): boolean {
  return e.mudouEmail || e.senha !== null
}

/** A mensagem do Auth quando o e-mail já é login de outra pessoa. */
export function erroDoAuth(mensagem: string): string {
  if (/already|registered|exist|duplicate/i.test(mensagem)) return 'Já existe um acesso com esse e-mail.'
  if (/password/i.test(mensagem) && /weak|short|least/i.test(mensagem)) return `Senha fraca: use pelo menos ${SENHA_MINIMA} caracteres.`
  return `Não foi possível salvar o acesso: ${mensagem || 'erro no login'}.`
}
