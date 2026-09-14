// A CONDIÇÃO DE CARTÃO DENTRO DO ORÇAMENTO, USADA DE VERDADE.
//
// 🔴 Rodrigo, 31/08/2026: "se dentro do orçamento for selecionado que vai ser no
// cartão de crédito, aí aumenta, pergunta em quantas vezes vai ser, se vai ter
// uma entrada ou não vai ter entrada, e daí calcula também as taxas."
//
// Estes testes andam o fluxo do jeito que a vendedora anda: marca o cartão,
// decide a entrada, escolhe as vezes — e no fim se pergunta o que a marcação
// REALMENTE mostra, incluindo o que vai subir no formulário.

import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CondicaoCartaoOrcamento } from './condicao-cartao-orcamento'
import type { TabelaPreco } from '@/domain/tabela-preco'

// A action é server-side; aqui só interessa a tela e o que ela prepara.
vi.mock('@/app/painel/crm/actions', () => ({ salvarCondicaoCartao: vi.fn() }))

afterEach(cleanup)

function montar(props?: {
  total?: number
  parcelas?: number | null
  entrada?: number | null
  tabela?: TabelaPreco
  entradaPctPadrao?: number
}) {
  render(
    <CondicaoCartaoOrcamento
      negocioId="neg-1"
      total={props?.total ?? 10_000}
      tabela={props?.tabela ?? 'COM_NF'}
      inicial={{ parcelas: props?.parcelas ?? null, entrada: props?.entrada ?? null }}
      entradaPctPadrao={props?.entradaPctPadrao}
    />,
  )
}

const lido = () => (document.body.textContent ?? '').replace(/\s+/g, ' ')
const caixa = (nome: RegExp) => screen.getByRole('checkbox', { name: nome })
const oculto = (nome: string) => document.querySelector<HTMLInputElement>(`input[name="${nome}"]`)!

describe('o orçamento pergunta se é cartão antes de qualquer conta', () => {
  it('fechado, não mostra conta nenhuma', () => {
    montar()
    expect(lido()).toMatch(/não é no cartão/)
    expect(lido()).not.toMatch(/Juro do parcelamento/)
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('🔴 marcar o cartão traz a sugestão de 30% de entrada', async () => {
    // 30% é a regra da casa desde 14/09/2026 (era 40%).
    const u = userEvent.setup()
    montar({ total: 10_000 })
    await u.click(caixa(/vai ser paga no cartão/i))

    expect((caixa(/entrada em PIX/i) as HTMLInputElement).checked).toBe(true)
    expect((screen.getByRole('spinbutton') as HTMLInputElement).value).toBe('3000.00')
    expect(lido()).toMatch(/Entrada da proposta: 30% = R\$ 3\.000,00/)
  })

  it('🔴 a entrada que a vendedora ajustou na proposta é a sugestão ao ligar o cartão', async () => {
    // Proposta com 50% (`entradaDaProposta`): ligar o cartão não pode voltar
    // calado para os 30% da casa e mudar o que já foi dito ao cliente.
    const u = userEvent.setup()
    montar({ total: 10_000, entradaPctPadrao: 50 })
    await u.click(caixa(/vai ser paga no cartão/i))

    expect((screen.getByRole('spinbutton') as HTMLInputElement).value).toBe('5000.00')
    expect(lido()).toMatch(/Entrada da proposta: 50% = R\$ 5\.000,00/)
    expect(lido()).not.toMatch(/30% = R\$ 3\.000,00/)
  })

  it('🔴 "se vai ter entrada ou não" é PERGUNTA — dá para tirar a entrada', async () => {
    const u = userEvent.setup()
    montar({ total: 10_000 })
    await u.click(caixa(/vai ser paga no cartão/i))
    await u.click(caixa(/entrada em PIX/i))

    expect(lido()).toMatch(/Sem entrada: o valor inteiro vai no link/)
    expect(screen.queryByRole('spinbutton')).toBeNull()
  })
})

describe('🔴 sem entrada, o juro incide sobre a venda inteira', () => {
  it('o saldo no link é o total, e o cliente paga mais que ele', async () => {
    const u = userEvent.setup()
    montar({ total: 10_000 })
    await u.click(caixa(/vai ser paga no cartão/i))
    await u.click(caixa(/entrada em PIX/i))
    await u.selectOptions(screen.getByRole('combobox'), '3')

    const t = lido()
    expect(t).toMatch(/Saldo do produto.*R\$ 10\.000,00/)
    expect(t).toMatch(/Juro do parcelamento \(5,10%\).*\+ R\$ 510,00/)
    expect(t).toMatch(/Total do cliente.*R\$ 10\.510,00/)
  })

  it('com entrada de 30%, o juro cai — porque a base é menor', async () => {
    const u = userEvent.setup()
    montar({ total: 10_000 })
    await u.click(caixa(/vai ser paga no cartão/i))
    await u.selectOptions(screen.getByRole('combobox'), '3')

    const t = lido()
    expect(t).toMatch(/Juro do parcelamento \(5,10%\).*\+ R\$ 357,00/)
    expect(t).toMatch(/Total do cliente.*R\$ 10\.357,00/)
  })
})

describe('🔴 o que sobe para o servidor são as ESCOLHAS, não o dinheiro calculado', () => {
  it('os campos ocultos levam só parcelamento e entrada', async () => {
    const u = userEvent.setup()
    montar({ total: 10_000 })
    await u.click(caixa(/vai ser paga no cartão/i))
    await u.selectOptions(screen.getByRole('combobox'), '6')

    expect(oculto('no_cartao').value).toBe('1')
    expect(oculto('cartao_parcelas').value).toBe('6')
    expect(oculto('entrada_valor').value).toBe('3000')
    // 🔴 Juro, saldo no link e retenção NÃO viajam pela rede: o servidor os
    // recalcula da tabela de juros, do CET da operadora e do total do pedido.
    expect(document.querySelector('input[name="cartao_acrescimo"]')).toBeNull()
    expect(document.querySelector('input[name="cartao_saldo_no_link"]')).toBeNull()
    expect(document.querySelector('input[name="total"]')).toBeNull()
  })

  it('desmarcar o cartão sobe no_cartao=0, que é o que limpa a condição', async () => {
    const u = userEvent.setup()
    montar({ total: 10_000, parcelas: 6, entrada: 3_000 })
    expect(oculto('no_cartao').value).toBe('1')
    await u.click(caixa(/vai ser paga no cartão/i))
    expect(oculto('no_cartao').value).toBe('0')
  })

  it('sem entrada marcada, sobe zero — e não o valor que estava digitado', async () => {
    const u = userEvent.setup()
    montar({ total: 10_000 })
    await u.click(caixa(/vai ser paga no cartão/i))
    expect(oculto('entrada_valor').value).toBe('3000')
    await u.click(caixa(/entrada em PIX/i))
    expect(oculto('entrada_valor').value).toBe('0')
  })
})

describe('a condição já gravada reabre como foi salva', () => {
  it('🔴 abre expandido, com o parcelamento e a entrada de antes', () => {
    montar({ total: 10_000, parcelas: 3, entrada: 3_000 })
    expect((caixa(/vai ser paga no cartão/i) as HTMLInputElement).checked).toBe(true)
    expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('3')
    expect((screen.getByRole('spinbutton') as HTMLInputElement).value).toBe('3000.00')
    expect(lido()).toMatch(/3x · cliente paga R\$ 10\.357,00/)
  })

  it('o resumo do cabeçalho mostra o que o cliente paga', () => {
    montar({ total: 10_000, parcelas: 12, entrada: 3_000 })
    expect(lido()).toMatch(/12x · cliente paga R\$ 11\.428,00/)
  })
})

describe('🔴 cartão é sempre com papel', () => {
  // Kaique, call de 18/08/2026: cartão "sempre vai ser quando é com papel".
  // Mostrar a conta num orçamento sem papel deixaria a vendedora dizer o valor
  // em 6x ao cliente antes de descobrir que a condição não vale.
  it('em orçamento sem papel, não oferece a condição — diz por quê e o que fazer', () => {
    montar({ tabela: 'SEM_NF' })
    expect(lido()).toMatch(/Cartão é sempre com papel/)
    expect(lido()).toMatch(/troque a tabela do orçamento para C\/ Papel/)
    expect(screen.queryByRole('checkbox', { name: /vai ser paga no cartão/i })).toBeNull()
    // Sem formulário, nada sobe para o servidor por esta tela.
    expect(document.querySelector('form')).toBeNull()
  })

  it('revenda é com papel — a condição aparece', () => {
    montar({ tabela: 'REVENDA' })
    expect(caixa(/vai ser paga no cartão/i)).toBeTruthy()
  })
})

describe('bordas', () => {
  it('🔴 entrada acima do total é recusada na cara, antes de salvar', async () => {
    const u = userEvent.setup()
    montar({ total: 10_000 })
    await u.click(caixa(/vai ser paga no cartão/i))
    const campo = screen.getByRole('spinbutton')
    await u.clear(campo)
    await u.type(campo, '12000')
    expect(lido()).toMatch(/A entrada não pode passar do total do orçamento/)
  })

  it('🔴 a lista tem as parcelas da tabela, de 3x a 12x — nem 1x, 2x ou 13x', async () => {
    const u = userEvent.setup()
    montar({ total: 10_000 })
    await u.click(caixa(/vai ser paga no cartão/i))
    const opcoes = Array.from(screen.getByRole('combobox').querySelectorAll('option'))
      .map((o) => o.value)
      .filter(Boolean)
      .map(Number)
    expect(opcoes).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
    expect(Math.max(...opcoes)).toBe(12)
  })

  it('marcado o cartão mas sem escolher as vezes, o resumo cobra a escolha', async () => {
    const u = userEvent.setup()
    montar({ total: 10_000 })
    await u.click(caixa(/vai ser paga no cartão/i))
    expect(lido()).toMatch(/falta escolher o parcelamento/)
  })
})
