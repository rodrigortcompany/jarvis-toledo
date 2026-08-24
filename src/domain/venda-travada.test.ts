import { describe, it, expect } from 'vitest'
import { vendaTravada, motivoDaTrava } from './venda-travada'

describe('vendaTravada', () => {
  it('🔴 liberado = trancado — o que foi vendido não muda mais', () => {
    expect(vendaTravada({ numero: 10076, liberado_em: '2026-08-19T20:05:41.216+00:00' })).toBe(true)
  })

  it('orçamento ainda não liberado continua editável — é o trabalho da vendedora', () => {
    expect(vendaTravada({ numero: 10080, liberado_em: null })).toBe(false)
  })

  it('negócio sem documento nenhum não trava', () => {
    expect(vendaTravada(null)).toBe(false)
    expect(vendaTravada(undefined)).toBe(false)
  })

  it('🔴 string vazia não é liberação — não pode virar `true` por acidente', () => {
    expect(vendaTravada({ numero: 1, liberado_em: '' })).toBe(false)
  })
})

describe('motivoDaTrava', () => {
  it('diz o número do pedido, para a pessoa saber o que aconteceu com a venda', () => {
    expect(motivoDaTrava({ numero: 10076, liberado_em: '2026-08-19T20:05:41.216+00:00' })).toContain('pedido 10076')
  })

  it('sem número, ainda explica — nunca fica só "não pode"', () => {
    const m = motivoDaTrava({ numero: null, liberado_em: '2026-08-19T20:05:41.216+00:00' })
    expect(m).toContain('não muda mais')
    expect(m).not.toContain('null')
  })

  it('quem pode mexer não recebe recado nenhum', () => {
    expect(motivoDaTrava({ numero: 10080, liberado_em: null })).toBeNull()
    expect(motivoDaTrava(null)).toBeNull()
  })

  it('concorda com vendaTravada em todo caso', () => {
    for (const doc of [null, { numero: 1, liberado_em: null }, { numero: 1, liberado_em: '' }, { numero: 1, liberado_em: 'x' }]) {
      expect(motivoDaTrava(doc) !== null).toBe(vendaTravada(doc))
    }
  })
})
