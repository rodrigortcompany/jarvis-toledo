// SALVAR O CADASTRO DE LOGIN — a ordem e o que nunca vai para a auditoria.

import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('server-only', () => ({}))
const auth = vi.hoisted(() => ({ updateUserById: vi.fn() }))
const perfil = vi.hoisted(() => ({ update: vi.fn() }))
vi.mock('@/lib/auth-admin', () => ({ authAdmin: () => ({ auth: { admin: auth } }) }))
vi.mock('@/lib/data', () => ({
  db: () => ({ from: () => ({ update: (p: unknown) => ({ eq: async () => perfil.update(p) }) }) }),
}))

import { auditoriaDoCadastro, salvarCadastro } from './cadastro-usuario'

const base = { nome: 'Júlia Lima', email: 'vendas1@toledometais.com', senha: null, mudouNome: false, mudouEmail: false }

beforeEach(() => {
  auth.updateUserById.mockReset().mockResolvedValue({ error: null })
  perfil.update.mockReset().mockResolvedValue({ error: null })
})

describe('salvarCadastro', () => {
  it('só o nome: não toca no login', async () => {
    expect(await salvarCadastro('u1', { ...base, nome: 'Júlia L.', mudouNome: true })).toEqual({ ok: true })
    expect(auth.updateUserById).not.toHaveBeenCalled()
    expect(perfil.update).toHaveBeenCalledWith({ nome: 'Júlia L.' })
  })

  it('🔴 e-mail novo nasce confirmado — entra com ele no próximo login, sem e-mail de confirmação', async () => {
    await salvarCadastro('u1', { ...base, email: 'julia@toledometais.com', mudouEmail: true })
    expect(auth.updateUserById).toHaveBeenCalledWith('u1', { email: 'julia@toledometais.com', email_confirm: true })
  })

  it('senha nova vai só para o Auth', async () => {
    await salvarCadastro('u1', { ...base, senha: 'nova-senha-1' })
    expect(auth.updateUserById).toHaveBeenCalledWith('u1', { password: 'nova-senha-1' })
    expect(perfil.update).not.toHaveBeenCalled()
  })

  it('🔴 o Auth recusa o e-mail (já é de outra pessoa): o nome também NÃO muda — nada de meia gravação', async () => {
    auth.updateUserById.mockResolvedValue({ error: { message: 'A user with this email address has already been registered' } })
    const r = await salvarCadastro('u1', { ...base, nome: 'Outra', mudouNome: true, email: 'creuza@toledometais.com', mudouEmail: true })
    expect(r).toEqual({ ok: false, erro: 'Já existe um acesso com esse e-mail.' })
    expect(perfil.update).not.toHaveBeenCalled()
  })
})

it('🔴 a auditoria diz QUE a senha mudou, nunca qual é', () => {
  const trilha = auditoriaDoCadastro({ nome: 'Júlia Lima', email: 'vendas1@toledometais.com' }, { ...base, senha: 'segredo-123', mudouEmail: false })
  expect(JSON.stringify(trilha)).not.toContain('segredo-123')
  expect(trilha.depois.senha_alterada).toBe(true)
})
