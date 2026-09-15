// O GANHO PEDE TUDO QUE O PEDIDO VAI PRECISAR (Rodrigo, 15/09/2026).
//
// "assim que arrastar pra dentro da etapa GANHO, precisa solicitar todas essas
// informações, pq dali pra frente já tem que ter todos os dados."
//
// E, no mesmo dia: CEP obrigatório só com papel; CEP puxando o endereço;
// "bloquear de digitar coisas NADA A VER"; e, com papel, o cadastro do cliente
// completo (tudo menos o e-mail).
//
// O formulário é andado como a vendedora anda e, no fim, confere-se o que ele
// MANDA — é o payload que o servidor valida de novo e grava.

import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, cleanup, within, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { DadosConhecidosDoGanho } from '@/app/painel/crm/tipos'
import type { ResultadoCep } from '@/domain/cep'
import { hojeSP } from '@/domain/kanban'

const NADA_CONHECIDO: DadosConhecidosDoGanho = { retira: null, dataPrevista: null, endereco: null, cliente: null }
const dadosConhecidos = vi.fn(async (..._a: unknown[]): Promise<DadosConhecidosDoGanho> => NADA_CONHECIDO)
vi.mock('@/app/painel/crm/actions', () => ({ dadosParaGanho: (...a: unknown[]) => dadosConhecidos(...a) }))

// Sem rede no teste: por padrão a busca "não responde", que não trava nada.
const cep = vi.fn(async (..._a: unknown[]): Promise<ResultadoCep> => ({ ok: false, motivo: 'FORA_DO_AR' }))
vi.mock('@/lib/buscar-cep', () => ({ buscarCep: (...a: unknown[]) => cep(...a) }))

const { FormularioGanho } = await import('./formulario-ganho')

afterEach(cleanup)
beforeEach(() => {
  dadosConhecidos.mockClear()
  cep.mockClear()
})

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
type U = ReturnType<typeof userEvent.setup>

// O prazo é relativo a HOJE (a tela não aceita data passada): daqui a 10 dias.
const EM_10_DIAS = (() => {
  const d = new Date(`${hojeSP()}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 10)
  return d.toISOString().slice(0, 10)
})()
const campoData = () => screen.getByLabelText(/Data prevista/) as HTMLInputElement
const prazo = (iso = EM_10_DIAS) => fireEvent.change(campoData(), { target: { value: iso } })

async function enderecoDeEntrega(u: U, comCep = true) {
  await u.click(screen.getByRole('radio', { name: 'Entregar no endereço' }))
  prazo()
  if (comCep) await u.type(campo(/CEP/), '13970-000')
  await u.type(campo(/Rua/), 'Rua das Palmeiras')
  await u.type(campo(/Número/), '120')
  await u.type(campo(/Bairro/), 'Centro')
  await u.type(campo(/Cidade/), 'Itapira')
  await u.selectOptions(screen.getByRole('combobox', { name: 'UF' }), 'SP')
  await u.type(campo(/Ponto de referência/), 'Portão azul')
}

// CPF de exemplo com dígito certo — não é de ninguém.
async function cadastroPessoaFisica(u: U) {
  await u.type(campo(/CPF ou CNPJ/), '11144477735')
  await u.type(campo(/Nome completo/), 'Maria da Silva')
}

describe('🔴 o botão só libera com o pedido completo', () => {
  it('abre travado e diz o que falta, na ordem: meio, depois entrega', async () => {
    const { u } = montar()
    expect(botaoConfirmar().disabled).toBe(true)
    expect(falta()).toMatch(/forma de pagamento/i)
    await u.selectOptions(screen.getByRole('combobox', { name: /Meio do saldo/ }), 'PIX')
    expect(botaoConfirmar().disabled).toBe(true)
    expect(falta()).toMatch(/endereço de entrega ou se o cliente retira/)
  })

  it('sem papel, cliente retira: PIX no saldo + retirada = confirma, sem endereço e sem cadastro', async () => {
    const { u, confirmar } = montar({ tabela: 'SEM_NF' })
    await u.selectOptions(screen.getByRole('combobox', { name: /Meio do saldo/ }), 'PIX')
    await u.click(screen.getByRole('radio', { name: 'Cliente retira na fábrica' }))
    expect(screen.queryByRole('group', { name: /Cadastro do cliente/ })).toBeNull()
    // Rodrigo, 15/09/2026: "Adicionar PRAZO/PREVISÃO na tela de GANHO".
    expect(falta()).toMatch(/Informe a data prevista/)
    prazo()
    expect(botaoConfirmar().disabled).toBe(false)
    await u.click(botaoConfirmar())
    expect(confirmar).toHaveBeenCalledWith({
      forma_pagamento: 'PIX',
      entrada_valor: 0,
      cartao_parcelas: null,
      entrada_forma: null,
      obs_pagamento: null,
      entrega: { retira: true },
      cliente: null,
      data_prevista: EM_10_DIAS,
    })
  })

  it('com papel: entrega com referência, e o cadastro do cliente antes de liberar', async () => {
    const { u, confirmar } = montar()
    await u.type(screen.getByRole('spinbutton', { name: /Entrada/ }), '2000')
    await u.selectOptions(screen.getByRole('combobox', { name: /Meio da entrada/ }), 'DINHEIRO')
    await u.selectOptions(screen.getByRole('combobox', { name: /Meio do saldo/ }), 'PIX')
    await u.type(screen.getByRole('textbox', { name: /Combinado do pagamento/ }), 'Saldo na entrega')
    await u.click(screen.getByRole('radio', { name: 'Entregar no endereço' }))
    prazo()
    await u.type(campo(/CEP/), '13970-000')
    await u.type(campo(/Rua/), 'Rua das Palmeiras')
    await u.type(campo(/Número/), '120')
    await u.type(campo(/Bairro/), 'Centro')
    await u.type(campo(/Cidade/), 'Itapira')
    await u.selectOptions(screen.getByRole('combobox', { name: 'UF' }), 'SP')
    // Sem referência não sai — "endereço completo da entrega (com referência)".
    expect(falta()).toMatch(/referência/)
    await u.type(campo(/Ponto de referência/), 'Portão azul')
    // Com papel, a nota: "Todos são obrigatórios, menos email".
    expect(botaoConfirmar().disabled).toBe(true)
    expect(falta()).toMatch(/CPF ou o CNPJ/)
    await cadastroPessoaFisica(u)
    // Endereço do cliente: "o mesmo da entrega" já vem marcado.
    expect((screen.getByRole('checkbox', { name: 'O mesmo da entrega' }) as HTMLInputElement).checked).toBe(true)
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
      cliente: { nome: 'Maria da Silva', documento: '111.444.777-35', inscricaoEstadual: null, semInscricaoEstadual: false, email: null, endereco: null },
      data_prevista: EM_10_DIAS,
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

describe('🔴 CEP', () => {
  it('sem papel o CEP é opcional — e o bloco do cadastro nem aparece', async () => {
    const { u } = montar({ tabela: 'SEM_NF' })
    await u.selectOptions(screen.getByRole('combobox', { name: /Meio do saldo/ }), 'PIX')
    await enderecoDeEntrega(u, false)
    expect(campo(/CEP/).closest('label')?.textContent).toMatch(/opcional/)
    expect(screen.queryByRole('textbox', { name: /CPF ou CNPJ/ })).toBeNull()
    expect(botaoConfirmar().disabled).toBe(false)
  })

  it('com papel o CEP é obrigatório', async () => {
    const { u } = montar()
    await u.selectOptions(screen.getByRole('combobox', { name: /Meio do saldo/ }), 'PIX')
    await enderecoDeEntrega(u, false)
    expect(botaoConfirmar().disabled).toBe(true)
    expect(falta()).toMatch(/CEP da entrega/)
  })

  it('ao completar o CEP, puxa rua, bairro, cidade e estado — e o cursor vai para o número', async () => {
    cep.mockResolvedValueOnce({ ok: true, endereco: { logradouro: 'Rua Coronel Pedro Penteado', bairro: 'Centro', cidade: 'Itapira', uf: 'SP' } })
    const { u } = montar()
    await u.click(screen.getByRole('radio', { name: 'Entregar no endereço' }))
    await u.type(campo(/CEP/), '13974000')
    expect(campo(/CEP/).value).toBe('13974-000')
    await waitFor(() => expect(campo(/Rua/).value).toBe('Rua Coronel Pedro Penteado'))
    expect(cep).toHaveBeenCalledWith('13974000')
    expect(campo(/Bairro/).value).toBe('Centro')
    expect(campo(/Cidade/).value).toBe('Itapira')
    expect((screen.getByRole('combobox', { name: 'UF' }) as HTMLSelectElement).value).toBe('SP')
    expect(document.activeElement).toBe(campo(/Número/))
  })

  it('CEP que não existe trava e diz no campo', async () => {
    cep.mockResolvedValueOnce({ ok: false, motivo: 'NAO_EXISTE' })
    const { u } = montar({ tabela: 'SEM_NF' })
    await u.selectOptions(screen.getByRole('combobox', { name: /Meio do saldo/ }), 'PIX')
    await enderecoDeEntrega(u)
    await waitFor(() => expect(screen.getByText('CEP não encontrado — confira os números.')).toBeTruthy())
    expect(botaoConfirmar().disabled).toBe(true)
    expect(falta()).toMatch(/CEP da entrega não encontrado/)
  })

  it('busca fora do ar NÃO trava: pede o endereço à mão', async () => {
    const { u } = montar({ tabela: 'SEM_NF' })
    await u.selectOptions(screen.getByRole('combobox', { name: /Meio do saldo/ }), 'PIX')
    await enderecoDeEntrega(u)
    expect(screen.getByText(/Preencha o endereço à mão/)).toBeTruthy()
    expect(botaoConfirmar().disabled).toBe(false)
  })
})

describe('🔴 digitação sem sentido', () => {
  it('"auahushsauhasuuhasua" na rua: aviso no campo ao sair dele e o botão não libera', async () => {
    const { u } = montar({ tabela: 'SEM_NF' })
    await u.selectOptions(screen.getByRole('combobox', { name: /Meio do saldo/ }), 'PIX')
    await enderecoDeEntrega(u)
    await u.clear(campo(/Rua/))
    await u.type(campo(/Rua/), 'auahushsauhasuuhasua')
    await u.tab()
    expect(campo(/Rua/).getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByText('Isso não parece um endereço de verdade — confira.')).toBeTruthy()
    expect(botaoConfirmar().disabled).toBe(true)
    expect(falta()).toMatch(/Confira a rua da entrega/)
  })

  it('símbolo e emoji nem entram no campo', async () => {
    const { u } = montar({ tabela: 'SEM_NF' })
    await u.click(screen.getByRole('radio', { name: 'Entregar no endereço' }))
    await u.type(campo(/Rua/), 'Rua* das @Palmeiras$')
    expect(campo(/Rua/).value).toBe('Rua das Palmeiras')
  })
})

describe('🔴 cadastro do cliente com papel', () => {
  it('CNPJ pede a inscrição estadual — ou a marca de que a empresa não tem', async () => {
    const { u } = montar()
    await u.selectOptions(screen.getByRole('combobox', { name: /Meio do saldo/ }), 'PIX')
    await enderecoDeEntrega(u)
    await u.type(campo(/CPF ou CNPJ/), '11222333000181')
    expect(campo(/CPF ou CNPJ/).value).toBe('11.222.333/0001-81')
    await u.type(campo(/Razão social/), 'Construtora Horizonte Ltda')
    expect(falta()).toMatch(/inscrição estadual/)
    await u.click(screen.getByRole('checkbox', { name: 'A empresa não tem inscrição estadual' }))
    expect(campo(/Inscrição estadual/).disabled).toBe(true)
    expect(botaoConfirmar().disabled).toBe(false)
  })

  it('CPF com dígito errado não passa', async () => {
    const { u } = montar()
    await u.selectOptions(screen.getByRole('combobox', { name: /Meio do saldo/ }), 'PIX')
    await enderecoDeEntrega(u)
    await u.type(campo(/CPF ou CNPJ/), '11144477736')
    await u.type(campo(/Nome completo/), 'Maria da Silva')
    expect(falta()).toMatch(/CPF inválido/)
  })

  it('quem retira na fábrica: o endereço do cliente é pedido à parte', async () => {
    const { u, confirmar } = montar()
    await u.selectOptions(screen.getByRole('combobox', { name: /Meio do saldo/ }), 'PIX')
    await u.click(screen.getByRole('radio', { name: 'Cliente retira na fábrica' }))
    prazo()
    await cadastroPessoaFisica(u)
    expect(screen.queryByRole('checkbox', { name: 'O mesmo da entrega' })).toBeNull()
    expect(falta()).toMatch(/CEP do cliente/)
    await u.type(campo(/CEP/), '13970-000')
    await u.type(campo(/Rua/), 'Rua Sete')
    await u.type(campo(/Número/), '10')
    await u.type(campo(/Bairro/), 'Centro')
    await u.type(campo(/Cidade/), 'Itapira')
    await u.selectOptions(screen.getByRole('combobox', { name: 'UF' }), 'SP')
    expect(botaoConfirmar().disabled).toBe(false)
    await u.click(botaoConfirmar())
    expect(confirmar.mock.calls[0][0].cliente.endereco).toEqual({ cep: '13970-000', logradouro: 'Rua Sete', numero: '10', complemento: '', bairro: 'Centro', cidade: 'Itapira', uf: 'SP' })
  })
})

describe('🔴 prazo e campos obrigatórios', () => {
  it('a data prevista muda de nome com a entrega, não aceita data passada e trava sem ela', async () => {
    const { u } = montar({ tabela: 'SEM_NF' })
    await u.selectOptions(screen.getByRole('combobox', { name: /Meio do saldo/ }), 'PIX')
    expect(campoData().closest('label')?.textContent).toMatch(/^Data prevista\*?$/)
    await u.click(screen.getByRole('radio', { name: 'Cliente retira na fábrica' }))
    expect(campoData().closest('label')?.textContent).toMatch(/Data prevista de retirada/)
    expect(campoData().min).toBe(hojeSP())
    prazo('2020-01-01')
    expect(falta()).toMatch(/antes de hoje/)
    expect(botaoConfirmar().disabled).toBe(true)
    prazo()
    expect(botaoConfirmar().disabled).toBe(false)
    await u.click(screen.getByRole('radio', { name: 'Entregar no endereço' }))
    expect(campoData().closest('label')?.textContent).toMatch(/Data prevista de entrega/)
  })

  it('* em todo campo obrigatório, e nenhum nos opcionais', async () => {
    // Rodrigo, 15/09/2026: "colocar um * em campos obrigatórios".
    const { u } = montar()
    await u.click(screen.getByRole('radio', { name: 'Entregar no endereço' }))
    const temAsterisco = (el: Element | null) => Boolean(el?.closest('label')?.querySelector('[aria-hidden="true"]')?.textContent === '*')
    for (const nome of [/Meio do saldo/, /Rua/, /Número/, /Bairro/, /Cidade/, /Ponto de referência/, /CPF ou CNPJ/, /Nome completo/, /^CEP/]) {
      const el = screen.queryByRole('textbox', { name: nome }) ?? screen.getByRole('combobox', { name: nome })
      expect(temAsterisco(el), String(nome)).toBe(true)
      expect(el.getAttribute('aria-required'), String(nome)).toBe('true')
    }
    expect(temAsterisco(screen.getByRole('combobox', { name: 'UF' }))).toBe(true)
    expect(temAsterisco(campoData())).toBe(true)
    for (const nome of [/Complemento/, /E-mail/, /Combinado do pagamento/]) {
      const el = screen.getByRole('textbox', { name: nome })
      expect(temAsterisco(el), String(nome)).toBe(false)
      expect(el.closest('label')?.textContent, String(nome)).toMatch(/opcional/)
    }
    expect(screen.getByText(/são obrigatórios/).textContent).toBe('Campos com * são obrigatórios.')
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

describe('o que o sistema já conhece', () => {
  it('endereço e cadastro vêm preenchidos para confirmar, com a entrega marcada', async () => {
    dadosConhecidos.mockResolvedValueOnce({
      retira: false,
      dataPrevista: EM_10_DIAS,
      endereco: { cep: '13970000', logradouro: 'Av. Brasil', numero: '9', complemento: '', bairro: 'Centro', cidade: 'Itapira', uf: 'SP', referencia: '' },
      cliente: { nome: 'Construtora Horizonte Ltda', documento: '11222333000181', inscricaoEstadual: '110042490114', semInscricaoEstadual: false, email: '', endereco: null },
    })
    montar()
    await waitFor(() => expect((screen.getByRole('radio', { name: 'Entregar no endereço' }) as HTMLElement).getAttribute('aria-checked')).toBe('true'))
    expect(campo(/Rua/).value).toBe('Av. Brasil')
    expect(campoData().value).toBe(EM_10_DIAS)
    expect(campo(/CPF ou CNPJ/).value).toBe('11.222.333/0001-81')
    expect(campo(/Razão social/).value).toBe('Construtora Horizonte Ltda')
    expect(campo(/Inscrição estadual/).value).toBe('110042490114')
    expect(dadosConhecidos).toHaveBeenCalledWith('neg-1')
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
