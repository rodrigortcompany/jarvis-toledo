import { describe, it, expect } from 'vitest'
import { margemDoCartao, somarCustoCongelado, somarPrecoCheio } from './margem-do-cartao'
import { condicaoCartao } from './taxa-cartao'

/** A conta real do cartão, para os testes não repetirem números à mão. 30% é a entrada da casa desde 14/09/2026. */
function liquidoEm(total: number, parcelas: number, entradaPct = 30): number {
  return condicaoCartao({ total, parcelas, entradaPct })!.liquidoTotal
}

describe('o caso que motivou o módulo: desconto no orçamento + parcelamento no ganho', () => {
  // ⚠️ A TABELA DE 14/09/2026 MUDOU ONDE O RESÍDUO MORA, não a sua existência.
  //
  // Enquanto a taxa era custo da Toledo (versão de algumas horas em 31/08), 12x
  // numa venda de R$ 9.000 tirava R$ 811,62. Com o juro repassado e igual ao
  // CET (31/08 a 14/09), sobrava só o RESÍDUO da retenção sobre o juro: R$ 28,92
  // em 5x numa venda de R$ 9.000 com 40% de entrada.
  //
  // Desde 14/09 o juro do comprador é a tabela da Toledo (5,1% a cada 3 vezes)
  // e a retenção continua sendo o CET da operadora. Os dois não andam juntos:
  //
  //   R$ 9.000, entrada 30%      3x         6x         9x        12x
  //   juro do cliente          5,1%      10,2%      15,3%      20,4%
  //   CET da operadora         6,76%      9,45%     12,35%     15,03%
  //   líquido da venda     8.873,70   8.986,52   9.066,81   9.145,14
  //
  // 🔴 A FAIXA CURTA É A QUE COME MARGEM: em 3x o juro não cobre o CET e somem
  // R$ 126,30 — mais que o resíduo de 5x da regra antiga. Em 9x e 12x o juro
  // passa do CET e a venda entrega MAIS que o preço. O número continua pequeno
  // o bastante para ninguém notar, e agora mora justamente na condição que
  // parece a mais barata para o cliente.
  const TABELA = 10_000
  const VENDIDO = 9_000

  it('com margem folgada, nenhum parcelamento acusa prejuízo', () => {
    for (const p of [3, 6, 9, 12]) {
      const r = margemDoCartao({
        totalVenda: VENDIDO,
        liquidoRecebido: liquidoEm(VENDIDO, p),
        custoTotal: 8_400,
        totalCheio: TABELA,
      })
      expect(r.nivel).toBe('OK')
    }
  })

  it('🔴 na borda, 6x fecha no azul e 3x vira prejuízo — a faixa curta é a que pesa', () => {
    const CUSTO = 8_980

    const em6 = margemDoCartao({
      totalVenda: VENDIDO,
      liquidoRecebido: liquidoEm(VENDIDO, 6),
      custoTotal: CUSTO,
      totalCheio: TABELA,
    })
    expect(em6.nivel).toBe('OK')
    expect(em6.sobra).toBe(6.52)

    const em3 = margemDoCartao({
      totalVenda: VENDIDO,
      liquidoRecebido: liquidoEm(VENDIDO, 3),
      custoTotal: CUSTO,
      totalCheio: TABELA,
    })
    expect(em3.nivel).toBe('PREJUIZO')
    expect(em3.liquidoRecebido).toBe(8873.7)
    expect(em3.sobra).toBe(-106.3)
  })

  it('🔴 em 3x, o abatimento efetivo continua maior que o desconto digitado', () => {
    const em3 = margemDoCartao({
      totalVenda: VENDIDO,
      liquidoRecebido: liquidoEm(VENDIDO, 3),
      custoTotal: 8_400,
      totalCheio: TABELA,
    })
    // Ela deu 10%; o que sobra para a Toledo é 11,26% abaixo da tabela.
    expect(em3.descontoDePrecoPct).toBe(10)
    expect(em3.descontoEfetivoPct).toBe(11.26)
    expect(em3.descontoEfetivoPct!).toBeGreaterThan(em3.descontoDePrecoPct!)
  })

  it('a perda de margem em pontos percentuais fica explícita', () => {
    const em3 = margemDoCartao({
      totalVenda: VENDIDO,
      liquidoRecebido: liquidoEm(VENDIDO, 3),
      custoTotal: 8_400,
      totalCheio: TABELA,
    })
    expect(em3.margemSemCartaoPct).toBe(6.67)
    expect(em3.margemPct).toBe(5.34)
    expect(em3.margemPct!).toBeLessThan(em3.margemSemCartaoPct!)
    expect(em3.perdaEmPontos).toBe(1.33)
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
    // 8.873,70 é o líquido de 3x da venda de R$ 9.000 acima.
    const r = margemDoCartao({ totalVenda: 9_000, liquidoRecebido: 8_873.7, custoTotal: null, totalCheio: 10_000 })
    expect(r.descontoEfetivoPct).toBe(11.26)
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

// 🔴 ATÉ 14/09/2026 ESTE BLOCO DIZIA "PARCELAR MENOS PROTEGE A MARGEM" — e era
// verdade enquanto o juro do comprador era o próprio CET. Com a tabela da
// Toledo a escada INVERTEU: o juro sobe 5,1 pontos a cada 3 vezes e o CET só
// ~2,7 a 2,9. O que continua valendo é a escada ser MONÓTONA — um degrau fora do
// lugar é tabela digitada errado —, e agora ela sobe com as parcelas.
describe('a escada da margem precisa ser monótona — e desde 14/09 ela sobe com as parcelas', () => {
  const margemEm = (parcelas: number, entradaPct = 30) =>
    margemDoCartao({
      totalVenda: 10_000,
      liquidoRecebido: liquidoEm(10_000, parcelas, entradaPct),
      custoTotal: 8_000,
      totalCheio: 10_000,
    }).margemPct!

  it('🔴 quanto mais parcelas, MAIOR o líquido e maior a margem', () => {
    const margens = [3, 6, 9, 12].map((p) => margemEm(p))
    expect(margens).toEqual([18.86, 19.88, 20.59, 21.27])
    for (let i = 1; i < margens.length; i++) expect(margens[i]).toBeGreaterThan(margens[i - 1])
    // Sem cartão a margem seria 20%: 3x fica abaixo dela, 12x acima.
    expect(margens[0]).toBeLessThan(20)
    expect(margens[3]).toBeGreaterThan(20)
  })

  it('🔴 em 3x e 6x, entrada maior protege a margem: menos saldo no cartão, menos resíduo', () => {
    for (const p of [3, 6]) expect(margemEm(p, 80)).toBeGreaterThan(margemEm(p, 30))
  })

  it('em 12x é o contrário: mais entrada tira do link um juro que pagava acima do CET', () => {
    // 30% → líquido 10.161,27 · 80% → 10.046,08. "Mais entrada resolve" não é regra geral.
    expect(margemEm(12, 80)).toBeLessThan(margemEm(12, 30))
  })
})
