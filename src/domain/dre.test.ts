import { describe, it, expect } from 'vitest'
import { montarDRE } from './dre'

describe('dre', () => {
  it('monta o resultado com margens', () => {
    const dre = montarDRE({ receitaProdutos: 100000, receitaFrete: 0, deducoes: 10000, cmv: 45000, despOperacional: 20000, despFinanceira: 2000 })
    expect(dre.receitaLiquida).toBe(90000)
    expect(dre.margemBruta).toBe(45000) // 90k - 45k CMV
    expect(dre.margemBrutaPct).toBe(50) // sobre receita líquida
    expect(dre.despTotal).toBe(22000)
    expect(dre.resultado).toBe(23000) // 45k - 22k
    expect(dre.margemLiquidaPct).toBe(23) // sobre receita bruta
  })
  it('sem receita → percentuais 0 (sem divisão por zero)', () => {
    const dre = montarDRE({ receitaProdutos: 0, receitaFrete: 0, deducoes: 0, cmv: 0, despOperacional: 500, despFinanceira: 0 })
    expect(dre.margemBrutaPct).toBe(0)
    expect(dre.margemLiquidaPct).toBe(0)
    expect(dre.resultado).toBe(-500)
  })
  it('resultado negativo (prejuízo)', () => {
    const dre = montarDRE({ receitaProdutos: 10000, receitaFrete: 0, deducoes: 0, cmv: 8000, despOperacional: 5000, despFinanceira: 0 })
    expect(dre.resultado).toBe(-3000)
  })
})

describe('frete entra na receita, mas em linha própria (Rodrigo, 31/07)', () => {
  it('soma na receita bruta sem sumir dentro da telha', () => {
    const dre = montarDRE({ receitaProdutos: 10000, receitaFrete: 500, deducoes: 0, cmv: 0, despOperacional: 0, despFinanceira: 0 })
    expect(dre.receitaProdutos).toBe(10000)
    expect(dre.receitaFrete).toBe(500)
    expect(dre.receitaBruta).toBe(10500)
  })

  it('sem frete, a receita bruta é só o produto', () => {
    const dre = montarDRE({ receitaProdutos: 10000, receitaFrete: 0, deducoes: 0, cmv: 0, despOperacional: 0, despFinanceira: 0 })
    expect(dre.receitaBruta).toBe(10000)
  })

  it('a margem do produto NÃO é inflada pelo frete — CMV/Receita continua sobre a bruta', () => {
    // 10.000 de telha + 5.000 de frete, CMV 5.000: a margem bruta considera as duas
    // receitas, mas quem lê vê separado quanto veio de cada uma.
    const dre = montarDRE({ receitaProdutos: 10000, receitaFrete: 5000, deducoes: 0, cmv: 5000, despOperacional: 0, despFinanceira: 0 })
    expect(dre.receitaBruta).toBe(15000)
    expect(dre.margemBruta).toBe(10000)
  })
})
