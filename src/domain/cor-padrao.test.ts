// A COR QUE O ORÇAMENTO ABRE.
//
// Até 18/08/2026 o select de cor abria numa opção VAZIA rotulada "Natural (sem
// pintura)" e a cor só era resolvida no cálculo do preço. A tela não dizia QUAL
// natural, e existem três com preço de chapa diferente — o vendedor lia
// "natural" e não sabia se estava vendendo 0,40, 0,50 ou 0,65.

import { describe, it, expect } from 'vitest'
import { corNaturalPadrao } from './composicao-telha'

const MATRIZ = ['Natural 0,40', 'Natural 0,50', 'Natural 0,65', 'Branco', 'Preto', 'Cerâmica', 'Amadeirado', 'Grafite']

describe('corNaturalPadrao', () => {
  it('abre na 0,40 — a mais vendida e a chapa mais barata', () => {
    expect(corNaturalPadrao(MATRIZ)).toBe('Natural 0,40')
  })

  it('🔴 NÃO obedece à ordem da lista: 0,40 primeiro mesmo cadastrada por último', () => {
    // O modo de falha real: alguém mexe no campo `ordem` do cadastro de cores e
    // o orçamento passa a abrir na chapa mais cara, sem erro nenhum na tela.
    expect(corNaturalPadrao(['Natural 0,65', 'Natural 0,50', 'Natural 0,40'])).toBe('Natural 0,40')
  })

  it('aceita 0.40 com ponto, que é como algumas linhas da matriz vieram', () => {
    expect(corNaturalPadrao(['Branco', 'Natural 0.40'])).toBe('Natural 0.40')
  })

  it('sem 0,40 na matriz, cai na natural que existir', () => {
    expect(corNaturalPadrao(['Natural 0,50', 'Branco'])).toBe('Natural 0,50')
  })

  it('tipo sem nenhuma natural devolve null — a tela mantém o "Escolha…"', () => {
    expect(corNaturalPadrao(['Branco', 'Preto'])).toBeNull()
  })

  it('lista vazia não explode', () => {
    expect(corNaturalPadrao([])).toBeNull()
  })

  it('as sete opções que o Rodrigo listou continuam disponíveis para troca', () => {
    // "vai ter a zero ponto cinquenta zero meia cinco branco preto cerâmica
    // amadeirado e grafite" — o padrão não pode SUMIR com as outras.
    const padrao = corNaturalPadrao(MATRIZ)
    expect(MATRIZ.filter((c) => c !== padrao)).toHaveLength(7)
  })
})
