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
    // ⚠️ Este número MUDOU de 23 para 25,6 na auditoria de 05/08/2026, e a
    // mudança É a correção — não uma quebra. A margem líquida dividia pela
    // receita BRUTA (100k) enquanto a bruta dividia pela LÍQUIDA (90k): duas
    // bases na mesma tela. Imposto sobre venda não é receita da empresa, é
    // dinheiro de passagem; medir margem contra ele infla o denominador e
    // esconde a margem real.
    expect(dre.margemLiquidaPct).toBe(25.6) // 23.000 / 90.000, sobre receita LÍQUIDA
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

describe('as duas margens usam a MESMA base', () => {
  // 🔴 Auditoria de 05/08/2026: a bruta dividia pela receita líquida e a líquida
  // pela bruta. Com dedução zero o número sai igual — o erro só apareceria
  // quando o fiscal saísse do rascunho, e aí em cima de dinheiro de verdade.
  it('com dedução, a margem líquida é sobre a receita LÍQUIDA', () => {
    const d = montarDRE({
      receitaProdutos: 100_000,
      receitaFrete: 0,
      deducoes: 20_000, // 20% de imposto
      cmv: 50_000,
      despOperacional: 10_000,
      despFinanceira: 0,
    })
    expect(d.receitaLiquida).toBe(80_000)
    expect(d.margemBruta).toBe(30_000)
    expect(d.margemBrutaPct).toBe(37.5) // 30.000 / 80.000
    expect(d.resultado).toBe(20_000)
    // 20.000 / 80.000 = 25%. Sobre a bruta daria 20% — 5 pontos a menos.
    expect(d.margemLiquidaPct).toBe(25)
  })

  it('sem dedução as duas bases coincidem — por isso o erro ficou escondido', () => {
    const d = montarDRE({
      receitaProdutos: 100_000,
      receitaFrete: 0,
      deducoes: 0,
      cmv: 50_000,
      despOperacional: 10_000,
      despFinanceira: 0,
    })
    expect(d.receitaBruta).toBe(d.receitaLiquida)
    expect(d.margemLiquidaPct).toBe(40)
  })

  it('receita zero não vira divisão por zero', () => {
    const d = montarDRE({ receitaProdutos: 0, receitaFrete: 0, deducoes: 0, cmv: 0, despOperacional: 500, despFinanceira: 0 })
    expect(d.margemBrutaPct).toBe(0)
    expect(d.margemLiquidaPct).toBe(0)
    expect(d.resultado).toBe(-500)
  })
})
