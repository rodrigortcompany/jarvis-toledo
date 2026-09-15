// O ADMIN EDITA TUDO — e só o admin (Rodrigo, 14/09/2026).

import { describe, it, expect, vi, beforeEach } from 'vitest'

const m = vi.hoisted(() => ({
  guardEquipe: vi.fn(),
  emailDoLogin: vi.fn(),
  salvarCadastro: vi.fn(),
  auditar: vi.fn(),
  perfilAlvo: { user_id: 'julia', nome: 'Júlia Lima' } as Record<string, unknown> | null,
}))
vi.mock('server-only', () => ({}))
vi.mock('@/app/painel/crm/shared', () => ({ guardEquipe: m.guardEquipe }))
vi.mock('@/lib/auth-admin', () => ({ authAdmin: vi.fn(), emailDoLogin: m.emailDoLogin }))
vi.mock('@/lib/cadastro-usuario', () => ({
  salvarCadastro: m.salvarCadastro,
  auditoriaDoCadastro: (antes: unknown, e: { nome: string; email: string; senha: string | null }) => ({ antes, depois: { nome: e.nome, email: e.email, senha_alterada: e.senha !== null } }),
}))
vi.mock('@/lib/data', () => ({
  AcessoNegado: class extends Error {},
  auditar: m.auditar,
  exigirPapel: vi.fn(),
  db: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: m.perfilAlvo }) }) }) }) }),
}))
vi.mock('@/lib/integracoes', () => ({ credenciaisApi4com: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${decodeURIComponent(url)}`)
  },
}))

import { editarCadastroPessoa } from './actions'

function form(campos: Record<string, string>) {
  const fd = new FormData()
  for (const [k, v] of Object.entries(campos)) fd.set(k, v)
  return fd
}
async function destino(fd: FormData): Promise<string> {
  try {
    await editarCadastroPessoa(fd)
  } catch (e) {
    return String((e as Error).message).replace('REDIRECT:', '')
  }
  throw new Error('não redirecionou')
}

beforeEach(() => {
  for (const f of [m.guardEquipe, m.emailDoLogin, m.salvarCadastro, m.auditar]) f.mockReset()
  m.guardEquipe.mockResolvedValue({ perfil: { user_id: 'kaique', papel: 'admin' } })
  m.emailDoLogin.mockResolvedValue('vendas1@toledometais.com')
  m.salvarCadastro.mockResolvedValue({ ok: true })
  m.perfilAlvo = { user_id: 'julia', nome: 'Júlia Lima' }
})

describe('🔴 editarCadastroPessoa', () => {
  it('quem não é admin para no guard — nada é lido nem gravado', async () => {
    m.guardEquipe.mockImplementation(() => {
      throw new Error('REDIRECT:/sem-acesso')
    })
    expect(await destino(form({ user_id: 'julia', nome: 'X', email: 'x@y.com' }))).toBe('/sem-acesso')
    expect(m.emailDoLogin).not.toHaveBeenCalled()
    expect(m.salvarCadastro).not.toHaveBeenCalled()
  })

  it('o admin troca nome, e-mail e senha de outra pessoa sem precisar da senha dela', async () => {
    const url = await destino(
      form({ user_id: 'julia', nome: 'Júlia Lima Souza', email: 'julia@toledometais.com', senha: 'provisoria-1', confirmacao: 'provisoria-1' }),
    )
    expect(m.salvarCadastro).toHaveBeenCalledWith('julia', {
      nome: 'Júlia Lima Souza',
      email: 'julia@toledometais.com',
      senha: 'provisoria-1',
      mudouNome: true,
      mudouEmail: true,
    })
    expect(url).toBe('/painel/equipe/julia?ok=Cadastro de Júlia Lima Souza salvo (nome, e-mail, senha). O login agora é julia@toledometais.com.')
    expect(JSON.stringify(m.auditar.mock.calls)).not.toContain('provisoria-1')
    expect(m.auditar.mock.calls[0][0]).toMatchObject({ usuario_id: 'kaique', acao: 'equipe.editar_cadastro', entidade_id: 'julia' })
  })

  it('formulário inválido volta com o erro e não grava', async () => {
    const url = await destino(form({ user_id: 'julia', nome: 'Júlia Lima', email: 'sem-arroba' }))
    expect(url).toContain('/painel/equipe/julia?erro=Informe um e-mail válido')
    expect(m.salvarCadastro).not.toHaveBeenCalled()
  })

  it('pessoa inexistente: volta para a lista', async () => {
    m.perfilAlvo = null
    expect(await destino(form({ user_id: 'fantasma', nome: 'X Y', email: 'x@y.com' }))).toBe('/painel/equipe?erro=Pessoa não encontrada.')
  })

  it('nada mudou: não chama o Auth', async () => {
    const url = await destino(form({ user_id: 'julia', nome: 'Júlia Lima', email: 'vendas1@toledometais.com' }))
    expect(url).toContain('ok=Nada mudou.')
    expect(m.salvarCadastro).not.toHaveBeenCalled()
  })
})
