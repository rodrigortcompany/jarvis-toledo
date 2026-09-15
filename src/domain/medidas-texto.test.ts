import { describe, it, expect } from 'vitest'
import { textoDoLote, textoDosLotes, SEPARADOR_DE_LOTE } from './medidas-texto'

describe('textoDoLote', () => {
  // Rodrigo, 15/09/2026: "Qtd: 10 x Tam: 5,000 mm" — escolheu o ponto no milhar.
  it('🔴 escreve "Qtd: N x Tam: X mm", em milímetros com ponto no milhar', () => {
    expect(textoDoLote({ quantidade: 6, comprimento_m: 7 })).toBe('Qtd: 6 x Tam: 7.000 mm')
    expect(textoDoLote({ quantidade: 10, comprimento_m: 4.5 })).toBe('Qtd: 10 x Tam: 4.500 mm')
  })

  it('comprimento quebrado sai no milímetro, sem arredondar para centímetro', () => {
    expect(textoDoLote({ quantidade: 1, comprimento_m: 3.456 })).toBe('Qtd: 1 x Tam: 3.456 mm')
  })

  it('pingadeira só aparece quando existe, com o tamanho quando tem', () => {
    expect(textoDoLote({ quantidade: 2, comprimento_m: 5, pingadeira: true, tamanho_pingadeira_cm: 8 })).toBe(
      'Qtd: 2 x Tam: 5.000 mm c/ pingadeira 80 mm',
    )
    expect(textoDoLote({ quantidade: 2, comprimento_m: 5, pingadeira: true })).toBe('Qtd: 2 x Tam: 5.000 mm c/ pingadeira')
    expect(textoDoLote({ quantidade: 2, comprimento_m: 5, pingadeira: false })).toBe('Qtd: 2 x Tam: 5.000 mm')
  })
})

describe('textoDosLotes', () => {
  // 🔴 O caso do print de 24/08: dois lotes na mesma linha do orçamento.
  it('🔴 separa os lotes por BARRA, não por ponto', () => {
    const linha = textoDosLotes([
      { quantidade: 6, comprimento_m: 7 },
      { quantidade: 10, comprimento_m: 4 },
    ])
    expect(linha).toBe('Qtd: 6 x Tam: 7.000 mm \u00A0|\u00A0 Qtd: 10 x Tam: 4.000 mm')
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
    expect(textoDosLotes([{ quantidade: 6, comprimento_m: 7 }])).toBe('Qtd: 6 x Tam: 7.000 mm')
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
    expect(l).toBe('Qtd: 6 x Tam: 7.000 mm \u00A0|\u00A0 Qtd: 10 x Tam: 4.000 mm \u00A0|\u00A0 Qtd: 2 x Tam: 9.500 mm c/ pingadeira 100 mm')
    expect(l.split('|')).toHaveLength(3)
  })
})
