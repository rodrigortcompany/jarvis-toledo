import { describe, it, expect } from 'vitest'
import { soDigitos, validarCNPJ, formatarCNPJ, rotuloCategoria } from './fornecedor'

describe('fornecedor — CNPJ', () => {
  it('soDigitos remove máscara', () => {
    expect(soDigitos('11.222.333/0001-81')).toBe('11222333000181')
  })
  it('valida CNPJ correto (com e sem máscara)', () => {
    expect(validarCNPJ('11.222.333/0001-81')).toBe(true)
    expect(validarCNPJ('11222333000181')).toBe(true)
  })
  it('rejeita CNPJ inválido, tamanho errado e repetidos', () => {
    expect(validarCNPJ('11.222.333/0001-80')).toBe(false)
    expect(validarCNPJ('123')).toBe(false)
    expect(validarCNPJ('00000000000000')).toBe(false)
  })
  it('formata 14 dígitos e devolve cru se incompleto', () => {
    expect(formatarCNPJ('11222333000181')).toBe('11.222.333/0001-81')
    expect(formatarCNPJ('123')).toBe('123')
  })
})

describe('fornecedor — categoria', () => {
  it('rótulo amigável com fallback', () => {
    expect(rotuloCategoria('ACO_BOBINA')).toBe('Aço / Bobina')
    expect(rotuloCategoria(null)).toBe('Sem categoria')
    expect(rotuloCategoria('INEXISTENTE')).toBe('Sem categoria')
  })
})
