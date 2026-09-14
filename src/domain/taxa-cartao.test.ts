import { describe, it, expect } from 'vitest'
import {
  TAXAS_CARTAO,
  JUROS_PARCELAMENTO,
  FAIXA_DE_PARCELAS,
  AVISO_PARCELAMENTO_FORA_DA_TABELA,
  PARCELAS_MAXIMAS,
  PARCELAS_OFERECIDAS,
  ENTRADA_PADRAO_PCT,
  PARCELAS_SUGERIDAS,
  taxaDoParcelamento,
  jurosDoParcelamento,
  parcelamentoPermitido,
  condicaoCartao,
  rotuloParcelamento,
  cartaoAceitaTabela,
  dividirNoLink,
  opcoesDePagamento,
  entradaDaProposta,
  interpretarEntradaPct,
} from './taxa-cartao'

/**
 * Nos casos felizes a conta TEM que existir — `condicaoCartao` só devolve null
 * nas bordas, e cada uma delas tem teste próprio abaixo. Sem isto todo caso
 * feliz precisaria de um `if (!c) return`, e um teste que sai calado quando a
 * função quebra não é teste.
 */
function cond(v: Parameters<typeof condicaoCartao>[0]) {
  const c = condicaoCartao(v)
  if (!c) throw new Error(`condicaoCartao devolveu null para ${JSON.stringify(v)}`)
  return c
}

// Kaique, call de 18/08/2026 (35:16): cartão "sempre vai ser quando é com
// papel". Revenda é com papel — lojista precisa da nota para creditar o imposto.
describe('🔴 cartão é sempre com papel', () => {
  it('com papel e revenda aceitam cartão', () => {
    expect(cartaoAceitaTabela('COM_NF')).toBe(true)
    expect(cartaoAceitaTabela('REVENDA')).toBe(true)
  })

  it('🔴 sem papel NÃO aceita cartão', () => {
    expect(cartaoAceitaTabela('SEM_NF')).toBe(false)
  })
})

// As parcelas do link aparecem em dois lugares — no orçamento e no pagamento do
// pedido (Rodrigo, 11/09/2026: "cadê as x do cartão?"). Uma conta só, senão o
// cliente ouve "3x de 2.452,33" num lugar e o financeiro confere outro número.
describe('as parcelas do link — a mesma divisão em todo lugar', () => {
  it('divide em partes iguais quando o link fecha no centavo', () => {
    expect(dividirNoLink(6513.6, 5)).toEqual({ valorParcela: 1302.72, ultimaParcela: 1302.72 })
  })

  it('🔴 a última absorve o centavo que sobra — a soma fecha com o link', () => {
    const d = dividirNoLink(10856, 3)
    expect(d).toEqual({ valorParcela: 3618.66, ultimaParcela: 3618.68 })
    expect(Math.round((d.valorParcela * 2 + d.ultimaParcela) * 100) / 100).toBe(10856)
  })

  it('é exatamente a conta de condicaoCartao — orçamento e pagamento não divergem', () => {
    for (const parcelas of [3, 6, 9, 12]) {
      const c = cond({ total: 13_377.84, parcelas })
      expect(dividirNoLink(c.saldoNoLink, c.parcelas)).toEqual({
        valorParcela: c.valorParcela,
        ultimaParcela: c.ultimaParcela,
      })
    }
  })

  it('sem saldo no link não há parcela', () => {
    expect(dividirNoLink(0, 3)).toEqual({ valorParcela: 0, ultimaParcela: 0 })
  })
})

// A tabela da OPERADORA é o Custo Efetivo Total da proposta Pagar.me D2 (TOLEDO
// METAIS, CNPJ 31.648.689/0001-99). Desde 14/09/2026 ela não forma mais o preço
// do cliente — mede o que a operadora retém.
describe('a tabela da operadora é a da proposta Pagar.me, não uma invenção', () => {
  it('tem as 12 faixas do PDF, à vista até 12x', () => {
    expect(TAXAS_CARTAO.map((t) => t.parcelas)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
  })

  it('bate com o CET da proposta em cada faixa', () => {
    expect(taxaDoParcelamento(1)).toBe(4.44)
    expect(taxaDoParcelamento(2)).toBe(5.87)
    expect(taxaDoParcelamento(3)).toBe(6.76)
    expect(taxaDoParcelamento(4)).toBe(7.66)
    expect(taxaDoParcelamento(5)).toBe(8.56)
    expect(taxaDoParcelamento(6)).toBe(9.45)
    expect(taxaDoParcelamento(7)).toBe(10.57)
    expect(taxaDoParcelamento(8)).toBe(11.46)
    expect(taxaDoParcelamento(9)).toBe(12.35)
    expect(taxaDoParcelamento(10)).toBe(13.25)
    expect(taxaDoParcelamento(11)).toBe(14.14)
    expect(taxaDoParcelamento(12)).toBe(15.03)
  })

  it('🔴 parcelamento fora da tabela não vira zero — devolve null', () => {
    expect(taxaDoParcelamento(13)).toBeNull()
    expect(taxaDoParcelamento(0)).toBeNull()
    expect(taxaDoParcelamento(2.5)).toBeNull()
    expect(taxaDoParcelamento(NaN)).toBeNull()
  })
})

// 🔴 Rodrigo, 14/09/2026 — a tabela "CONDIÇÕES DE PARCELAMENTO / ENTRADA 30%"
// (3x 5,1 · 6x 10,2 · 9x 15,3 · 12x 20,4), decidida para o orçamento E o
// fechamento. Substitui o "até 5 máximo" do Kaique (31/08) e a entrada de 40%.
// No mesmo dia: "todas as parcelas de 3x até 12x", com as intermediárias no
// mesmo passo de 1,7% por parcela (escolha dele entre três opções).
describe('🔴 os juros do comprador são a tabela da Toledo (14/09/2026)', () => {
  it('de 3x a 12x, 1,7% por parcela — os quatro pontos da tabela e as intermediárias', () => {
    expect(JUROS_PARCELAMENTO).toEqual([
      { parcelas: 3, jurosPct: 5.1 },
      { parcelas: 4, jurosPct: 6.8 },
      { parcelas: 5, jurosPct: 8.5 },
      { parcelas: 6, jurosPct: 10.2 },
      { parcelas: 7, jurosPct: 11.9 },
      { parcelas: 8, jurosPct: 13.6 },
      { parcelas: 9, jurosPct: 15.3 },
      { parcelas: 10, jurosPct: 17 },
      { parcelas: 11, jurosPct: 18.7 },
      { parcelas: 12, jurosPct: 20.4 },
    ])
    // Os quatro números da imagem continuam exatamente os mesmos.
    expect([3, 6, 9, 12].map(jurosDoParcelamento)).toEqual([5.1, 10.2, 15.3, 20.4])
    // E toda a tabela é 1,7 × parcelas — sem degrau escondido.
    for (const t of JUROS_PARCELAMENTO) expect(t.jurosPct).toBeCloseTo(1.7 * t.parcelas, 10)
  })

  it('🔴 parcelamento fora da tabela não tem juro zero — devolve null', () => {
    for (const p of [1, 2, 13, 18, 0, -3, 2.5, NaN]) expect(jurosDoParcelamento(p)).toBeNull()
  })

  it('a casa vende de 3 a 12 vezes, todas — e nem 1x, 2x ou 13x', () => {
    expect(PARCELAS_MAXIMAS).toBe(12)
    const todas = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
    expect(PARCELAS_OFERECIDAS.map((t) => t.parcelas)).toEqual(todas)
    expect(PARCELAS_SUGERIDAS).toEqual(todas)
    for (const p of todas) expect(parcelamentoPermitido(p)).toBe(true)
    for (const p of [1, 2, 13, 0, 2.5]) expect(parcelamentoPermitido(p)).toBe(false)
    expect(FAIXA_DE_PARCELAS).toBe('de 3x a 12x')
    expect(AVISO_PARCELAMENTO_FORA_DA_TABELA).toBe('Parcelamento fora da tabela — a Toledo vende de 3x a 12x.')
  })

  it('🔴 condicaoCartao RECUSA 1x e 2x, mesmo havendo taxa da operadora para elas', () => {
    // A operadora cobra 1x (4,44%) e 2x (5,87%); a Toledo não vende. Calcular
    // calado viraria link numa condição que não está na tabela do cliente.
    expect(taxaDoParcelamento(2)).toBe(5.87)
    expect(condicaoCartao({ total: 10_000, parcelas: 2 })).toBeNull()
    expect(condicaoCartao({ total: 10_000, parcelas: 1 })).toBeNull()
    expect(condicaoCartao({ total: 10_000, parcelas: 13 })).toBeNull()
  })

  it('🔴 as intermediárias fazem a mesma conta: 5x de 7.000 a 8,5% = 595 de juro, 5 de 1.519', () => {
    const c = cond({ total: 10_000, parcelas: 5 })
    expect(c.taxaPct).toBe(8.5)
    expect(c.acrescimoDoCliente).toBe(595)
    expect(c.saldoNoLink).toBe(7595)
    expect(c.valorParcela).toBe(1519)
    // A retenção continua saindo do CET da operadora (5x = 8,56%), não do juro.
    expect(c.cetOperadoraPct).toBe(8.56)
  })

  it('a entrada padrão é 30%', () => {
    expect(ENTRADA_PADRAO_PCT).toBe(30)
  })
})

describe('o juro é do comprador, e entra no preço', () => {
  it('a entrada é 30% e o saldo é o resto', () => {
    const c = cond({ total: 10_000, parcelas: 3 })
    expect(c.entrada).toBe(3000)
    expect(c.saldoBase).toBe(7000)
  })

  it('🔴 o juro incide sobre o SALDO, nunca sobre o total', () => {
    const c = cond({ total: 10_000, parcelas: 3 })
    // 7.000 × 5,1% = 357 — e não 10.000 × 5,1% = 510, que cobraria juro sobre a
    // entrada, que é PIX e não passa pela operadora.
    expect(c.acrescimoDoCliente).toBe(357)
    expect(c.taxaPct).toBe(5.1)
  })

  it('🔴 o cliente paga MAIS que o valor da venda — é isso que "acrescenta" quer dizer', () => {
    const c = cond({ total: 10_000, parcelas: 3 })
    expect(c.saldoNoLink).toBe(7357)
    expect(c.valorParcela).toBe(2452.33)
    expect(c.ultimaParcela).toBe(2452.34)
    expect(c.totalCliente).toBe(10_357)
  })

  it('12x: 7.000 × 20,4% = 1.428 de juro, 12 parcelas de 702,33', () => {
    const c = cond({ total: 10_000, parcelas: 12 })
    expect(c.acrescimoDoCliente).toBe(1428)
    expect(c.saldoNoLink).toBe(8428)
    expect(c.valorParcela).toBe(702.33)
    expect(c.totalCliente).toBe(11_428)
  })

  it('🔴 mais parcelas, mais caro para o cliente — a escada não pode inverter', () => {
    const totais = [3, 6, 9, 12].map((p) => cond({ total: 10_000, parcelas: p }).totalCliente)
    for (let i = 1; i < totais.length; i++) expect(totais[i]).toBeGreaterThan(totais[i - 1])
  })

  it('a entrada pode fugir dos 30% quando a venda foi negociada assim', () => {
    const c = cond({ total: 10_000, parcelas: 6, entradaPct: 50 })
    expect(c.entrada).toBe(5000)
    expect(c.saldoBase).toBe(5000)
    expect(c.acrescimoDoCliente).toBe(510) // 5.000 × 10,2%
  })

  it('entrada de 100% não deixa saldo: sem juro, sem taxa', () => {
    const c = cond({ total: 10_000, parcelas: 3, entradaPct: 100 })
    expect(c.saldoBase).toBe(0)
    expect(c.acrescimoDoCliente).toBe(0)
    expect(c.totalCliente).toBe(10_000)
    expect(c.retencaoDaOperadora).toBe(0)
    expect(c.liquidoTotal).toBe(10_000)
  })
})

describe('🔴 o juro cobrado e a retenção da operadora NÃO são o mesmo número', () => {
  it('a retenção usa o CET da operadora sobre o que passou no cartão', () => {
    const c = cond({ total: 10_000, parcelas: 3 })
    expect(c.cetOperadoraPct).toBe(6.76)
    expect(c.retencaoDaOperadora).toBe(497.33) // 7.357,00 × 6,76%
    expect(c.liquidoDoCartao).toBe(6859.67)
  })

  it('🔴 o resíduo que a conta não recompõe fica medido, não escondido', () => {
    const c = cond({ total: 10_000, parcelas: 3 })
    expect(c.liquidoTotal).toBe(9859.67)
    expect(c.residuoNaoRecomposto).toBe(140.33)
    expect(Math.round((10_000 - c.liquidoTotal) * 100) / 100).toBe(c.residuoNaoRecomposto)
  })

  it('quando o juro cobrado supera a retenção, não há resíduo (nunca negativo)', () => {
    // 12x: cobra 20,4% e a operadora retém 15,03% sobre o link.
    const c = cond({ total: 10_000, parcelas: 12 })
    expect(c.retencaoDaOperadora).toBe(1266.73) // 8.428 × 15,03%
    expect(c.liquidoTotal).toBe(10_161.27)
    expect(c.residuoNaoRecomposto).toBe(0)
  })

  it('sem saldo não há resíduo', () => {
    const c = cond({ total: 10_000, parcelas: 3, entradaPct: 100 })
    expect(c.residuoNaoRecomposto).toBe(0)
  })
})

describe('bordas — o que não pode virar número errado com cara de certo', () => {
  it('🔴 parcelamento inválido devolve indisponível, não uma conta com juro zero', () => {
    expect(condicaoCartao({ total: 10_000, parcelas: 2 })).toBeNull()
    expect(condicaoCartao({ total: 10_000, parcelas: 0 })).toBeNull()
    expect(condicaoCartao({ total: 10_000, parcelas: -1 })).toBeNull()
  })

  it('🔴 total inválido não vira venda de R$ 0', () => {
    expect(condicaoCartao({ total: 0, parcelas: 3 })).toBeNull()
    expect(condicaoCartao({ total: -100, parcelas: 3 })).toBeNull()
    expect(condicaoCartao({ total: NaN, parcelas: 3 })).toBeNull()
  })

  it('entrada fora de 0–100% é recusada — não é negócio, é digitação', () => {
    expect(condicaoCartao({ total: 10_000, parcelas: 3, entradaPct: -1 })).toBeNull()
    expect(condicaoCartao({ total: 10_000, parcelas: 3, entradaPct: 101 })).toBeNull()
  })

  it('🔴 a soma das parcelas fecha com o saldo do link, até no centavo quebrado', () => {
    for (const parcelas of [3, 6, 9, 12]) {
      const c = cond({ total: 10_000, parcelas, entradaPct: 90 })
      const soma = Math.round((c.valorParcela * (c.parcelas - 1) + c.ultimaParcela) * 100) / 100
      expect(soma).toBe(c.saldoNoLink)
    }
  })

  it('arredonda o dinheiro em 2 casas, sempre', () => {
    // ⚠️ A CHECAGEM NÃO PODE MULTIPLICAR POR 100: `465.08 * 100` dá
    // 46507.999999999993, e a asserção reprovaria valores corretos — sofreria do
    // erro que existe para pegar. Contar as casas decimais é exato.
    const casas = (n: number) => (String(n).split('.')[1] ?? '').length
    const c = cond({ total: 7333.33, parcelas: 9 })
    expect(c.entrada).toBe(2200)
    for (const v of [
      c.entrada, c.saldoBase, c.acrescimoDoCliente, c.saldoNoLink, c.valorParcela,
      c.ultimaParcela, c.totalCliente, c.retencaoDaOperadora, c.liquidoTotal, c.residuoNaoRecomposto,
    ]) {
      expect(casas(v)).toBeLessThanOrEqual(2)
    }
  })
})

describe('rótulo do parcelamento', () => {
  it('diz as vezes e o juro do cliente, que é o que a vendedora precisa ler', () => {
    expect(rotuloParcelamento(3)).toBe('3x — juros de 5,1%')
    expect(rotuloParcelamento(12)).toBe('12x — juros de 20,4%')
  })

  it('parcelamento fora da tabela não inventa juro', () => {
    expect(rotuloParcelamento(2)).toBe('2x — fora da tabela')
    expect(rotuloParcelamento(13)).toBe('13x — fora da tabela')
    expect(rotuloParcelamento(5)).toBe('5x — juros de 8,5%')
  })
})

// Rodrigo, 14/09/2026: "em todos os orçamentos vim por padrão a entrada com 30%
// ... e o restante já vim puxando as parcelas do cartão ... e abaixo desconto à
// vista ... pagar a vista no Pix ... o valor total porém sem juros acrescidos da
// máquina de cartão".
describe('🔴 as opções de pagamento da proposta — entrada, cartão e PIX', () => {
  it('10.000 com 30%: entrada 3.000, saldo 7.000, as dez parcelas de 3x a 12x e o PIX sem juros', () => {
    const o = opcoesDePagamento({ total: 10_000, aceitaCartao: true })
    if (!o) throw new Error('opções nulas')
    expect(o.entradaPct).toBe(30)
    expect(o.entrada).toBe(3000)
    expect(o.saldo).toBe(7000)
    // Conferido também à mão: link = 7.000 × (1 + juro); parcela = link ÷ vezes, para baixo.
    expect(o.cartao.map((c) => [c.parcelas, c.taxaPct, c.valorParcela, c.saldoNoLink])).toEqual([
      [3, 5.1, 2452.33, 7357],
      [4, 6.8, 1869, 7476],
      [5, 8.5, 1519, 7595],
      [6, 10.2, 1285.66, 7714],
      [7, 11.9, 1119, 7833],
      [8, 13.6, 994, 7952],
      [9, 15.3, 896.77, 8071],
      [10, 17, 819, 8190],
      [11, 18.7, 755.36, 8309],
      [12, 20.4, 702.33, 8428],
    ])
    expect(o.pix).toEqual({ saldo: 7000, total: 10_000 })
  })

  it('🔴 cada faixa é EXATAMENTE a condicaoCartao — a proposta e o fechamento não divergem no centavo', () => {
    const o = opcoesDePagamento({ total: 13_377.84, entradaPct: 20, aceitaCartao: true })
    if (!o) throw new Error('opções nulas')
    for (const c of o.cartao) expect(c).toEqual(condicaoCartao({ total: 13_377.84, parcelas: c.parcelas, entradaPct: 20 }))
  })

  it('o PIX mostra quanto o cliente deixa de pagar frente à maior parcela — é o "desconto à vista" sem inventar desconto', () => {
    const o = opcoesDePagamento({ total: 10_000, aceitaCartao: true })
    expect(o?.economiaNoPix).toBe(1428) // o juro do 12x
  })

  it('🔴 sem papel não oferece cartão — só entrada e saldo no PIX', () => {
    const o = opcoesDePagamento({ total: 10_000, aceitaCartao: false })
    expect(o?.cartao).toEqual([])
    expect(o?.pix).toEqual({ saldo: 7000, total: 10_000 })
    expect(o?.economiaNoPix).toBeNull()
  })

  it('entrada de 100% não tem saldo: nada no cartão, nada de economia', () => {
    const o = opcoesDePagamento({ total: 10_000, entradaPct: 100, aceitaCartao: true })
    expect(o?.saldo).toBe(0)
    expect(o?.cartao).toEqual([])
    expect(o?.economiaNoPix).toBeNull()
  })

  it('🔴 total ou entrada inválidos não viram proposta de R$ 0', () => {
    expect(opcoesDePagamento({ total: 0, aceitaCartao: true })).toBeNull()
    expect(opcoesDePagamento({ total: NaN, aceitaCartao: true })).toBeNull()
    expect(opcoesDePagamento({ total: 10_000, entradaPct: 120, aceitaCartao: true })).toBeNull()
    expect(opcoesDePagamento({ total: 10_000, entradaPct: -5, aceitaCartao: true })).toBeNull()
  })
})

describe('🔴 a entrada que vale na proposta — uma só, com precedência clara', () => {
  it('sem nada gravado, é o padrão da casa (30%)', () => {
    expect(entradaDaProposta({ total: 10_000, entradaPctDaProposta: null, cartaoParcelas: null, entradaValor: null })).toBe(30)
  })

  it('a vendedora ajustou a entrada da proposta (em %): vale o que ela gravou', () => {
    expect(entradaDaProposta({ total: 10_000, entradaPctDaProposta: 50, cartaoParcelas: null, entradaValor: null })).toBe(50)
    expect(entradaDaProposta({ total: 10_000, entradaPctDaProposta: '10.00', cartaoParcelas: null, entradaValor: null })).toBe(10)
    expect(entradaDaProposta({ total: 10_000, entradaPctDaProposta: 0, cartaoParcelas: null, entradaValor: null })).toBe(0)
  })

  it('🔴 com condição de cartão combinada, vale a entrada DELA — o papel mostra o que foi combinado', () => {
    expect(entradaDaProposta({ total: 10_000, entradaPctDaProposta: 50, cartaoParcelas: 6, entradaValor: 2000 })).toBe(20)
    expect(entradaDaProposta({ total: 10_000, entradaPctDaProposta: 50, cartaoParcelas: 6, entradaValor: null })).toBe(0)
  })

  it('🔴 IDA E VOLTA: entrada gravada em reais → proposta → parcela é EXATAMENTE a do fechamento, em total quebrado', () => {
    // O caminho do papel (entradaDaProposta → opcoesDePagamento) contra o do
    // fechamento (salvarCondicaoCartao/moverEtapa: condicaoCartao com
    // entrada/total×100). Com o percentual arredondado, 48.765,43 com R$ 1.000
    // de entrada dava R$ 999,98 no papel.
    for (const [total, entradaValor] of [
      [48_765.43, 1000],
      [13_377.84, 2_933.33],
      [127_451.07, 38_235.32],
      [9_999.99, 0.01],
    ] as const) {
      for (const parcelas of [3, 6, 9, 12]) {
        const pct = entradaDaProposta({ total, entradaPctDaProposta: 55, cartaoParcelas: parcelas, entradaValor })
        const papel = opcoesDePagamento({ total, entradaPct: pct, aceitaCartao: true })!.cartao.find((c) => c.parcelas === parcelas)!
        const fechamento = cond({ total, parcelas, entradaPct: (entradaValor / total) * 100 })
        expect(papel.entrada).toBe(entradaValor)
        expect(papel).toEqual(fechamento)
      }
    }
  })

  it('🔴 valor gravado torto cai no padrão, nunca em NaN nem acima de 100%', () => {
    expect(entradaDaProposta({ total: 10_000, entradaPctDaProposta: 'abc', cartaoParcelas: null, entradaValor: null })).toBe(30)
    expect(entradaDaProposta({ total: 10_000, entradaPctDaProposta: 140, cartaoParcelas: null, entradaValor: null })).toBe(30)
    // entrada da condição maior que o total (itens removidos depois): no máximo 100%.
    expect(entradaDaProposta({ total: 1_000, entradaPctDaProposta: null, cartaoParcelas: 3, entradaValor: 5_000 })).toBe(100)
  })
})

describe('o campo de entrada da proposta — o que a vendedora digita', () => {
  it('vazio volta ao padrão da casa (nulo no banco)', () => {
    expect(interpretarEntradaPct('')).toEqual({ ok: true, pct: null })
    expect(interpretarEntradaPct('   ')).toEqual({ ok: true, pct: null })
  })

  it('aceita inteiro, decimal com vírgula e com ponto, e arredonda em 2 casas', () => {
    expect(interpretarEntradaPct('30')).toEqual({ ok: true, pct: 30 })
    expect(interpretarEntradaPct('12,5')).toEqual({ ok: true, pct: 12.5 })
    expect(interpretarEntradaPct('33.333')).toEqual({ ok: true, pct: 33.33 })
    expect(interpretarEntradaPct('0')).toEqual({ ok: true, pct: 0 })
    expect(interpretarEntradaPct('100')).toEqual({ ok: true, pct: 100 })
  })

  it('🔴 fora de 0–100 ou texto é recusado com o motivo — nunca gravado torto', () => {
    for (const bruto of ['-1', '101', 'trinta', '30%%', 'NaN']) {
      const r = interpretarEntradaPct(bruto)
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.motivo).toMatch(/entre 0 e 100/)
    }
  })

  it('aceita o sinal de % digitado junto', () => {
    expect(interpretarEntradaPct('50%')).toEqual({ ok: true, pct: 50 })
  })
})
