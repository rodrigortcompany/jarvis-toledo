/**
 * EM QUE MÊS A VENDA CONTA — a data de competência da receita.
 *
 * REGRA (Rodrigo, 05/08/2026): "não pode em hipótese nenhuma estar errado nada
 * com VALOR ou PORCENTAGEM." O valor pode estar certo e ainda assim aparecer no
 * MÊS ERRADO — o que, para quem lê o mês, é a mesma coisa que estar errado.
 *
 * 🔴 O QUE A AUDITORIA DE 05/08 ACHOU: o cockpit e o DRE usavam
 * `vendido_em ?? criado_em`. Só que `vendido_em` é gravado APENAS pelo
 * importador de PDF do ERP antigo — no fluxo normal (funil → orçamento →
 * liberação) ele nunca é preenchido. Conferido no banco: nulo nos dois pedidos.
 *
 * Resultado: a competência caía sempre em `criado_em`, que é a data em que o
 * ORÇAMENTO nasceu. Um orçamento feito em 28 de julho e vendido em 3 de agosto
 * entrava na receita de JULHO. Com orçamento levando dias ou semanas para
 * fechar — e são 2 mil por mês —, uma fatia da receita cai sistematicamente no
 * mês anterior, e o mês fecha com um número que ninguém reconcilia.
 *
 * A ORDEM CERTA:
 *   1. `vendido_em`  — a data explícita, quando existe (importação do ERP)
 *   2. `liberado_em` — o financeiro liberou = a venda foi confirmada. É o ato
 *                      que transforma orçamento em pedido e manda produzir.
 *   3. `criado_em`   — último recurso, para não perder a linha do relatório
 *
 * ⚠️ Isto é competência de VENDA, não de CAIXA. Quando o cliente pagou é outra
 * pergunta (o ledger de pagamentos responde) e não pode ser misturada aqui:
 * DRE é competência, fluxo de caixa é caixa.
 */

export interface DatasDoPedido {
  /** Data explícita da venda — só o importador do ERP preenche. */
  vendido_em?: string | null
  /** Liberação financeira: o momento em que virou pedido. */
  liberado_em?: string | null
  /** Criação do documento — quando ainda era orçamento. */
  criado_em?: string | null
}

/**
 * A data que decide o mês da receita. `null` quando o pedido não tem data
 * nenhuma — e aí ele fica FORA do mês, em vez de entrar no mês errado.
 */
export function dataDeCompetencia(p: DatasDoPedido): string | null {
  return p.vendido_em ?? p.liberado_em ?? p.criado_em ?? null
}

/**
 * O pedido pertence a este mês?
 *
 * `inicio` inclusivo, `fim` exclusivo — o padrão de todo filtro de período do
 * sistema. Fim inclusivo faria o último instante do mês contar duas vezes: no
 * mês que fecha e no que abre.
 */
export function noPeriodo(p: DatasDoPedido, inicioMs: number, fimMs: number): boolean {
  const d = dataDeCompetencia(p)
  if (!d) return false
  const t = new Date(d).getTime()
  if (!Number.isFinite(t)) return false
  return t >= inicioMs && t < fimMs
}
