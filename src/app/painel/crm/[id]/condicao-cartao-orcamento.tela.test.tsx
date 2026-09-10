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

function montar(props?: { total?: number; parcelas?: number | null; entrada?: number | null; tabela?: TabelaPreco }) {
  render(
    <CondicaoCartaoOrcamento
      negocioId="neg-1"
      total={props?.total ?? 10_000}
      tabela={props?.tabela ?? 'COM_NF'}
      inicial={{ parcelas: props?.parcelas ?? null, entrada: props?.entrada ?? null }}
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

  it('🔴 marcar o cartão traz a sugestão de 40% de entrada', async () => {
    const u = userEvent.setup()
    montar({ total: 10_000 })
    await u.click(caixa(/vai ser paga no cartão/i))

    expect((caixa(/entrada em PIX/i) as HTMLInputElement).checked).toBe(true)
    expect((screen.getByRole('spinbutton') as HTMLInputElement).value).toBe('4000.00')
    expect(lido()).toMatch(/Sugestão da casa: 40% = R\$ 4\.000,00/)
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
    await u.selectOptions(screen.getByRole('combobox'), '5')

    const t = lido()
    expect(t).toMatch(/Saldo do produto.*R\$ 10\.000,00/)
    expect(t).toMatch(/Juro do parcelamento \(8,56%\).*\+ R\$ 856,00/)
    expect(t).toMatch(/Total do cliente.*R\$ 10\.856,00/)
  })

  it('com entrada de 40%, o juro cai — porque a base é menor', async () => {
    const u = userEvent.setup()
    montar({ total: 10_000 })
    await u.click(caixa(/vai ser paga no cartão/i))
    await u.selectOptions(screen.getByRole('combobox'), '5')

    const t = lido()
    expect(t).toMatch(/Juro do parcelamento \(8,56%\).*\+ R\$ 513,60/)
    expect(t).toMatch(/Total do cliente.*R\$ 10\.513,60/)
  })
})

describe('🔴 o que sobe para o servidor são as ESCOLHAS, não o dinheiro calculado', () => {
  it('os campos ocultos levam só parcelamento e entrada', async () => {
    const u = userEvent.setup()
    montar({ total: 10_000 })
    await u.click(caixa(/vai ser paga no cartão/i))
    await u.selectOptions(screen.getByRole('combobox'), '5')

    expect(oculto('no_cartao').value).toBe('1')
    expect(oculto('cartao_parcelas').value).toBe('5')
    expect(oculto('entrada_valor').value).toBe('4000')
    // 🔴 Juro, saldo no link e retenção NÃO viajam pela rede: o servidor os
    // recalcula da tabela da operadora e do total do pedido.
    expect(document.querySelector('input[name="cartao_acrescimo"]')).toBeNull()
    expect(document.querySelector('input[name="cartao_saldo_no_link"]')).toBeNull()
    expect(document.querySelector('input[name="total"]')).toBeNull()
  })

  it('desmarcar o cartão sobe no_cartao=0, que é o que limpa a condição', async () => {
    const u = userEvent.setup()
    montar({ total: 10_000, parcelas: 5, entrada: 4_000 })
    expect(oculto('no_cartao').value).toBe('1')
    await u.click(caixa(/vai ser paga no cartão/i))
    expect(oculto('no_cartao').value).toBe('0')
  })

  it('sem entrada marcada, sobe zero — e não o valor que estava digitado', async () => {
    const u = userEvent.setup()
    montar({ total: 10_000 })
    await u.click(caixa(/vai ser paga no cartão/i))
    expect(oculto('entrada_valor').value).toBe('4000')
    await u.click(caixa(/entrada em PIX/i))
    expect(oculto('entrada_valor').value).toBe('0')
  })
})

describe('a condição já gravada reabre como foi salva', () => {
  it('🔴 abre expandido, com o parcelamento e a entrada de antes', () => {
    montar({ total: 10_000, parcelas: 3, entrada: 4_000 })
    expect((caixa(/vai ser paga no cartão/i) as HTMLInputElement).checked).toBe(true)
    expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('3')
    expect((screen.getByRole('spinbutton') as HTMLInputElement).value).toBe('4000.00')
    expect(lido()).toMatch(/3x · cliente paga R\$ 10\.405,60/)
  })

  it('o resumo do cabeçalho mostra o que o cliente paga', () => {
    montar({ total: 10_000, parcelas: 5, entrada: 4_000 })
    expect(lido()).toMatch(/5x · cliente paga R\$ 10\.513,60/)
  })
})

describe('🔴 cartão é sempre com papel', () => {
  // Kaique, call de 18/08/2026: cartão "sempre vai ser quando é com papel".
  // Mostrar a conta num orçamento sem papel deixaria a vendedora dizer o valor
  // em 5x ao cliente antes de descobrir que a condição não vale.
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

  it('🔴 a lista para em 5x — a Toledo não vende acima disso', async () => {
    const u = userEvent.setup()
    montar({ total: 10_000 })
    await u.click(caixa(/vai ser paga no cartão/i))
    const opcoes = Array.from(screen.getByRole('combobox').querySelectorAll('option'))
      .map((o) => o.value)
      .filter(Boolean)
      .map(Number)
    expect(Math.max(...opcoes)).toBe(5)
  })

  it('marcado o cartão mas sem escolher as vezes, o resumo cobra a escolha', async () => {
    const u = userEvent.setup()
    montar({ total: 10_000 })
    await u.click(caixa(/vai ser paga no cartão/i))
    expect(lido()).toMatch(/falta escolher o parcelamento/)
  })
})
