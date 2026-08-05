import { describe, it, expect } from 'vitest'
import { dataDeCompetencia, noPeriodo } from './competencia'

const JULHO_INI = new Date('2026-07-01T00:00:00-03:00').getTime()
const AGOSTO_INI = new Date('2026-08-01T00:00:00-03:00').getTime()
const SETEMBRO_INI = new Date('2026-09-01T00:00:00-03:00').getTime()

describe('em que mês a venda conta', () => {
  it('🔴 orçamento de julho vendido em agosto conta em AGOSTO', () => {
    // Era o bug: `vendido_em` fica nulo no fluxo normal, então caía em
    // `criado_em` e a venda entrava no mês do ORÇAMENTO.
    const p = { vendido_em: null, liberado_em: '2026-08-03T14:00:00-03:00', criado_em: '2026-07-28T09:00:00-03:00' }
    expect(noPeriodo(p, AGOSTO_INI, SETEMBRO_INI)).toBe(true)
    expect(noPeriodo(p, JULHO_INI, AGOSTO_INI)).toBe(false)
  })

  it('a data explícita do ERP manda quando existe', () => {
    const p = { vendido_em: '2026-07-15T10:00:00-03:00', liberado_em: '2026-08-03T14:00:00-03:00', criado_em: '2026-06-01T10:00:00-03:00' }
    expect(dataDeCompetencia(p)).toBe('2026-07-15T10:00:00-03:00')
    expect(noPeriodo(p, JULHO_INI, AGOSTO_INI)).toBe(true)
  })

  it('sem venda nem liberação, cai na criação — melhor que sumir do relatório', () => {
    const p = { vendido_em: null, liberado_em: null, criado_em: '2026-08-10T10:00:00-03:00' }
    expect(noPeriodo(p, AGOSTO_INI, SETEMBRO_INI)).toBe(true)
  })

  it('sem data nenhuma fica FORA do mês, nunca dentro do errado', () => {
    expect(dataDeCompetencia({})).toBeNull()
    expect(noPeriodo({}, AGOSTO_INI, SETEMBRO_INI)).toBe(false)
  })

  it('data inválida não vira NaN dentro do filtro', () => {
    expect(noPeriodo({ criado_em: 'banana' }, AGOSTO_INI, SETEMBRO_INI)).toBe(false)
  })

  it('a virada do mês não conta duas vezes', () => {
    // Fim exclusivo: o instante que abre agosto pertence só a agosto.
    const p = { liberado_em: '2026-08-01T00:00:00-03:00' }
    expect(noPeriodo(p, JULHO_INI, AGOSTO_INI)).toBe(false)
    expect(noPeriodo(p, AGOSTO_INI, SETEMBRO_INI)).toBe(true)
  })
})
