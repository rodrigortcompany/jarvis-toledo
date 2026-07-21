import { describe, it, expect } from 'vitest'
import { subtotalProdutoCRM, somaSubtotais } from './crm'

describe('produtos do negócio — valor estimado', () => {
  it('subtotal = m² × preço × (1 − desconto%)', () => {
    expect(subtotalProdutoCRM(100, 50, 0)).toBe(5000)
    expect(subtotalProdutoCRM(100, 50, 10)).toBe(4500)
    expect(subtotalProdutoCRM(12.5, 48, 0)).toBe(600)
  })

  it('trata nulos e valores fora da faixa com segurança', () => {
    expect(subtotalProdutoCRM(100, null, 0)).toBe(0)
    expect(subtotalProdutoCRM(-5, 50, 0)).toBe(0)
    expect(subtotalProdutoCRM(100, -50, 0)).toBe(0)
    expect(subtotalProdutoCRM(100, 50, 150)).toBe(0)
    expect(subtotalProdutoCRM(100, 50, -20)).toBe(5000)
  })

  it('soma subtotais arredondando a 2 casas', () => {
    expect(somaSubtotais([100.1, 200.2, 0])).toBe(300.3)
    expect(somaSubtotais([])).toBe(0)
    expect(somaSubtotais([1000, 2500.55])).toBe(3500.55)
  })
})
