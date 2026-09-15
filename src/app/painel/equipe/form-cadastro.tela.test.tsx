// O FORMULÁRIO DE CADASTRO — o mesmo em Equipe (admin) e em Meu cadastro.

import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { FormCadastro } from './form-cadastro'

afterEach(cleanup)
const acao = async () => {}

describe('FormCadastro', () => {
  it('🔴 em "Meu cadastro": pede a senha atual e NÃO carrega user_id — o alvo vem da sessão', () => {
    const { container } = render(<FormCadastro acao={acao} nome="Júlia Lima" email="vendas1@toledometais.com" pedirSenhaAtual />)
    expect(screen.getByLabelText(/Senha atual/)).toBeTruthy()
    expect(container.querySelector('input[name="user_id"]')).toBeNull()
  })

  it('no admin: leva o user_id da pessoa e não pede senha atual', () => {
    const { container } = render(<FormCadastro acao={acao} userId="julia" nome="Júlia Lima" email="vendas1@toledometais.com" pedirSenhaAtual={false} />)
    expect(container.querySelector<HTMLInputElement>('input[name="user_id"]')?.value).toBe('julia')
    expect(screen.queryByLabelText(/Senha atual/)).toBeNull()
  })

  it('vem preenchido com nome e e-mail; senha nova em branco (mantém a atual)', () => {
    render(<FormCadastro acao={acao} nome="Júlia Lima" email="vendas1@toledometais.com" pedirSenhaAtual />)
    expect(screen.getByLabelText('Nome')).toHaveProperty('value', 'Júlia Lima')
    expect(screen.getByLabelText(/E-mail de login/)).toHaveProperty('value', 'vendas1@toledometais.com')
    const nova = screen.getByLabelText('Senha nova') as HTMLInputElement
    expect(nova.value).toBe('')
    expect(nova.type).toBe('password')
    expect(nova.autocomplete).toBe('new-password')
  })
})
