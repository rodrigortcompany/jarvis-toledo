// O GANHO PEDE TUDO QUE O PEDIDO VAI PRECISAR (Rodrigo, 15/09/2026).
//
// "assim que arrastar pra dentro da etapa GANHO, precisa solicitar todas essas
// informações, pq dali pra frente já tem que ter todos os dados."
//
// O formulário é andado como a vendedora anda e, no fim, confere-se o que ele
// MANDA — é o payload que o servidor valida de novo e grava.

import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, cleanup, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const enderecoConhecido = vi.fn(async (..._a: unknown[]) => ({ retira: null as boolean | null, endereco: null as Record<string, string> | null }))
vi.mock('@/app/painel/crm/actions', () => ({ enderecoParaGanho: (...a: unknown[]) => enderecoConhecido(...a) }))

const { FormularioGanho } = await import('./formulario-ganho')

afterEach(cleanup)
beforeEach(() => enderecoConhecido.mockClear())

function montar(opcoes: { tabela?: 'COM_NF' | 'SEM_NF'; parcelas?: number | null; entrada?: number | null } = {}) {
  const confirmar = vi.fn()
  render(
    <FormularioGanho
      negocioId="neg-1"
      total={10_000}
      tabela={opcoes.tabela ?? 'COM_NF'}
      inicial={{ parcelas: opcoes.parcelas ?? null, entrada: opcoes.entrada ?? null, entradaPctProposta: 30 }}
      pendente={false}
      onVoltar={() => {}}
      onConfirmar={confirmar}
    />,
  )
  return { confirmar, u: userEvent.setup() }
}

const botaoConfirmar = () => screen.getByRole('button', { name: 'Confirmar Ganho' }) as HTMLButtonElement
const falta = () => screen.queryByRole('status')?.textContent ?? ''
const campo = (nome: RegExp) => screen.getByRole('textbox', { name: nome }) as HTMLInputElement

describe('🔴 o botão só libera com o pedido completo', () => {
  it('abre travado e diz o que falta, na ordem: meio, depois entrega', async () => {
    const { u } = montar()
    expect(botaoConfirmar().disabled).toBe(true)
    expect(falta()).toMatch(/forma de pagamento/i)
    await u.selectOptions(screen.getByRole('combobox', { name: /Meio do saldo/ }), 'PIX')
    expect(botaoConfirmar().disabled).toBe(true)
    expect(falta()).toMatch(/endereço de entrega ou se o cliente retira/)
  })

  it('cliente retira: PIX no saldo + retirada = confirma, sem endereço', async () => {
    const { u, confirmar } = montar()
    await u.selectOptions(screen.getByRole('combobox', { name: /Meio do saldo/ }), 'PIX')
    await u.click(screen.getByRole('radio', { name: 'Cliente retira na fábrica' }))
    expect(botaoConfirmar().disabled).toBe(false)
    await u.click(botaoConfirmar())
    expect(confirmar).toHaveBeenCalledWith({
      forma_pagamento: 'PIX',
      entrada_valor: 0,
      cartao_parcelas: null,
      entrada_forma: null,
      obs_pagamento: null,
      entrega: { retira: true },
    })
  })

  it('entrega: endereço completo com referência, e entrada em dinheiro + saldo no PIX com o combinado', async () => {
    const { u, confirmar } = montar()
    await u.type(screen.getByRole('spinbutton', { name: /Entrada/ }), '2000')
    await u.selectOptions(screen.getByRole('combobox', { name: /Meio da entrada/ }), 'DINHEIRO')
    await u.selectOptions(screen.getByRole('combobox', { name: /Meio do saldo/ }), 'PIX')
    await u.type(screen.getByRole('textbox', { name: /Combinado do pagamento/ }), 'Saldo na entrega')
    await u.click(screen.getByRole('radio', { name: 'Entregar no endereço' }))
    await u.type(campo(/CEP/), '13970-000')
    await u.type(campo(/Rua/), 'Rua das Palmeiras')
    await u.type(campo(/Número/), '120')
    await u.type(campo(/Bairro/), 'Centro')
    await u.type(campo(/Cidade/), 'Itapira')
    await u.selectOptions(screen.getByRole('combobox', { name: 'UF' }), 'SP')
    // Sem referência não sai — "endereço completo da entrega (com referência)".
    expect(botaoConfirmar().disabled).toBe(true)
    expect(falta()).toMatch(/referência/)
    await u.type(campo(/Ponto de referência/), 'Portão azul')
    expect(botaoConfirmar().disabled).toBe(false)
    await u.click(botaoConfirmar())
    expect(confirmar).toHaveBeenCalledWith({
      forma_pagamento: 'PIX',
      entrada_valor: 2000,
      cartao_parcelas: null,
      entrada_forma: 'DINHEIRO',
      obs_pagamento: 'Saldo na entrega',
      entrega: {
        retira: false,
        endereco: { cep: '13970-000', logradouro: 'Rua das Palmeiras', numero: '120', complemento: '', bairro: 'Centro', cidade: 'Itapira', uf: 'SP', referencia: 'Portão azul' },
      },
    })
  })

  it('entrada com valor exige o meio da entrada', async () => {
    const { u } = montar()
    await u.type(screen.getByRole('spinbutton', { name: /Entrada/ }), '1000')
    await u.selectOptions(screen.getByRole('combobox', { name: /Meio do saldo/ }), 'PIX')
    await u.click(screen.getByRole('radio', { name: 'Cliente retira na fábrica' }))
    expect(botaoConfirmar().disabled).toBe(true)
    expect(falta()).toMatch(/como a entrada vai ser paga/)
  })
})

describe('cartão', () => {
  it('saldo no cartão traz a entrada da proposta (30%) em PIX e pede as vezes', async () => {
    const { u } = montar()
    await u.selectOptions(screen.getByRole('combobox', { name: /Meio do saldo/ }), 'CARTAO')
    expect((screen.getByRole('spinbutton', { name: /Entrada/ }) as HTMLInputElement).value).toBe('3000.00')
    expect((screen.getByRole('combobox', { name: /Meio da entrada/ }) as HTMLSelectElement).value).toBe('PIX')
    await u.click(screen.getByRole('radio', { name: 'Cliente retira na fábrica' }))
    expect(botaoConfirmar().disabled).toBe(true)
  })

  it('🔴 sem papel, cartão aparece desabilitado nos dois meios', () => {
    montar({ tabela: 'SEM_NF' })
    const saldo = screen.getByRole('combobox', { name: /Meio do saldo/ })
    expect((within(saldo).getByRole('option', { name: /^Cartão/ }) as HTMLOptionElement).disabled).toBe(true)
  })

  it('o combinado no orçamento (6x) abre pronto: saldo no cartão, entrada em PIX', () => {
    montar({ parcelas: 6, entrada: 3000 })
    expect((screen.getByRole('combobox', { name: /Meio do saldo/ }) as HTMLSelectElement).value).toBe('CARTAO')
    expect((screen.getByRole('combobox', { name: /Meio da entrada/ }) as HTMLSelectElement).value).toBe('PIX')
  })
})

describe('endereço que o sistema já conhece', () => {
  it('vem preenchido para confirmar, com a entrega marcada', async () => {
    enderecoConhecido.mockResolvedValueOnce({
      retira: false,
      endereco: { cep: '13970000', logradouro: 'Av. Brasil', numero: '9', complemento: '', bairro: 'Centro', cidade: 'Itapira', uf: 'SP', referencia: '' },
    })
    montar()
    await waitFor(() => expect((screen.getByRole('radio', { name: 'Entregar no endereço' }) as HTMLElement).getAttribute('aria-checked')).toBe('true'))
    expect(campo(/Rua/).value).toBe('Av. Brasil')
    expect(enderecoConhecido).toHaveBeenCalledWith('neg-1')
  })
})

describe('recusa do servidor', () => {
  it('mostra o motivo dentro do formulário, com o que foi digitado ainda lá', async () => {
    const { rerender } = render(
      <FormularioGanho negocioId="neg-2" total={1000} tabela="COM_NF" inicial={{ parcelas: null, entrada: null }} pendente={false} onVoltar={() => {}} onConfirmar={() => {}} />,
    )
    const u = userEvent.setup()
    await u.selectOptions(screen.getByRole('combobox', { name: /Meio do saldo/ }), 'PIX')
    rerender(
      <FormularioGanho negocioId="neg-2" total={1000} tabela="COM_NF" inicial={{ parcelas: null, entrada: null }} pendente={false} erro="Este orçamento está sem cliente cadastrado." onVoltar={() => {}} onConfirmar={() => {}} />,
    )
    expect(screen.getByRole('alert').textContent).toBe('Este orçamento está sem cliente cadastrado.')
    expect((screen.getByRole('combobox', { name: /Meio do saldo/ }) as HTMLSelectElement).value).toBe('PIX')
  })
})
