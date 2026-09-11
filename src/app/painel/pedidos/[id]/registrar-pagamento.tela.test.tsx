// O REGISTRO DE PAGAMENTO DO PEDIDO, RENDERIZADO.
//
// 🔴 POR QUE EXISTE (Rodrigo, 11/09/2026, ORC 10003): "pagamento cartão, parece
// que nada acontece". O campo Valor estava VAZIO — o "13377.84" que aparecia
// nele era o placeholder, o saldo exato, e parecia valor preenchido. O
// `required` barrava o envio no navegador com um balão que some em segundos, e
// nada chegava ao servidor: zero pagamento, zero auditoria, zero log.
//
// Na sequência: "mas cadê as x do cartão?" — o ORC 10003 era S/ Papel, e o
// formulário deixava escolher Cartão mesmo assim.

import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import RegistrarPagamento from './registrar-pagamento'

afterEach(cleanup)

interface OpcoesCartao {
  permitido: boolean
  combinado: boolean
  negocioHref: string | null
}

/** Pedido avulso, sem negócio: não há tabela a conferir nem orçamento a apontar. */
const SEM_NEGOCIO: OpcoesCartao = { permitido: true, combinado: false, negocioHref: null }

function montar(saldo: number, cartao: OpcoesCartao = SEM_NEGOCIO) {
  render(<RegistrarPagamento pedidoId="ped-1" saldo={saldo} action={vi.fn()} contas={[]} cartao={cartao} />)
  return document.querySelector<HTMLInputElement>('input[name="valor"]')!
}

const lido = () => (document.body.textContent ?? '').replace(/\s+/g, ' ')
const opcaoCartao = () =>
  Array.from(document.querySelectorAll<HTMLOptionElement>('select[name="forma"] option')).find((o) => o.value === 'CARTAO')!

describe('🔴 o campo Valor não pode parecer preenchido', () => {
  it('o placeholder não é o saldo — senão o campo vazio parece digitado', () => {
    const valor = montar(13_377.84)
    expect(valor.placeholder).not.toContain('13377')
    expect(valor.placeholder).not.toContain('13.377')
  })

  it('o saldo continua à vista, como referência, embaixo do campo', () => {
    montar(13_377.84)
    expect(lido()).toMatch(/Saldo a receber: R\$ 13\.377,84/)
  })

  it('o campo nasce VAZIO e obrigatório — pagamento é fato, não se pré-preenche', () => {
    const valor = montar(13_377.84)
    expect(valor.value).toBe('')
    expect(valor.required).toBe(true)
  })

  it('sem saldo, não anuncia saldo', () => {
    montar(0)
    expect(lido()).not.toMatch(/Saldo a receber/)
  })
})

describe('🔴 cartão é sempre com papel — também no pagamento', () => {
  it('em venda S/ Papel, Cartão aparece desabilitado e o formulário diz a regra', () => {
    montar(13_377.84, { permitido: false, combinado: false, negocioHref: '/painel/crm/neg-1' })
    expect(opcaoCartao().disabled).toBe(true)
    expect(opcaoCartao().textContent).toBe('Cartão — só com papel')
    expect(lido()).toMatch(/Cartão é sempre com papel/)
  })

  it('em venda C/ Papel sem parcelamento combinado, aponta para o orçamento', () => {
    montar(13_377.84, { permitido: true, combinado: false, negocioHref: '/painel/crm/neg-1' })
    expect(opcaoCartao().disabled).toBe(false)
    expect(lido()).toMatch(/as vezes e o juro se combinam no orçamento/i)
    const link = screen.getByRole('link', { name: /abrir o negócio/i })
    expect(link.getAttribute('href')).toBe('/painel/crm/neg-1')
  })

  it('com o parcelamento já combinado, não repete o aviso — a página mostra as vezes', () => {
    montar(13_377.84, { permitido: true, combinado: true, negocioHref: '/painel/crm/neg-1' })
    expect(lido()).not.toMatch(/se combinam no orçamento/i)
  })

  it('pedido avulso, sem negócio, não tem tabela a conferir: Cartão fica livre e sem aviso', () => {
    montar(13_377.84)
    expect(opcaoCartao().disabled).toBe(false)
    expect(lido()).not.toMatch(/sempre com papel|se combinam no orçamento/i)
  })
})
