import { describe, it, expect } from 'vitest'
import {
  avisoComprimentoMm,
  avisoDetalheMm,
  campoMmDeCm,
  campoMmDeMetros,
  cmDeMm,
  fmtMm,
  lerMm,
  mascararMm,
  metrosDeMm,
  mmDeCm,
  mmDeMetros,
  mmDoComprimento,
  mmDosCm,
  qtdTam,
} from './milimetros'

// Rodrigo, 15/09/2026: "Qtd: 10 x Tam: 5,000 mm — TODAS AS MEDIDAS DA PRODUÇÃO DEVEM
// VIR EM MM". Escolheu "5.000 mm", digitar em mm, e total/preço seguem em metro.

describe('🔴 a frase das medidas', () => {
  it('"Qtd: 10 x Tam: 5.000 mm", com ponto no milhar', () => {
    expect(qtdTam(10, 5)).toBe('Qtd: 10 x Tam: 5.000 mm')
    expect(qtdTam(6, 12.5)).toBe('Qtd: 6 x Tam: 12.500 mm')
    expect(qtdTam(3, 0.85)).toBe('Qtd: 3 x Tam: 850 mm')
  })

  it('metro → mm sem erro de ponto flutuante', () => {
    // 5.4 * 1000 = 5400.000000000001 em ponto flutuante.
    expect(mmDeMetros(5.4)).toBe(5400)
    expect(mmDeMetros('9.80')).toBe(9800)
    expect(mmDeMetros(4.005)).toBe(4005)
    expect(mmDoComprimento(4.005)).toBe('4.005 mm')
    expect(mmDeMetros(null)).toBeNull()
  })

  it('pingadeira e remonte gravados em cm saem em mm', () => {
    expect(mmDeCm(15)).toBe(150)
    expect(mmDeCm(2.5)).toBe(25)
    expect(mmDosCm(10)).toBe('100 mm')
    expect(mmDosCm(null)).toBe('')
  })

  it('volta para a unidade do banco', () => {
    expect(metrosDeMm(5400)).toBe(5.4)
    expect(cmDeMm(150)).toBe(15)
    expect(fmtMm(10000)).toBe('10.000')
  })
})

describe('🔴 digitação em mm', () => {
  it('máscara com ponto no milhar enquanto digita; vírgula e letra não entram', () => {
    expect(mascararMm('5')).toBe('5')
    expect(mascararMm('5000')).toBe('5.000')
    expect(mascararMm('5.000')).toBe('5.000')
    expect(mascararMm('12500')).toBe('12.500')
    expect(mascararMm('5,40')).toBe('540')
    expect(mascararMm('00500')).toBe('500')
    expect(mascararMm('abc')).toBe('')
  })

  it('lerMm lê o número com ou sem ponto', () => {
    expect(lerMm('5.000')).toBe(5000)
    expect(lerMm('5000')).toBe(5000)
    expect(lerMm('')).toBeNull()
  })

  it('⚠️ número pequeno demais é METRO digitado no lugar de mm — trava com o exemplo', () => {
    expect(avisoComprimentoMm(5)).toBe('Digite em milímetros: 5 metros é 5.000.')
    expect(avisoComprimentoMm(99)).toMatch(/milímetros/)
    expect(avisoComprimentoMm(100)).toBeNull()
    expect(avisoComprimentoMm(5000)).toBeNull()
    expect(avisoComprimentoMm(null)).toBeNull()
    expect(avisoDetalheMm(10, 'pingadeira')).toBeNull()
    expect(avisoDetalheMm(5, 'remonte')).toBe('Digite em milímetros: 10 cm é 100.')
  })

  it('o campo de edição abre com o gravado já em mm', () => {
    expect(campoMmDeMetros(5.4)).toBe('5.400')
    expect(campoMmDeCm(15)).toBe('150')
    expect(campoMmDeMetros(null)).toBe('')
  })
})
