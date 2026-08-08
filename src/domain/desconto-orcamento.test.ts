import { describe, it, expect } from 'vitest'
import {
  descontoDoItem,
  descontoEquivalente,
  precoPraticado,
  resumoDeDesconto,
  validarValorPraticado,
  valorIdeal,
  type ItemPrecificado,
} from '@/domain/desconto-orcamento'
import { subtotalProdutoCRM } from '@/domain/crm'

/**
 * Como a tela grava a partir de 08/08/2026: `preco_metro` É o valor praticado e
 * o desconto vai a zero. O percentual continua existindo, mas só como conta
 * derivada para a alçada — nunca como origem do valor.
 */
function itemVendidoA(valorPorMetro: number, ideal: number, metros: number): ItemPrecificado {
  return {
    quantidade_m: metros,
    preco_cheio: ideal,
    preco_metro: valorPorMetro,
    desconto_pct: 0,
    subtotal: subtotalProdutoCRM(metros, valorPorMetro, 0),
  }
}

describe('o valor digitado vira o desconto que o banco já guardava', () => {
  it('vender a 100 com tabela de 105,20 dá o desconto equivalente', () => {
    expect(descontoEquivalente(100, 105.2)).toBeCloseTo(4.9430, 3)
  })

  it('vender no valor ideal não gera desconto', () => {
    expect(descontoEquivalente(105.2, 105.2)).toBe(0)
  })

  it('vender acima da tabela não gera desconto negativo', () => {
    expect(descontoEquivalente(120, 105.2)).toBe(0)
  })

  it('sem tabela não há desconto a calcular', () => {
    expect(descontoEquivalente(100, 0)).toBe(0)
  })

  it('guardando o VALOR, o que se cobra é exatamente o que se combinou', () => {
    const item = itemVendidoA(100, 105.2, 800)
    expect(item.subtotal).toBe(80000)
    expect(precoPraticado(item)).toBe(100)
  })

  /**
   * 🔴 POR QUE O VALOR É GUARDADO, E NÃO O PERCENTUAL.
   *
   * Este teste guarda o motivo da decisão de 08/08/2026. Converter R$ 100,00
   * para "% sobre R$ 105,20" e reconstruir o valor depois NÃO fecha: sobra
   * R$ 0,03 num pedido de 800 m, entre o que a vendedora combinou no telefone e
   * o que o documento cobra. Aumentar as casas decimais empurra o erro para
   * frente, não resolve — divisão periódica não volta inteira.
   */
  it('o caminho antigo (valor → % → valor) perdia centavos', () => {
    const pct = descontoEquivalente(100, 105.2)
    const reconstruido = subtotalProdutoCRM(800, 105.2, pct)
    expect(reconstruido).not.toBe(80000)
    expect(Math.abs(reconstruido - 80000)).toBeGreaterThan(0.02)
  })
})

describe('desconto em REAIS para o cliente ver', () => {
  it('mostra a diferença entre o ideal e o praticado, vezes os metros', () => {
    const item = itemVendidoA(100, 105.2, 800)
    // (105,20 − 100) × 800
    expect(descontoDoItem(item)).toBe(4160)
  })

  it('vendeu no ideal, não aparece desconto nenhum', () => {
    expect(descontoDoItem(itemVendidoA(105.2, 105.2, 800))).toBe(0)
  })

  it('vendeu acima da tabela não vira desconto negativo na proposta', () => {
    const acimaDaTabela: ItemPrecificado = {
      quantidade_m: 100, preco_cheio: 105.2, preco_metro: 120, desconto_pct: 0, subtotal: 12000,
    }
    expect(descontoDoItem(acimaDaTabela)).toBe(0)
  })

  it('item livre não anuncia desconto que ninguém deu', () => {
    const livre: ItemPrecificado = {
      quantidade_m: 10, preco_cheio: null, preco_metro: 90, desconto_pct: 0, subtotal: 900,
    }
    expect(valorIdeal(livre)).toBe(90)
    expect(descontoDoItem(livre)).toBe(0)
  })
})

describe('registro ANTIGO (desconto digitado em %) continua lendo certo', () => {
  /**
   * Até 08/08/2026 a vendedora digitava o percentual. A forma do dado é a
   * mesma, então nenhum orçamento precisou ser migrado — este teste é o que
   * garante isso.
   */
  const antigo: ItemPrecificado = {
    quantidade_m: 800, preco_cheio: 105.2, preco_metro: 105.2, desconto_pct: 8, subtotal: 77427.2,
  }

  it('o preço praticado sai do preço de tabela menos o percentual', () => {
    expect(precoPraticado(antigo)).toBe(96.78)
  })

  it('e o desconto em reais aparece igual ao dos registros novos', () => {
    expect(descontoDoItem(antigo)).toBe(6736)
  })
})

describe('o rodapé da proposta fecha a conta', () => {
  const itens = [
    itemVendidoA(100, 105.2, 800),
    itemVendidoA(95, 95, 200), // sem desconto
    itemVendidoA(60, 67.44, 50),
  ]

  it('valor cheio menos desconto é EXATAMENTE o total', () => {
    const r = resumoDeDesconto(itens)
    expect(r.valorCheio - r.desconto).toBeCloseTo(r.total, 2)
  })

  /**
   * ⚠️ O total é a soma dos subtotais GRAVADOS, e o cheio é derivado dele.
   * Ao contrário, um centavo de arredondamento faria `cheio − desconto ≠ total`
   * — e a primeira pessoa a conferir essa conta seria o cliente.
   */
  it('o total nunca é recalculado — é a soma que já está no documento', () => {
    const r = resumoDeDesconto(itens)
    const somaDosSubtotais = itens.reduce((s, i) => s + i.subtotal, 0)
    expect(r.total).toBeCloseTo(somaDosSubtotais, 2)
  })

  it('sem nenhum abatimento, a proposta não inventa linha de desconto', () => {
    const r = resumoDeDesconto([itemVendidoA(105.2, 105.2, 800)])
    expect(r.desconto).toBe(0)
    expect(r.temDesconto).toBe(false)
    expect(r.valorCheio).toBe(r.total)
  })

  it('abatimento menor que um centavo não vira linha na proposta', () => {
    // 5,20/m sobre 0,0005 m dá R$ 0,0026 — arredondamento, não desconto.
    const quaseNada: ItemPrecificado = {
      quantidade_m: 0.0005, preco_cheio: 105.2, preco_metro: 100, desconto_pct: 0, subtotal: 0.05,
    }
    expect(resumoDeDesconto([quaseNada]).temDesconto).toBe(false)
  })
})

describe('a trava do mínimo, agora em VALOR', () => {
  it('abaixo do mínimo não passa, e a frase diz o número', () => {
    const r = validarValorPraticado(95, 101.63, 105.2)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.motivo).toContain('R$ 101,63')
  })

  it('exatamente no mínimo passa', () => {
    expect(validarValorPraticado(101.63, 101.63, 105.2).ok).toBe(true)
  })

  it('meio centavo de arredondamento de tela não barra a venda', () => {
    expect(validarValorPraticado(101.629, 101.63, 105.2).ok).toBe(true)
  })

  it('produto sem mínimo cadastrado não trava — quem segura é a alçada', () => {
    expect(validarValorPraticado(50, null, null).ok).toBe(true)
  })

  it('valor zerado ou vazio não vira venda de graça', () => {
    expect(validarValorPraticado(0, 101.63, 105.2).ok).toBe(false)
    expect(validarValorPraticado(Number.NaN, 101.63, 105.2).ok).toBe(false)
  })

  it('10520 no lugar de 105,20 é barrado antes de virar proposta', () => {
    const r = validarValorPraticado(10520, 101.63, 105.2)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.motivo).toContain('acima da tabela')
  })
})
