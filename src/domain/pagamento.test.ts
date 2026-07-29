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

// ── Reforço (verificação de cálculos, 29/07) ────────────────────────────────
// 4 funções e 3 casos era pouco pro módulo que decide se o cliente deve algo.
describe('bordas do dinheiro', () => {
  it('quita com meio centavo de tolerância (arredondamento de tela não trava venda)', () => {
    expect(statusPagamento(99.995, 100)).toBe('PAGO')
    expect(statusPagamento(99.99, 100)).toBe('PARCIAL')
  })

  it('pagar a mais não vira status estranho nem saldo negativo', () => {
    expect(statusPagamento(150, 100)).toBe('PAGO')
    expect(saldoAReceber(150, 100)).toBe(0)
  })

  it('total ZERO nunca fica PAGO — é o pedido sem preço, que trava de propósito', () => {
    expect(statusPagamento(2000, 0)).toBe('PARCIAL')
    expect(statusPagamento(0, 0)).toBe('PENDENTE')
  })

  it('NUNCA mostra 100% com saldo em aberto', () => {
    // 99,99 de 100 arredondava pra "100%" ao lado de "saldo R$ 0,01"
    expect(percentualPago(99.99, 100)).toBe(99.9)
    expect(saldoAReceber(99.99, 100)).toBe(0.01)
    expect(statusPagamento(99.99, 100)).toBe('PARCIAL')
    // e quem está PAGO chega a 100 de verdade
    expect(percentualPago(100, 100)).toBe(100)
    expect(percentualPago(99.995, 100)).toBe(100)
  })

  it('percentual fica entre 0 e 100 mesmo com entrada torta', () => {
    expect(percentualPago(-50, 100)).toBe(0)
    expect(percentualPago(1000, 100)).toBe(100)
  })

  it('soma de pagamentos ignora lixo em vez de virar NaN', () => {
    expect(somaPagamentos([{ valor: 10 }, { valor: Number.NaN }, { valor: 5.555 }])).toBe(15.56)
    expect(somaPagamentos([])).toBe(0)
  })

  it('muitos pagamentos pequenos fecham o total exato', () => {
    const cem = Array.from({ length: 100 }, () => ({ valor: 0.07 }))
    expect(somaPagamentos(cem)).toBe(7)
    expect(statusPagamento(somaPagamentos(cem), 7)).toBe('PAGO')
    expect(saldoAReceber(somaPagamentos(cem), 7)).toBe(0)
  })
})
