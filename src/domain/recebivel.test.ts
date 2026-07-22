import { describe, it, expect } from 'vitest'
import { faixaAging, agingPedidos, totalVencido, dso, planoParcelas } from './recebivel'

describe('recebivel — aging', () => {
  it('faixa por atraso', () => {
    const hoje = '2026-07-22'
    expect(faixaAging('2026-08-01', hoje)).toBe('A_VENCER')
    expect(faixaAging('2026-07-22', hoje)).toBe('A_VENCER')
    expect(faixaAging('2026-07-01', hoje)).toBe('D1_30')
    expect(faixaAging('2026-06-01', hoje)).toBe('D31_60')
    expect(faixaAging('2026-04-01', hoje)).toBe('D90_MAIS')
    expect(faixaAging(null, hoje)).toBe('A_VENCER')
  })
  it('distribui saldo por faixa e ignora saldo ≤ 0', () => {
    const hoje = '2026-07-22'
    const aging = agingPedidos(
      [
        { vencimento: '2026-08-01', saldo: 1000 },
        { vencimento: '2026-07-01', saldo: 500 },
        { vencimento: '2026-06-01', saldo: 300 },
        { vencimento: '2026-07-10', saldo: 0 },
      ],
      hoje,
    )
    expect(aging.A_VENCER).toEqual({ n: 1, valor: 1000 })
    expect(aging.D1_30).toEqual({ n: 1, valor: 500 })
    expect(aging.D31_60).toEqual({ n: 1, valor: 300 })
    expect(totalVencido(aging)).toBe(800)
  })
})

describe('recebivel — DSO', () => {
  it('carteira ÷ recebido × dias', () => {
    expect(dso(30000, 30000, 30)).toBe(30)
    expect(dso(60000, 30000, 30)).toBe(60)
  })
  it('sem recebimento → null', () => {
    expect(dso(1000, 0, 30)).toBeNull()
  })
})

describe('recebivel — parcelas', () => {
  it('à vista = 1 parcela na data base', () => {
    const p = planoParcelas(1000, 'AVISTA', '2026-07-22')
    expect(p).toEqual([{ parcela: 1, vencimento: '2026-07-22', valor: 1000 }])
  })
  it('30/60/90 divide e fecha o total (centavos na última)', () => {
    const p = planoParcelas(1000, 'D30_60_90', '2026-07-22')
    expect(p.map((x) => x.vencimento)).toEqual(['2026-08-21', '2026-09-20', '2026-10-20'])
    expect(p.reduce((a, x) => a + x.valor, 0)).toBe(1000)
  })
  it('divisão não exata fecha certinho', () => {
    const p = planoParcelas(100, 'D30_60_90', '2026-07-22')
    expect(Math.round(p.reduce((a, x) => a + x.valor, 0) * 100) / 100).toBe(100)
    expect(p[2].valor).toBeCloseTo(33.34, 2)
  })
})
