import { describe, it, expect } from 'vitest'
import { margemDoCartao, somarCustoCongelado, somarPrecoCheio } from './margem-do-cartao'
import { condicaoCartao } from './taxa-cartao'

/** A conta real do cartão, para os testes não repetirem números à mão. */
function liquidoEm(total: number, parcelas: number, entradaPct = 40): number {
  return condicaoCartao({ total, parcelas, entradaPct })!.liquidoTotal
}

describe('o caso que motivou o módulo: desconto no orçamento + parcelamento no ganho', () => {
  // ⚠️ O REPASSE MUDOU A ESCALA DO PROBLEMA, não a sua existência.
  //
  // Enquanto a taxa era custo da Toledo (versão de algumas horas em 31/08), 12x
  // numa venda de R$ 9.000 tirava R$ 811,62. Com o juro repassado ao comprador e
  // o teto de 5x (Kaique, 31/08), sobra só o RESÍDUO: a operadora retém sobre o
  // valor já com juro, então a conta não recompõe o saldo inteiro. São R$ 28,92
  // numa venda de R$ 9.000 — que só derruba quem já estava na borda.
  //
  // É exatamente por isso que o módulo continua existindo: o número ficou
  // pequeno o bastante para ninguém notar, e continua sendo real.
  const TABELA = 10_000
  const VENDIDO = 9_000

  it('com margem folgada, nenhum parcelamento acusa prejuízo', () => {
    for (const p of [1, 3, 5]) {
      const r = margemDoCartao({
        totalVenda: VENDIDO,
        liquidoRecebido: liquidoEm(VENDIDO, p),
        custoTotal: 8_400,
        totalCheio: TABELA,
      })
      expect(r.nivel).toBe('OK')
    }
  })

  it('🔴 na borda, à vista fecha no azul e 5x vira prejuízo', () => {
    const CUSTO = 8_980

    const aVista = margemDoCartao({
      totalVenda: VENDIDO,
      liquidoRecebido: liquidoEm(VENDIDO, 1),
      custoTotal: CUSTO,
      totalCheio: TABELA,
    })
    expect(aVista.nivel).toBe('OK')
    expect(aVista.sobra).toBe(9.35)

    const em5 = margemDoCartao({
      totalVenda: VENDIDO,
      liquidoRecebido: liquidoEm(VENDIDO, 5),
      custoTotal: CUSTO,
      totalCheio: TABELA,
    })
    expect(em5.nivel).toBe('PREJUIZO')
    expect(em5.liquidoRecebido).toBe(8960.43)
    expect(em5.sobra).toBe(-19.57)
  })

  it('🔴 o abatimento efetivo continua maior que o desconto digitado', () => {
    const em5 = margemDoCartao({
      totalVenda: VENDIDO,
      liquidoRecebido: liquidoEm(VENDIDO, 5),
      custoTotal: 8_400,
      totalCheio: TABELA,
    })
    // Ela deu 10%; o que sobra para a Toledo é 10,40% abaixo da tabela.
    expect(em5.descontoDePrecoPct).toBe(10)
    expect(em5.descontoEfetivoPct).toBe(10.4)
    expect(em5.descontoEfetivoPct!).toBeGreaterThan(em5.descontoDePrecoPct!)
  })

  it('a perda de margem em pontos percentuais fica explícita', () => {
    const em5 = margemDoCartao({
      totalVenda: VENDIDO,
      liquidoRecebido: liquidoEm(VENDIDO, 5),
      custoTotal: 8_400,
      totalCheio: TABELA,
    })
    expect(em5.margemSemCartaoPct).toBe(6.67)
    expect(em5.margemPct!).toBeLessThan(em5.margemSemCartaoPct!)
    expect(em5.perdaEmPontos!).toBeGreaterThan(0)
  })
})

describe('a fronteira do prejuízo', () => {
  it('líquido igual ao custo NÃO é prejuízo — é margem zero', () => {
    const r = margemDoCartao({ totalVenda: 10_000, liquidoRecebido: 8_000, custoTotal: 8_000, totalCheio: 10_000 })
    expect(r.nivel).toBe('OK')
    expect(r.sobra).toBe(0)
    expect(r.margemPct).toBe(0)
  })

  it('🔴 um centavo abaixo do custo já é prejuízo', () => {
    const r = margemDoCartao({ totalVenda: 10_000, liquidoRecebido: 7_999.99, custoTotal: 8_000, totalCheio: 10_000 })
    expect(r.nivel).toBe('PREJUIZO')
  })

  it('meio centavo de arredondamento não acusa prejuízo falso', () => {
    const r = margemDoCartao({ totalVenda: 10_000, liquidoRecebido: 7_999.996, custoTotal: 8_000, totalCheio: 10_000 })
    expect(r.nivel).toBe('OK')
  })
})

describe('🔴 sem custo, o módulo diz que não sabe — nunca que está tudo bem', () => {
  it('custo nulo devolve INDETERMINADO, não OK', () => {
    const r = margemDoCartao({ totalVenda: 10_000, liquidoRecebido: 9_400, custoTotal: null, totalCheio: 10_000 })
    expect(r.nivel).toBe('INDETERMINADO')
    expect(r.custoIncerto).toBe(true)
    expect(r.margemPct).toBeNull()
    expect(r.sobra).toBeNull()
  })

  it('mesmo sem custo, o desconto efetivo continua sendo calculável', () => {
    // Ele só depende do preço de tabela e do líquido — é a informação que
    // sobrevive à ausência de custo, e continua valendo.
    const r = margemDoCartao({ totalVenda: 9_000, liquidoRecebido: 8_960.43, custoTotal: null, totalCheio: 10_000 })
    expect(r.descontoEfetivoPct).toBe(10.4)
  })

  it('sem preço de tabela, não há desconto a afirmar', () => {
    const r = margemDoCartao({ totalVenda: 9_000, liquidoRecebido: 8_500, custoTotal: 8_000, totalCheio: null })
    expect(r.descontoEfetivoPct).toBeNull()
    expect(r.descontoDePrecoPct).toBeNull()
    // Mas o veredito sobre o custo continua de pé.
    expect(r.nivel).toBe('OK')
  })
})

describe('🔴 somar custo: um item sem custo invalida a soma inteira', () => {
  it('soma quantidade × custo por metro', () => {
    expect(
      somarCustoCongelado([
        { quantidade_m: 100, custo_liquido_m: 22.96 },
        { quantidade_m: 50, custo_liquido_m: 30 },
      ]),
    ).toBe(3796)
  })

  it('🔴 UM item sem custo devolve null — somar só os que têm mente para baixo', () => {
    expect(
      somarCustoCongelado([
        { quantidade_m: 100, custo_liquido_m: 22.96 },
        { quantidade_m: 50, custo_liquido_m: null },
      ]),
    ).toBeNull()
    expect(somarCustoCongelado([{ quantidade_m: 100 }])).toBeNull()
  })

  it('lista vazia soma zero — venda sem item não tem custo desconhecido', () => {
    expect(somarCustoCongelado([])).toBe(0)
  })

  it('o mesmo vale para o preço de tabela: item livre invalida a soma', () => {
    expect(somarPrecoCheio([{ quantidade_m: 100, preco_cheio: 45.5 }])).toBe(4550)
    expect(somarPrecoCheio([{ quantidade_m: 100, preco_cheio: null }])).toBeNull()
  })
})

describe('parcelar menos protege a margem — a escada precisa ser monótona', () => {
  it('🔴 quanto mais parcelas, menor o líquido e menor a margem', () => {
    const margens = [1, 3, 5].map(
      (p) =>
        margemDoCartao({
          totalVenda: 10_000,
          liquidoRecebido: liquidoEm(10_000, p),
          custoTotal: 8_000,
          totalCheio: 10_000,
        }).margemPct!,
    )
    for (let i = 1; i < margens.length; i++) expect(margens[i]).toBeLessThan(margens[i - 1])
  })

  it('entrada maior protege a margem: menos saldo no cartão, menos taxa', () => {
    const com40 = margemDoCartao({
      totalVenda: 10_000,
      liquidoRecebido: liquidoEm(10_000, 5, 40),
      custoTotal: 8_000,
      totalCheio: 10_000,
    })
    const com80 = margemDoCartao({
      totalVenda: 10_000,
      liquidoRecebido: liquidoEm(10_000, 5, 80),
      custoTotal: 8_000,
      totalCheio: 10_000,
    })
    expect(com80.margemPct!).toBeGreaterThan(com40.margemPct!)
  })
})
