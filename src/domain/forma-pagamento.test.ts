import { describe, it, expect } from 'vitest'
import { normalizarForma, rotuloForma, validarFormaEConta } from './forma-pagamento'

describe('normalizarForma', () => {
  it('aceita as três formas do Rodrigo', () => {
    expect(normalizarForma('DINHEIRO')).toBe('DINHEIRO')
    expect(normalizarForma('PIX')).toBe('PIX')
    expect(normalizarForma('CARTAO')).toBe('CARTAO')
  })

  it('tolera minúscula e espaço (vem de <select>, mas o form é público)', () => {
    expect(normalizarForma(' pix ')).toBe('PIX')
  })

  it('vazio ou lixo vira null — não informada, não um chute', () => {
    expect(normalizarForma('')).toBeNull()
    expect(normalizarForma('BOLETO')).toBeNull()
    expect(normalizarForma(undefined)).toBeNull()
  })
})

describe('validarFormaEConta — o "pix com o banco"', () => {
  it('PIX sem conta é recusado', () => {
    const r = validarFormaEConta('PIX', null)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.erro).toMatch(/conta|banco/i)
  })

  it('PIX com conta passa', () => {
    expect(validarFormaEConta('PIX', 'conta-1').ok).toBe(true)
  })

  it('dinheiro e cartão não exigem conta', () => {
    expect(validarFormaEConta('DINHEIRO', null).ok).toBe(true)
    expect(validarFormaEConta('CARTAO', null).ok).toBe(true)
  })

  it('sem forma informada não trava o recebimento', () => {
    // Registrar o dinheiro que entrou é mais importante que classificar como
    // ele entrou — travar aqui faria o financeiro deixar de lançar.
    expect(validarFormaEConta(null, null).ok).toBe(true)
  })
})

describe('rotuloForma', () => {
  it('traduz para a tela', () => {
    expect(rotuloForma('PIX')).toBe('PIX')
    expect(rotuloForma('CARTAO')).toBe('Cartão')
    expect(rotuloForma('DINHEIRO')).toBe('Dinheiro')
  })

  it('lançamento antigo (sem forma) não ganha nome inventado', () => {
    expect(rotuloForma(null)).toBeNull()
    expect(rotuloForma('BOLETO')).toBeNull()
  })
})
