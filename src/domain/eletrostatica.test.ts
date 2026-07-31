import { describe, it, expect } from 'vitest'
import { bobinaEhNatural, facesPintaveis, motivoBloqueio, type CorBobina } from './eletrostatica'

// Catálogo real da Toledo (toledo_cores, 31/07/2026).
const CORES: CorBobina[] = [
  { nome: 'Natural 0,40', tipo: 'NATURAL' },
  { nome: 'Natural 0,50', tipo: 'NATURAL' },
  { nome: 'Natural 0,65', tipo: 'NATURAL' },
  { nome: 'Branco', tipo: 'PP' },
  { nome: 'Cerâmica', tipo: 'PP' },
  { nome: 'Grafite', tipo: 'PP' },
  { nome: 'Preto', tipo: 'PP' },
  { nome: 'Amadeirado', tipo: 'PP' },
]

describe('bobinaEhNatural', () => {
  it('as três naturais são chapa nua', () => {
    expect(bobinaEhNatural('Natural 0,40', CORES)).toBe(true)
    expect(bobinaEhNatural('Natural 0,50', CORES)).toBe(true)
    expect(bobinaEhNatural('Natural 0,65', CORES)).toBe(true)
  })

  it('pré-pintada não é natural', () => {
    expect(bobinaEhNatural('Branco', CORES)).toBe(false)
    expect(bobinaEhNatural('Grafite', CORES)).toBe(false)
  })

  it('ignora acento e caixa', () => {
    expect(bobinaEhNatural('ceramica', CORES)).toBe(false) // PP, mas casou
    expect(bobinaEhNatural('NATURAL 0,40', CORES)).toBe(true)
  })

  it('cor desconhecida ou vazia é fail-closed', () => {
    expect(bobinaEhNatural('Rosa Choque', CORES)).toBe(false)
    expect(bobinaEhNatural(null, CORES)).toBe(false)
    expect(bobinaEhNatural('', CORES)).toBe(false)
  })
})

describe('facesPintaveis — a regra é POR FACE', () => {
  it('sanduíche natural em cima e embaixo: as duas pintam', () => {
    expect(facesPintaveis({ cor_interna: 'Natural 0,40', cor_externa: 'Natural 0,40' }, CORES)).toEqual({
      superior: true,
      inferior: true,
    })
  })

  it('natural em cima, pré-pintada embaixo: só a de cima pinta', () => {
    expect(facesPintaveis({ cor_interna: 'Branco', cor_externa: 'Natural 0,40' }, CORES)).toEqual({
      superior: true,
      inferior: false,
    })
  })

  it('pré-pintada dos dois lados: nenhuma pinta', () => {
    expect(facesPintaveis({ cor_interna: 'Branco', cor_externa: 'Grafite' }, CORES)).toEqual({
      superior: false,
      inferior: false,
    })
  })

  it('TELHA SIMPLES: a matriz grava só uma coluna, e ela vale para os dois lados', () => {
    // chapa única natural — os dois lados são pintáveis
    expect(facesPintaveis({ cor_interna: 'Natural 0,50', cor_externa: null }, CORES)).toEqual({
      superior: true,
      inferior: true,
    })
    expect(facesPintaveis({ cor_interna: null, cor_externa: 'Natural 0,50' }, CORES)).toEqual({
      superior: true,
      inferior: true,
    })
    // chapa única pré-pintada — nenhum lado
    expect(facesPintaveis({ cor_interna: null, cor_externa: 'Preto' }, CORES)).toEqual({
      superior: false,
      inferior: false,
    })
  })

  it('sem cor escolhida ainda, nada é liberado', () => {
    expect(facesPintaveis({}, CORES)).toEqual({ superior: false, inferior: false })
  })
})

describe('motivoBloqueio', () => {
  it('nomeia a cor que bloqueou', () => {
    expect(motivoBloqueio('Grafite')).toContain('Grafite')
    expect(motivoBloqueio('Grafite')).toContain('natural')
  })

  it('sem cor, pede a cor', () => {
    expect(motivoBloqueio(null)).toContain('cor da bobina')
  })
})
