import { describe, it, expect } from 'vitest'
import { intervaloMesAtual, pct, somar, contarPor } from './dashboard'

describe('intervaloMesAtual', () => {
  it('mês normal', () => {
    expect(intervaloMesAtual('2026-07-20')).toEqual({ inicio: '2026-07-01', proximo: '2026-08-01', rotulo: 'julho/2026' })
  })
  it('vira o ano em dezembro', () => {
    expect(intervaloMesAtual('2026-12-15')).toEqual({ inicio: '2026-12-01', proximo: '2027-01-01', rotulo: 'dezembro/2026' })
  })
  it('aceita ISO com hora', () => {
    expect(intervaloMesAtual('2026-02-28T10:00:00Z').inicio).toBe('2026-02-01')
  })
})

describe('pct', () => {
  it('calcula e arredonda a 1 casa', () => {
    expect(pct(1, 4)).toBe(25)
    expect(pct(1, 3)).toBe(33.3)
  })
  it('total zero → 0', () => {
    expect(pct(5, 0)).toBe(0)
  })
})

describe('somar', () => {
  it('soma number|string|null com segurança', () => {
    expect(somar([{ v: 10 }, { v: '5.5' }, { v: null }, { v: undefined }], (x) => x.v)).toBe(15.5)
  })
})

describe('contarPor', () => {
  it('agrupa contagem por chave', () => {
    expect(contarPor([{ s: 'A' }, { s: 'B' }, { s: 'A' }], (x) => x.s)).toEqual({ A: 2, B: 1 })
  })
})
