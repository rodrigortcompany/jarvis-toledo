import { describe, it, expect } from 'vitest'
import { textoDoLote, textoDosLotes, SEPARADOR_DE_LOTE } from './medidas-texto'

describe('textoDoLote', () => {
  it('escreve quantidade × comprimento com duas casas e vírgula', () => {
    expect(textoDoLote({ quantidade: 6, comprimento_m: 7 })).toBe('6 × 7,00 m')
    expect(textoDoLote({ quantidade: 10, comprimento_m: 4.5 })).toBe('10 × 4,50 m')
  })

  it('comprimento quebrado não perde casa decimal', () => {
    expect(textoDoLote({ quantidade: 1, comprimento_m: 3.456 })).toBe('1 × 3,46 m')
  })

  it('pingadeira só aparece quando existe, com o tamanho quando tem', () => {
    expect(textoDoLote({ quantidade: 2, comprimento_m: 5, pingadeira: true, tamanho_pingadeira_cm: 8 })).toBe(
      '2 × 5,00 m c/ pingadeira 8 cm',
    )
    expect(textoDoLote({ quantidade: 2, comprimento_m: 5, pingadeira: true })).toBe('2 × 5,00 m c/ pingadeira')
    expect(textoDoLote({ quantidade: 2, comprimento_m: 5, pingadeira: false })).toBe('2 × 5,00 m')
  })
})

describe('textoDosLotes', () => {
  // 🔴 O caso do print de 24/08: dois lotes na mesma linha do orçamento.
  it('🔴 separa os lotes por BARRA, não por ponto', () => {
    const linha = textoDosLotes([
      { quantidade: 6, comprimento_m: 7 },
      { quantidade: 10, comprimento_m: 4 },
    ])
    expect(linha).toBe('6 × 7,00 m \u00A0|\u00A0 10 × 4,00 m')
    expect(linha).not.toContain('·')
  })

  // 🔴 A folga tem que sobreviver ao HTML. Dois espaços comuns viram UM na
  // renderização, e o respiro some sem ninguém ver — foi o que aconteceu na
  // primeira versão. `\u00A0` não colapsa.
  it('🔴 o respiro é nbsp, senão o HTML come o espaço e a barra volta a ser sutil', () => {
    expect(SEPARADOR_DE_LOTE).toBe(' \u00A0|\u00A0 ')
    expect(SEPARADOR_DE_LOTE).toContain('\u00A0')
    // …e sobra um espaço comum de cada lado, que é onde a linha pode quebrar.
    expect(SEPARADOR_DE_LOTE.startsWith(' ') && SEPARADOR_DE_LOTE.endsWith(' ')).toBe(true)
  })

  it('um lote só não ganha separador', () => {
    expect(textoDosLotes([{ quantidade: 6, comprimento_m: 7 }])).toBe('6 × 7,00 m')
  })

  it('sem medida, linha vazia — nunca uma barra solta', () => {
    expect(textoDosLotes([])).toBe('')
    expect(textoDosLotes(null)).toBe('')
    expect(textoDosLotes(undefined)).toBe('')
  })

  it('três lotes, duas barras', () => {
    const l = textoDosLotes([
      { quantidade: 6, comprimento_m: 7 },
      { quantidade: 10, comprimento_m: 4 },
      { quantidade: 2, comprimento_m: 9.5, pingadeira: true, tamanho_pingadeira_cm: 10 },
    ])
    expect(l).toBe('6 × 7,00 m \u00A0|\u00A0 10 × 4,00 m \u00A0|\u00A0 2 × 9,50 m c/ pingadeira 10 cm')
    expect(l.split('|')).toHaveLength(3)
  })
})
