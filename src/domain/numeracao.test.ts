import { describe, it, expect } from 'vitest'
import { rotuloDocumento, numeroComAno, tipoDocumento, palavraDocumento } from './numeracao'

describe('rotuloDocumento — ORC até liberar, PEDIDO depois', () => {
  it('sem liberação é ORC com o ano', () => {
    expect(rotuloDocumento({ numero: 10007, criado_em: '2026-07-23T10:00:00Z', liberado_em: null })).toBe('ORC 10007/2026')
  })

  it('liberado vira PEDIDO, com o MESMO número', () => {
    expect(
      rotuloDocumento({ numero: 10007, criado_em: '2026-07-23T10:00:00Z', liberado_em: '2026-07-31T09:00:00Z' }),
    ).toBe('PEDIDO 10007/2026')
  })

  it('o ano é o de CRIAÇÃO, não o da liberação', () => {
    // criado em dez/2026, liberado em jan/2027 → continua /2026
    expect(
      rotuloDocumento({ numero: 10500, criado_em: '2026-12-28T10:00:00Z', liberado_em: '2027-01-05T10:00:00Z' }),
    ).toBe('PEDIDO 10500/2026')
  })

  it('aceita data em YYYY-MM-DD', () => {
    expect(rotuloDocumento({ numero: 1, criado_em: '2025-03-04' })).toBe('ORC 1/2025')
  })

  it('sem número não inventa nada', () => {
    expect(rotuloDocumento({ numero: null })).toBe('—')
    expect(rotuloDocumento({ numero: undefined })).toBe('—')
    expect(rotuloDocumento({ numero: '' })).toBe('—')
  })

  it('sem data de criação não quebra — usa o ano corrente', () => {
    const r = rotuloDocumento({ numero: 99 })
    expect(r).toMatch(/^ORC 99\/\d{4}$/)
  })

  it('data inválida também não quebra', () => {
    expect(rotuloDocumento({ numero: 5, criado_em: 'banana' })).toMatch(/^ORC 5\/\d{4}$/)
  })
})

describe('numeroComAno — sem prefixo, quando o contexto já diz o que é', () => {
  it('devolve só número e ano', () => {
    expect(numeroComAno({ numero: 10007, criado_em: '2026-07-23T10:00:00Z' })).toBe('10007/2026')
  })
})

describe('tipoDocumento e palavraDocumento', () => {
  it('liberação é o único sinal', () => {
    expect(tipoDocumento(null)).toBe('ORC')
    expect(tipoDocumento('2026-07-31T09:00:00Z')).toBe('PEDIDO')
  })

  it('palavra por extenso, para frase', () => {
    expect(palavraDocumento(null)).toBe('Orçamento')
    expect(palavraDocumento('2026-07-31T09:00:00Z')).toBe('Pedido')
  })
})
