// O REGISTRO DE PAGAMENTO DO PEDIDO, RENDERIZADO.
//
// 🔴 POR QUE EXISTE (Rodrigo, 11/09/2026, ORC 10003): "pagamento cartão, parece
// que nada acontece". O campo Valor estava VAZIO — o "13377.84" que aparecia
// nele era o placeholder, o saldo exato, e parecia valor preenchido. O
// `required` barrava o envio no navegador com um balão que some em segundos, e
// nada chegava ao servidor: zero pagamento, zero auditoria, zero log.

import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import RegistrarPagamento from './registrar-pagamento'

afterEach(cleanup)

function montar(saldo: number) {
  render(<RegistrarPagamento pedidoId="ped-1" saldo={saldo} action={vi.fn()} contas={[]} />)
  return document.querySelector<HTMLInputElement>('input[name="valor"]')!
}

const lido = () => (document.body.textContent ?? '').replace(/\s+/g, ' ')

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
