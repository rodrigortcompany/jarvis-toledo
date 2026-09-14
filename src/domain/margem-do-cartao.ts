/**
 * O QUE A TAXA DO CARTÃO FAZ COM A MARGEM DA VENDA.
 *
 * 🔴 O BURACO QUE ISTO FECHA (Rodrigo, 31/08/2026):
 *
 * O desconto é decidido no ORÇAMENTO; a forma de pagamento, só no GANHO. Quando
 * a vendedora dá 10% de desconto ela ainda não sabe que a venda vai fechar no
 * cartão em 12x — e quando escolhe 12x, o desconto já está dado e validado.
 *
 * Cada trava sozinha aprova: o preço passou no piso, e o parcelamento está na
 * tabela da operadora. Só que a taxa sai depois de tudo, sobre o saldo, e come
 * até 9,02% da venda (12x, com 60% no cartão). Uma venda no piso com 12x entrega
 * MENOS que o piso — e nada no sistema dizia isso, porque ninguém somava os
 * dois números.
 *
 * ⚠️ ESTE MÓDULO NÃO ARBITRA. Ele não inventa limiar de margem "saudável" —
 * ninguém definiu esse número, e chutá-lo seria inventar política de preço
 * (Constitution Art. IV). Ele afirma UM fato duro, `PREJUIZO`, que não depende
 * de opinião: o líquido ficou abaixo do custo. O resto são números postos na
 * mesa para quem decide.
 *
 * ⚠️ SEM I/O.
 */

const round2 = (n: number) => Math.round(n * 100) / 100

export type NivelMargem =
  /** O líquido cobre o custo. Não diz que a margem é boa — diz que não é negativa. */
  | 'OK'
  /** 🔴 A venda entrega menos do que custou produzir. */
  | 'PREJUIZO'
  /** Falta custo congelado em algum item: não dá para afirmar nada. */
  | 'INDETERMINADO'

export interface MargemDoCartao {
  nivel: NivelMargem
  /** O que a Toledo recebe, já sem a taxa. */
  liquidoRecebido: number
  /** Soma do custo congelado dos itens. `null` quando não dá para somar. */
  custoTotal: number | null
  /** Sobra sobre o custo, em reais. `null` sem custo. */
  sobra: number | null
  /** Margem sobre o líquido, em %. `null` sem custo. */
  margemPct: number | null
  /** A margem que a MESMA venda teria sem a taxa — a régua de comparação. */
  margemSemCartaoPct: number | null
  /** Quantos pontos percentuais de margem a taxa levou. `null` sem custo. */
  perdaEmPontos: number | null
  /**
   * O abatimento TOTAL sobre o preço de tabela: o desconto que a vendedora deu
   * MAIS a taxa que a Toledo vai pagar. É o número que responde "dei 10%, mas
   * quanto isso virou de verdade?".
   */
  descontoEfetivoPct: number | null
  /** Só o desconto de preço, sem a taxa — para a comparação fazer sentido. */
  descontoDePrecoPct: number | null
  /** Algum item entrou sem custo congelado (venda anterior à migration 063). */
  custoIncerto: boolean
}

/**
 * Mede o efeito da taxa sobre a margem desta venda.
 *
 * `custoTotal` e `totalCheio` são `null` quando o chamador não consegue
 * levantá-los — e nesse caso o nível é `INDETERMINADO`, nunca `OK`. Dizer "está
 * tudo bem" sem ter o custo seria a mesma classe de erro que este módulo existe
 * para evitar: número tranquilizador sem lastro.
 */
export function margemDoCartao(v: {
  /** O total da venda, sem o juro do parcelamento (o juro é do comprador e fica fora da margem dos itens). */
  totalVenda: number
  /** O que a Toledo recebe depois da retenção — `condicaoCartao().liquidoTotal`. */
  liquidoRecebido: number
  /** Soma do custo congelado dos itens, ou `null` se algum não tiver. */
  custoTotal: number | null
  /** Soma dos preços de TABELA (sem desconto), ou `null` se não der para somar. */
  totalCheio: number | null
}): MargemDoCartao {
  const totalVenda = Number(v.totalVenda) || 0
  const liquidoRecebido = round2(Number(v.liquidoRecebido) || 0)
  const custoTotal = v.custoTotal == null || !Number.isFinite(Number(v.custoTotal)) ? null : round2(Number(v.custoTotal))
  const totalCheio = v.totalCheio == null || !Number.isFinite(Number(v.totalCheio)) ? null : round2(Number(v.totalCheio))

  const custoIncerto = custoTotal == null

  // O abatimento total sobre a tabela: desconto dado + taxa paga, num número só.
  const descontoEfetivoPct =
    totalCheio != null && totalCheio > 0 ? round2(100 * (1 - liquidoRecebido / totalCheio)) : null
  const descontoDePrecoPct =
    totalCheio != null && totalCheio > 0 ? round2(100 * (1 - totalVenda / totalCheio)) : null

  if (custoTotal == null) {
    return {
      nivel: 'INDETERMINADO',
      liquidoRecebido,
      custoTotal: null,
      sobra: null,
      margemPct: null,
      margemSemCartaoPct: null,
      perdaEmPontos: null,
      descontoEfetivoPct,
      descontoDePrecoPct,
      custoIncerto,
    }
  }

  const sobra = round2(liquidoRecebido - custoTotal)
  // Margem sobre a RECEITA, que é como o DRE lê (ver domain/dre) — não sobre o
  // custo. Duas bases diferentes para a mesma palavra na mesma casa seria
  // convite a comparar números que não se comparam.
  const margemPct = liquidoRecebido > 0 ? round2(100 * (sobra / liquidoRecebido)) : null
  const margemSemCartaoPct = totalVenda > 0 ? round2(100 * ((totalVenda - custoTotal) / totalVenda)) : null
  const perdaEmPontos =
    margemPct != null && margemSemCartaoPct != null ? round2(margemSemCartaoPct - margemPct) : null

  return {
    // Meio centavo de folga, a mesma tolerância de `statusPagamento` e
    // `conferirEntrada`: arredondamento não pode acusar prejuízo onde ele não há.
    nivel: liquidoRecebido + 0.005 < custoTotal ? 'PREJUIZO' : 'OK',
    liquidoRecebido,
    custoTotal,
    sobra,
    margemPct,
    margemSemCartaoPct,
    perdaEmPontos,
    descontoEfetivoPct,
    descontoDePrecoPct,
    custoIncerto,
  }
}

/**
 * Soma o custo congelado dos itens da venda.
 *
 * 🔴 DEVOLVE `null` SE UM ÚNICO ITEM NÃO TIVER CUSTO. Somar só os que têm daria
 * um total menor que o real, e o menor total é justamente o que faz uma venda em
 * prejuízo parecer saudável. Item sem custo é venda anterior à migration 063, e
 * a resposta honesta ali é "não sei", não um número otimista.
 *
 * ⚠️ O custo é por METRO e congelado na venda (`custo_liquido_m`). Recalcular do
 * cadastro de hoje distorceria o passado — a mesma lei da migration 063.
 */
export function somarCustoCongelado(
  itens: { quantidade_m: number; custo_liquido_m?: number | null }[],
): number | null {
  let soma = 0
  for (const i of itens) {
    const custo = i.custo_liquido_m
    if (custo == null || !Number.isFinite(Number(custo))) return null
    soma += Number(custo) * (Number(i.quantidade_m) || 0)
  }
  return round2(soma)
}

/**
 * Soma o preço de TABELA dos itens — o que a venda valeria sem desconto nenhum.
 *
 * Devolve `null` pela mesma razão de `somarCustoCongelado`: item livre não tem
 * `preco_cheio`, e completar o buraco com o preço praticado faria o desconto
 * aparecer menor do que foi.
 */
export function somarPrecoCheio(
  itens: { quantidade_m: number; preco_cheio?: number | null }[],
): number | null {
  let soma = 0
  for (const i of itens) {
    const cheio = i.preco_cheio
    if (cheio == null || !Number.isFinite(Number(cheio))) return null
    soma += Number(cheio) * (Number(i.quantidade_m) || 0)
  }
  return round2(soma)
}
