import { describe, it, expect } from 'vitest'
import { normalizarDesconto, tetoEfetivo, validarDesconto } from './alcada'

const vendedora = (alcada_pct: number | null) => ({ alcada_pct, eh_admin: false })
const admin = { alcada_pct: 5, eh_admin: true }

describe('normalizarDesconto', () => {
  it('grampeia na faixa 0–100 (mantém o comportamento antigo)', () => {
    expect(normalizarDesconto(10)).toBe(10)
    expect(normalizarDesconto(-5)).toBe(0)
    expect(normalizarDesconto(150)).toBe(100)
  })

  it('valor inválido vira 0, nunca NaN', () => {
    expect(normalizarDesconto(undefined)).toBe(0)
    expect(normalizarDesconto(null)).toBe(0)
    expect(normalizarDesconto('abc')).toBe(0)
    expect(normalizarDesconto(NaN)).toBe(0)
  })

  it('aceita string numérica vinda de formulário', () => {
    expect(normalizarDesconto('7.5')).toBe(7.5)
  })
})

describe('tetoEfetivo', () => {
  it('alçada NÃO configurada = SEM limite (protege a operação atual)', () => {
    expect(tetoEfetivo(vendedora(null))).toBeNull()
  })

  it('admin nunca tem teto', () => {
    expect(tetoEfetivo(admin)).toBeNull()
  })

  it('alçada 0 configurada é um teto real, não "sem limite"', () => {
    expect(tetoEfetivo(vendedora(0))).toBe(0)
  })

  it('alçada fora da faixa é grampeada', () => {
    expect(tetoEfetivo(vendedora(-3))).toBe(0)
    expect(tetoEfetivo(vendedora(160))).toBe(100)
  })
})

describe('validarDesconto', () => {
  it('sem alçada configurada, passa qualquer desconto (comportamento de hoje)', () => {
    const r = validarDesconto(90, vendedora(null))
    expect(r.ok).toBe(true)
    expect(r.desconto_pct).toBe(90)
  })

  it('dentro da alçada, passa', () => {
    expect(validarDesconto(5, vendedora(5)).ok).toBe(true)
    expect(validarDesconto(4.9, vendedora(5)).ok).toBe(true)
  })

  it('BUG QUE ESTE MÓDULO FECHA: 90% com alçada de 5% era aceito — agora barra', () => {
    const r = validarDesconto(90, vendedora(5))
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.teto_pct).toBe(5)
    expect(r.motivo).toContain('acima da sua alçada')
  })

  it('alçada 0 barra qualquer desconto com mensagem própria', () => {
    const r = validarDesconto(1, vendedora(0))
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.motivo).toContain('não tem alçada')
  })

  it('alçada 0 ainda aceita desconto zero', () => {
    expect(validarDesconto(0, vendedora(0)).ok).toBe(true)
  })

  it('admin passa por cima da própria alçada cadastrada', () => {
    expect(validarDesconto(100, admin).ok).toBe(true)
  })

  it('desconto negativo vira 0 e passa, não vira erro de alçada', () => {
    const r = validarDesconto(-10, vendedora(5))
    expect(r.ok).toBe(true)
    expect(r.desconto_pct).toBe(0)
  })

  it('formata o percentual em pt-BR na mensagem', () => {
    const r = validarDesconto(12.5, vendedora(7.5))
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.motivo).toContain('12,5%')
    expect(r.motivo).toContain('7,5%')
  })
})
