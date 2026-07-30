import { describe, it, expect } from 'vitest'
import { rotuloCorSuperior, temDuasFacesDeBobina } from './faces-produto'

// Regra do Kaique (áudio 30/07): "se for telha trapézio, daí não teria [cor
// superior e inferior]". Trapézio é chapa única = uma bobina = uma cor.

describe('temDuasFacesDeBobina', () => {
  it('sanduíche e forro têm duas chapas, logo duas cores', () => {
    expect(temDuasFacesDeBobina('SANDUICHE')).toBe(true)
    expect(temDuasFacesDeBobina('FORRO')).toBe(true)
  })

  it('trapézio é chapa única — uma cor só', () => {
    expect(temDuasFacesDeBobina('TRAPEZIO_25')).toBe(false)
    expect(temDuasFacesDeBobina('TRAPEZIO_40')).toBe(false)
    expect(temDuasFacesDeBobina('TRAPEZIO_100')).toBe(false)
  })

  it('tolera caixa e espaço do cadastro', () => {
    expect(temDuasFacesDeBobina(' sanduiche ')).toBe(true)
  })

  it('tipo desconhecido cai no caso simples (uma face), não inventa campo', () => {
    expect(temDuasFacesDeBobina('COISA_NOVA')).toBe(false)
    expect(temDuasFacesDeBobina(null)).toBe(false)
    expect(temDuasFacesDeBobina(undefined)).toBe(false)
    expect(temDuasFacesDeBobina('')).toBe(false)
  })
})

describe('rotuloCorSuperior', () => {
  it('vira "Cor da telha" quando só há uma face — "superior" sem inferior confunde', () => {
    expect(rotuloCorSuperior('TRAPEZIO_40')).toBe('Cor da telha')
  })
  it('mantém "Cor superior" quando existe a de baixo', () => {
    expect(rotuloCorSuperior('SANDUICHE')).toBe('Cor superior')
  })
})
