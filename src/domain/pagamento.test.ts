import { describe, it, expect } from 'vitest'
import { somaPagamentos, statusPagamento, percentualPago, saldoAReceber } from './pagamento'

describe('pagamento do pedido', () => {
  it('soma pagamentos com 2 casas', () => {
    expect(somaPagamentos([{ valor: 100.1 }, { valor: 200.2 }])).toBe(300.3)
    expect(somaPagamentos([])).toBe(0)
  })

  it('deriva o status a partir do pago vs total', () => {
    expect(statusPagamento(0, 1000)).toBe('PENDENTE')
    expect(statusPagamento(400, 1000)).toBe('PARCIAL')
    expect(statusPagamento(1000, 1000)).toBe('PAGO')
    expect(statusPagamento(999.999, 1000)).toBe('PAGO') // tolerância
  })

  it('percentual e saldo', () => {
    expect(percentualPago(250, 1000)).toBe(25)
    expect(percentualPago(1200, 1000)).toBe(100) // trava em 100
    expect(saldoAReceber(300, 1000)).toBe(700)
    expect(saldoAReceber(1000, 1000)).toBe(0)
    expect(saldoAReceber(1200, 1000)).toBe(0) // nunca negativo
  })
})
