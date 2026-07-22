import { describe, it, expect } from 'vitest'
import {
  shiftMes,
  mesesSequencia,
  resumoMensal,
  bucketPorMes,
  projetarSaldo,
  menorSaldo,
  runwayMeses,
  queimaMedia,
} from './fluxo-caixa'

describe('fluxo-caixa — meses', () => {
  it('shiftMes atravessa o ano', () => {
    expect(shiftMes('2026-07', 1)).toBe('2026-08')
    expect(shiftMes('2026-12', 1)).toBe('2027-01')
    expect(shiftMes('2026-01', -1)).toBe('2025-12')
    expect(shiftMes('2026-07', -5)).toBe('2026-02')
  })
  it('mesesSequencia gera n meses', () => {
    expect(mesesSequencia('2026-11', 3)).toEqual(['2026-11', '2026-12', '2027-01'])
  })
})

describe('fluxo-caixa — resumo e projeção', () => {
  it('resumoMensal consolida por mês', () => {
    const r = resumoMensal(
      [{ data: '2026-07-05', valor: 1000 }, { data: '2026-07-20', valor: 500 }],
      [{ data: '2026-07-10', valor: 300 }, { data: '2026-08-01', valor: 200 }],
      ['2026-07', '2026-08'],
    )
    expect(r[0]).toEqual({ mes: '2026-07', entradas: 1500, saidas: 300, liquido: 1200 })
    expect(r[1]).toEqual({ mes: '2026-08', entradas: 0, saidas: 200, liquido: -200 })
  })
  it('bucketPorMes joga vencido no 1º mês e ignora além do horizonte', () => {
    const meses = ['2026-08', '2026-09', '2026-10']
    const m = bucketPorMes(
      [
        { vencimento: '2026-06-01', valor: 100 }, // vencido → 2026-08
        { vencimento: '2026-09-15', valor: 200 },
        { vencimento: '2027-01-01', valor: 999 }, // além → ignora
        { vencimento: null, valor: 50 }, // sem data → ignora
      ],
      meses,
    )
    expect(m.get('2026-08')).toBe(100)
    expect(m.get('2026-09')).toBe(200)
    expect(m.has('2026-10')).toBe(false)
  })
  it('projetarSaldo acumula e menorSaldo acha o aperto', () => {
    const proj = projetarSaldo(1000, [
      { mes: '2026-08', entradas: 500, saidas: 800, liquido: -300 },
      { mes: '2026-09', entradas: 200, saidas: 900, liquido: -700 },
      { mes: '2026-10', entradas: 1000, saidas: 400, liquido: 600 },
    ])
    expect(proj.map((p) => p.saldoFim)).toEqual([700, 0, 600])
    expect(menorSaldo(proj)).toEqual({ mes: '2026-09', saldo: 0 })
  })
})

describe('fluxo-caixa — runway', () => {
  it('runway = saldo ÷ queima', () => {
    expect(runwayMeses(10000, 2500)).toBe(4)
  })
  it('sem queima → null (fôlego indefinido)', () => {
    expect(runwayMeses(10000, 0)).toBeNull()
  })
  it('caixa já negativo → runway 0 (nunca meses negativos)', () => {
    expect(runwayMeses(-5000, 2500)).toBe(0)
  })
  it('queimaMedia só conta quando sai mais do que entra', () => {
    expect(queimaMedia([{ mes: 'a', entradas: 100, saidas: 400, liquido: -300 }])).toBe(300)
    expect(queimaMedia([{ mes: 'a', entradas: 400, saidas: 100, liquido: 300 }])).toBe(0)
  })
  it('queimaMedia ignora meses zerados na média (não dilui)', () => {
    expect(
      queimaMedia([
        { mes: 'a', entradas: 100, saidas: 400, liquido: -300 },
        { mes: 'b', entradas: 0, saidas: 0, liquido: 0 },
        { mes: 'c', entradas: 0, saidas: 0, liquido: 0 },
      ]),
    ).toBe(300)
  })
})
