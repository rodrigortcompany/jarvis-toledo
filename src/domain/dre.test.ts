import { describe, it, expect } from 'vitest'
import { montarDRE } from './dre'

describe('dre', () => {
  it('monta o resultado com margens', () => {
    const dre = montarDRE({ receitaBruta: 100000, deducoes: 10000, cmv: 45000, despOperacional: 20000, despFinanceira: 2000 })
    expect(dre.receitaLiquida).toBe(90000)
    expect(dre.margemBruta).toBe(45000) // 90k - 45k CMV
    expect(dre.margemBrutaPct).toBe(50) // sobre receita líquida
    expect(dre.despTotal).toBe(22000)
    expect(dre.resultado).toBe(23000) // 45k - 22k
    expect(dre.margemLiquidaPct).toBe(23) // sobre receita bruta
  })
  it('sem receita → percentuais 0 (sem divisão por zero)', () => {
    const dre = montarDRE({ receitaBruta: 0, deducoes: 0, cmv: 0, despOperacional: 500, despFinanceira: 0 })
    expect(dre.margemBrutaPct).toBe(0)
    expect(dre.margemLiquidaPct).toBe(0)
    expect(dre.resultado).toBe(-500)
  })
  it('resultado negativo (prejuízo)', () => {
    const dre = montarDRE({ receitaBruta: 10000, deducoes: 0, cmv: 8000, despOperacional: 5000, despFinanceira: 0 })
    expect(dre.resultado).toBe(-3000)
  })
})
