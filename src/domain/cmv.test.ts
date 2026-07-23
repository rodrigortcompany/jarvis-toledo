import { describe, it, expect } from 'vitest'
import { valorConsumo, cmvTotal, linhasSemCusto, custoPorM2 } from './cmv'

describe('cmv', () => {
  it('valor da linha = qtd × custo; sem custo = 0', () => {
    expect(valorConsumo({ qtd: 10, custoUnit: 6.29 })).toBe(62.9)
    expect(valorConsumo({ qtd: 10, custoUnit: null })).toBe(0)
    expect(valorConsumo({ qtd: 10, custoUnit: NaN })).toBe(0)
  })
  it('CMV total soma as linhas', () => {
    expect(
      cmvTotal([
        { qtd: 100, custoUnit: 6.29 }, // 629
        { qtd: 5, custoUnit: 23.3 }, // 116.5
        { qtd: 2, custoUnit: null }, // 0
      ]),
    ).toBe(745.5)
  })
  it('conta linhas sem custo', () => {
    expect(linhasSemCusto([{ qtd: 1, custoUnit: 5 }, { qtd: 1, custoUnit: null }, { qtd: 1, custoUnit: null }])).toBe(2)
  })
  it('custo por m² (guarda divisão por zero)', () => {
    expect(custoPorM2(1000, 40)).toBe(25)
    expect(custoPorM2(1000, 0)).toBeNull()
  })
})
