import { describe, it, expect } from 'vitest'
import {
  TAXAS_CARTAO,
  PARCELAS_MAXIMAS,
  PARCELAS_OFERECIDAS,
  ENTRADA_PADRAO_PCT,
  PARCELAS_SUGERIDAS,
  taxaDoParcelamento,
  parcelamentoPermitido,
  condicaoCartao,
  rotuloParcelamento,
  cartaoAceitaTabela,
  dividirNoLink,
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
// cliente ouve "5x de 1.302,72" num lugar e o financeiro confere outro número.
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
    for (const parcelas of [1, 2, 3, 4, 5]) {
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

// A tabela é o Custo Efetivo Total da proposta Pagar.me D2 (TOLEDO METAIS,
// CNPJ 31.648.689/0001-99). Se algum destes números mudar sem alguém ter
// renegociado, o preço do cliente muda em silêncio.
describe('a tabela de taxas é a da proposta, não uma invenção', () => {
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

// 🔴 "Até 5 máximo" — Kaique, WhatsApp, 31/08/2026.
describe('o teto de 5 parcelas é da CASA, não da operadora', () => {
  it('o teto é 5, e as oferecidas são 1 a 5', () => {
    expect(PARCELAS_MAXIMAS).toBe(5)
    expect(PARCELAS_OFERECIDAS.map((t) => t.parcelas)).toEqual([1, 2, 3, 4, 5])
  })

  it('🔴 a tabela continua tendo 12 faixas — o PDF não mudou, a oferta mudou', () => {
    // Apagar as faixas de 6 a 12 faria o teste contra o documento perder metade
    // da prova, e a taxa de 12x deixaria de ser conferível se o Kaique reabrir.
    expect(TAXAS_CARTAO.length).toBe(12)
    expect(taxaDoParcelamento(12)).toBe(15.03)
  })

  it('permite de 1 a 5, recusa de 6 em diante', () => {
    for (const p of [1, 2, 3, 4, 5]) expect(parcelamentoPermitido(p)).toBe(true)
    for (const p of [6, 7, 12, 13]) expect(parcelamentoPermitido(p)).toBe(false)
    expect(parcelamentoPermitido(0)).toBe(false)
    expect(parcelamentoPermitido(2.5)).toBe(false)
  })

  it('🔴 condicaoCartao RECUSA 6x, mesmo havendo taxa na tabela', () => {
    // A taxa de 6x existe (9,45%) — o que não existe é a permissão de vender
    // assim. Calcular calado viraria link com o dobro do juro combinado.
    expect(taxaDoParcelamento(6)).toBe(9.45)
    expect(condicaoCartao({ total: 10_000, parcelas: 6 })).toBeNull()
    expect(condicaoCartao({ total: 10_000, parcelas: 12 })).toBeNull()
  })

  it('as duas condições da casa (3x e 5x) cabem no teto', () => {
    expect(ENTRADA_PADRAO_PCT).toBe(40)
    expect(PARCELAS_SUGERIDAS).toEqual([3, 5])
    for (const p of PARCELAS_SUGERIDAS) expect(parcelamentoPermitido(p)).toBe(true)
  })
})

// 🔴 "Isso acrescenta no preço" — Kaique, WhatsApp, 31/08/2026.
describe('o juro é do comprador, e entra no preço', () => {
  it('a entrada é 40% e o saldo é o resto', () => {
    const c = cond({ total: 10_000, parcelas: 5 })
    expect(c.entrada).toBe(4000)
    expect(c.saldoBase).toBe(6000)
  })

  it('🔴 o juro incide sobre o SALDO, nunca sobre o total', () => {
    const c = cond({ total: 10_000, parcelas: 5 })
    // 6.000 × 8,56% = 513,60 — e não 10.000 × 8,56% = 856,00, que cobraria juro
    // sobre a entrada, que é PIX e não passa pela operadora.
    expect(c.acrescimoDoCliente).toBe(513.6)
    expect(c.acrescimoDoCliente).not.toBe(856)
  })

  it('🔴 o cliente paga MAIS que o valor da venda — é isso que "acrescenta" quer dizer', () => {
    const c = cond({ total: 10_000, parcelas: 5 })
    expect(c.saldoNoLink).toBe(6513.6)
    expect(c.valorParcela).toBe(1302.72)
    expect(c.totalCliente).toBe(10_513.6)
    expect(c.totalCliente).toBeGreaterThan(10_000)
  })

  it('à vista também tem juro — 4,44% é o CET de 1x', () => {
    const c = cond({ total: 10_000, parcelas: 1 })
    expect(c.acrescimoDoCliente).toBe(266.4) // 6.000 × 4,44%
    expect(c.totalCliente).toBe(10_266.4)
  })

  it('🔴 mais parcelas, mais caro para o cliente — a escada não pode inverter', () => {
    const totais = [1, 2, 3, 4, 5].map((p) => cond({ total: 10_000, parcelas: p }).totalCliente)
    for (let i = 1; i < totais.length; i++) expect(totais[i]).toBeGreaterThan(totais[i - 1])
  })

  it('a entrada pode fugir dos 40% quando a venda foi negociada assim', () => {
    const c = cond({ total: 10_000, parcelas: 5, entradaPct: 50 })
    expect(c.entrada).toBe(5000)
    expect(c.saldoBase).toBe(5000)
    expect(c.acrescimoDoCliente).toBe(428) // 5.000 × 8,56%
  })

  it('entrada de 100% não deixa saldo: sem juro, sem taxa', () => {
    const c = cond({ total: 10_000, parcelas: 5, entradaPct: 100 })
    expect(c.saldoBase).toBe(0)
    expect(c.acrescimoDoCliente).toBe(0)
    expect(c.totalCliente).toBe(10_000)
    expect(c.retencaoDaOperadora).toBe(0)
    expect(c.liquidoTotal).toBe(10_000)
  })
})

describe('🔴 o juro cobrado e a retenção da operadora NÃO são o mesmo número', () => {
  it('a retenção é maior, porque incide sobre o valor já com juro', () => {
    const c = cond({ total: 10_000, parcelas: 5 })
    expect(c.acrescimoDoCliente).toBe(513.6) // 6.000,00 × 8,56%
    expect(c.retencaoDaOperadora).toBe(557.56) // 6.513,60 × 8,56%
    expect(c.retencaoDaOperadora).toBeGreaterThan(c.acrescimoDoCliente)
  })

  it('o líquido do cartão fica abaixo do saldo original', () => {
    const c = cond({ total: 10_000, parcelas: 5 })
    expect(c.liquidoDoCartao).toBe(5956.04)
    expect(c.liquidoDoCartao).toBeLessThan(c.saldoBase)
  })

  it('🔴 o resíduo que a conta não recompõe fica medido, não escondido', () => {
    const c = cond({ total: 10_000, parcelas: 5 })
    expect(c.liquidoTotal).toBe(9956.04)
    expect(c.residuoNaoRecomposto).toBe(43.96)
    // O resíduo é a diferença entre a venda e o que ela entrega.
    expect(Math.round((10_000 - c.liquidoTotal) * 100) / 100).toBe(c.residuoNaoRecomposto)
  })

  it('o resíduo é pequeno perto do juro repassado — é por isso que ele some se ninguém mostrar', () => {
    const c = cond({ total: 10_000, parcelas: 5 })
    expect(c.residuoNaoRecomposto).toBeLessThan(c.acrescimoDoCliente / 10)
  })

  it('sem saldo não há resíduo', () => {
    const c = cond({ total: 10_000, parcelas: 5, entradaPct: 100 })
    expect(c.residuoNaoRecomposto).toBe(0)
  })
})

describe('bordas — o que não pode virar número errado com cara de certo', () => {
  it('🔴 parcelamento inválido devolve indisponível, não uma conta com juro zero', () => {
    expect(condicaoCartao({ total: 10_000, parcelas: 6 })).toBeNull()
    expect(condicaoCartao({ total: 10_000, parcelas: 0 })).toBeNull()
    expect(condicaoCartao({ total: 10_000, parcelas: -1 })).toBeNull()
  })

  it('🔴 total inválido não vira venda de R$ 0', () => {
    expect(condicaoCartao({ total: 0, parcelas: 5 })).toBeNull()
    expect(condicaoCartao({ total: -100, parcelas: 5 })).toBeNull()
    expect(condicaoCartao({ total: NaN, parcelas: 5 })).toBeNull()
  })

  it('entrada fora de 0–100% é recusada — não é negócio, é digitação', () => {
    expect(condicaoCartao({ total: 10_000, parcelas: 5, entradaPct: -1 })).toBeNull()
    expect(condicaoCartao({ total: 10_000, parcelas: 5, entradaPct: 101 })).toBeNull()
  })

  it('🔴 a soma das parcelas fecha com o saldo do link, até no centavo quebrado', () => {
    const c = cond({ total: 10_000, parcelas: 3, entradaPct: 90 })
    const soma = Math.round((c.valorParcela * (c.parcelas - 1) + c.ultimaParcela) * 100) / 100
    expect(soma).toBe(c.saldoNoLink)
  })

  it('arredonda o dinheiro em 2 casas, sempre', () => {
    // ⚠️ A CHECAGEM NÃO PODE MULTIPLICAR POR 100: `465.08 * 100` dá
    // 46507.999999999993, e a asserção reprovaria valores corretos — sofreria do
    // erro que existe para pegar. Contar as casas decimais é exato.
    const casas = (n: number) => (String(n).split('.')[1] ?? '').length
    const c = cond({ total: 7333.33, parcelas: 4 })
    expect(c.entrada).toBe(2933.33)
    for (const v of [
      c.entrada, c.saldoBase, c.acrescimoDoCliente, c.saldoNoLink, c.valorParcela,
      c.ultimaParcela, c.totalCliente, c.retencaoDaOperadora, c.liquidoTotal, c.residuoNaoRecomposto,
    ]) {
      expect(casas(v)).toBeLessThanOrEqual(2)
    }
  })
})

describe('rótulo do parcelamento', () => {
  it('diz as vezes e a taxa, que é o que a vendedora precisa ler', () => {
    expect(rotuloParcelamento(1)).toBe('À vista — 4,44%')
    expect(rotuloParcelamento(5)).toBe('5x — 8,56%')
  })

  it('parcelamento desconhecido não inventa taxa', () => {
    expect(rotuloParcelamento(13)).toBe('13x — taxa não cadastrada')
  })
})
