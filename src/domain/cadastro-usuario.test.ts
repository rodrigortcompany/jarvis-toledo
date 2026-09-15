// O CADASTRO DE LOGIN — nome, e-mail e senha (Rodrigo, 14/09/2026: "o adm edita
// tudo. E cada usuário edita o seu próprio cadastro").

import { describe, it, expect } from 'vitest'
import { SENHA_MINIMA, erroDoAuth, lerEdicaoCadastro, precisaDaSenhaAtual, validarEmail, validarNome, validarSenhaNova } from './cadastro-usuario'

const atual = { nome: 'Júlia Lima', email: 'vendas1@toledometais.com' }

describe('validações', () => {
  it('nome: tira espaço sobrando, recusa vazio', () => {
    expect(validarNome('  Júlia   Lima ')).toEqual({ ok: true, valor: 'Júlia Lima' })
    expect(validarNome(' ').ok).toBe(false)
  })
  it('e-mail: minúsculo e com domínio', () => {
    expect(validarEmail(' Vendas1@ToledoMetais.com ')).toEqual({ ok: true, valor: 'vendas1@toledometais.com' })
    for (const ruim of ['vendas1', 'vendas1@', 'a@b', 'com espaço@x.com']) expect(validarEmail(ruim).ok).toBe(false)
  })
  it(`🔴 senha: pelo menos ${SENHA_MINIMA} caracteres e confirmação igual`, () => {
    expect(SENHA_MINIMA).toBe(8)
    expect(validarSenhaNova('1234567').ok).toBe(false)
    expect(validarSenhaNova('12345678', '12345679')).toEqual({ ok: false, erro: 'A confirmação não bate com a senha nova.' })
    expect(validarSenhaNova('12345678', '12345678')).toEqual({ ok: true, valor: '12345678' })
  })
})

describe('lerEdicaoCadastro', () => {
  it('🔴 senha em branco mantém a atual — salvar só o nome não troca a senha de ninguém', () => {
    const r = lerEdicaoCadastro({ nome: 'Júlia L.', email: 'vendas1@toledometais.com', senha: '', confirmacao: '' }, atual)
    expect(r).toEqual({ ok: true, valor: { nome: 'Júlia L.', email: 'vendas1@toledometais.com', senha: null, mudouNome: true, mudouEmail: false } })
  })
  it('e-mail com outra caixa não conta como troca', () => {
    const r = lerEdicaoCadastro({ nome: 'Júlia Lima', email: 'VENDAS1@toledometais.com' }, atual)
    expect(r.ok && r.valor.mudouEmail).toBe(false)
  })
  it('senha nova sem confirmação igual é recusada', () => {
    expect(lerEdicaoCadastro({ nome: 'Júlia Lima', email: atual.email, senha: 'nova-senha-1', confirmacao: '' }, atual).ok).toBe(false)
  })
  it('troca de e-mail e senha juntas', () => {
    const r = lerEdicaoCadastro({ nome: 'Júlia Lima', email: 'julia@toledometais.com', senha: 'nova-senha-1', confirmacao: 'nova-senha-1' }, atual)
    expect(r).toEqual({ ok: true, valor: { nome: 'Júlia Lima', email: 'julia@toledometais.com', senha: 'nova-senha-1', mudouNome: false, mudouEmail: true } })
  })
})

describe('🔴 precisaDaSenhaAtual — a própria conta', () => {
  it('trocar só o nome não pede; e-mail ou senha pedem', () => {
    expect(precisaDaSenhaAtual({ mudouEmail: false, senha: null })).toBe(false)
    expect(precisaDaSenhaAtual({ mudouEmail: true, senha: null })).toBe(true)
    expect(precisaDaSenhaAtual({ mudouEmail: false, senha: 'x' })).toBe(true)
  })
})

it('erro do Auth vira frase para a tela', () => {
  expect(erroDoAuth('A user with this email address has already been registered')).toBe('Já existe um acesso com esse e-mail.')
  expect(erroDoAuth('Password should be at least 8 characters')).toBe('Senha fraca: use pelo menos 8 caracteres.')
})
