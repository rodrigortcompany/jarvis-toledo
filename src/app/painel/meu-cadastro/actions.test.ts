// MEU CADASTRO — a pessoa só edita a si mesma, e a senha atual protege a conta.

import { describe, it, expect, vi, beforeEach } from 'vitest'

const m = vi.hoisted(() => ({
  usuarioAtual: vi.fn(),
  senhaConfere: vi.fn(),
  salvarCadastro: vi.fn(),
  auditar: vi.fn(),
}))
vi.mock('@/lib/supabase/server', () => ({ usuarioAtual: m.usuarioAtual }))
vi.mock('@/lib/auth-admin', () => ({ senhaConfere: m.senhaConfere }))
vi.mock('@/lib/cadastro-usuario', async () => ({
  salvarCadastro: m.salvarCadastro,
  auditoriaDoCadastro: (antes: unknown, e: { nome: string; email: string; senha: string | null }) => ({ antes, depois: { nome: e.nome, email: e.email, senha_alterada: e.senha !== null } }),
}))
vi.mock('@/lib/data', () => ({ auditar: m.auditar }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${decodeURIComponent(url)}`)
  },
}))

import { salvarMeuCadastro } from './actions'

const EU = { email: 'vendas1@toledometais.com', perfil: { user_id: 'julia', nome: 'Júlia Lima', papel: 'vendedor' } }

function form(campos: Record<string, string>) {
  const fd = new FormData()
  for (const [k, v] of Object.entries(campos)) fd.set(k, v)
  return fd
}
async function redirecionou(fd: FormData): Promise<string> {
  try {
    await salvarMeuCadastro(fd)
  } catch (e) {
    return String((e as Error).message).replace('REDIRECT:', '')
  }
  throw new Error('não redirecionou')
}

beforeEach(() => {
  for (const f of Object.values(m)) f.mockReset()
  m.usuarioAtual.mockResolvedValue(EU)
  m.salvarCadastro.mockResolvedValue({ ok: true })
})

describe('🔴 salvarMeuCadastro', () => {
  it('o alvo é SEMPRE quem está logado — user_id no formulário é ignorado', async () => {
    await redirecionou(form({ user_id: 'creuza', nome: 'Hackeada', email: EU.email }))
    expect(m.salvarCadastro).toHaveBeenCalledWith('julia', expect.objectContaining({ nome: 'Hackeada' }))
    expect(m.salvarCadastro.mock.calls[0][0]).not.toBe('creuza')
  })

  it('trocar só o nome não pede a senha atual', async () => {
    const url = await redirecionou(form({ nome: 'Júlia L.', email: EU.email }))
    expect(m.senhaConfere).not.toHaveBeenCalled()
    expect(url).toContain('ok=Cadastro salvo.')
  })

  it('🔴 trocar a senha com a senha atual errada: recusa e não grava nada', async () => {
    m.senhaConfere.mockResolvedValue(false)
    const url = await redirecionou(form({ nome: EU.perfil.nome, email: EU.email, senha: 'nova-senha-1', confirmacao: 'nova-senha-1', senha_atual: 'errada' }))
    expect(url).toContain('erro=Senha atual incorreta')
    expect(m.salvarCadastro).not.toHaveBeenCalled()
    expect(m.auditar).not.toHaveBeenCalled()
  })

  it('trocar o e-mail com a senha atual certa: grava e avisa o login novo', async () => {
    m.senhaConfere.mockResolvedValue(true)
    const url = await redirecionou(form({ nome: EU.perfil.nome, email: 'julia@toledometais.com', senha_atual: 'certa-123' }))
    expect(m.senhaConfere).toHaveBeenCalledWith(EU.email, 'certa-123')
    expect(url).toContain('No próximo login, entre com julia@toledometais.com')
    const trilha = m.auditar.mock.calls[0][0]
    expect(trilha).toMatchObject({ usuario_id: 'julia', acao: 'meu_cadastro.editar', entidade_id: 'julia' })
  })

  it('🔴 a senha nova nunca vai para a auditoria', async () => {
    m.senhaConfere.mockResolvedValue(true)
    await redirecionou(form({ nome: EU.perfil.nome, email: EU.email, senha: 'segredo-novo-9', confirmacao: 'segredo-novo-9', senha_atual: 'certa-123' }))
    expect(JSON.stringify(m.auditar.mock.calls)).not.toContain('segredo-novo-9')
  })

  it('sem sessão: vai para sem-acesso, nada é lido do formulário', async () => {
    m.usuarioAtual.mockResolvedValue(null)
    expect(await redirecionou(form({ nome: 'x', email: 'a@b.com' }))).toBe('/sem-acesso')
    expect(m.salvarCadastro).not.toHaveBeenCalled()
  })
})
