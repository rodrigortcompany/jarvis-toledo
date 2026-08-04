/**
 * COMO O DOCUMENTO SE CHAMA NA TELA E NO PAPEL.
 *
 * REGRA (Rodrigo, 03/08/2026): "quando ainda é LEAD/ORÇAMENTO o certo era ficar
 * ORC: xxxxxx/ano. E quando se transformar em pedido (após aprovação financeira)
 * aí transforma em PEDIDO: xxxxxx/ano".
 *
 * ⚠️ O NÚMERO NÃO MUDA — muda o prefixo. É o mesmo registro: o 10007 é o
 * orçamento 10007 e depois o pedido 10007. Trocar o número na liberação
 * quebraria a conversa com o cliente ("mas você tinha me passado o 10007") e o
 * rastro interno.
 *
 * ⚠️ O ANO é o de CRIAÇÃO, não o da liberação. Um orçamento feito em dezembro e
 * liberado em janeiro continua sendo /2026 — senão o documento mudaria de nome
 * na virada do ano, e o cliente com a proposta na mão não acharia mais.
 */

export type TipoDocumento = 'ORC' | 'PEDIDO'

/** Liberado pelo financeiro = virou PEDIDO. É o mesmo sinal do resto do sistema. */
export function tipoDocumento(liberadoEm: string | null | undefined): TipoDocumento {
  return liberadoEm ? 'PEDIDO' : 'ORC'
}

/** Ano de um ISO/`YYYY-MM-DD`, no fuso da fábrica. Sem data, cai no ano corrente. */
function anoDe(dataISO: string | null | undefined): string {
  const bruto = String(dataISO ?? '').trim()
  const m = bruto.match(/^(\d{4})-\d{2}-\d{2}/)
  if (m) return m[1]
  const d = bruto ? new Date(bruto) : new Date()
  if (Number.isNaN(d.getTime())) return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric' }).format(new Date())
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric' }).format(d)
}

export interface DocumentoNumerado {
  numero: number | string | null | undefined
  /** `criado_em` do registro — define o ANO. */
  criado_em?: string | null
  /** `liberado_em`: preenchido = PEDIDO; nulo = ORC. */
  liberado_em?: string | null
}

/**
 * Nome curto: `ORC 10007/2026` · `PEDIDO 10007/2026`.
 *
 * Sem dois-pontos de propósito: o rótulo aparece dentro de frase, em coluna de
 * tabela e em cabeçalho de impresso. "PEDIDO: 10007/2026" no meio de uma frase
 * lê pior que "PEDIDO 10007/2026", e o dois-pontos vira ruído em coluna.
 * Onde o dois-pontos ajuda (título de bloco), quem monta a frase o coloca.
 */
export function rotuloDocumento(doc: DocumentoNumerado): string {
  const n = doc.numero
  if (n == null || String(n).trim() === '') return '—'
  return `${tipoDocumento(doc.liberado_em)} ${n}/${anoDe(doc.criado_em)}`
}

/** Só a parte numérica: `10007/2026`. Para quando o prefixo já está no contexto. */
export function numeroComAno(doc: DocumentoNumerado): string {
  const n = doc.numero
  if (n == null || String(n).trim() === '') return '—'
  return `${n}/${anoDe(doc.criado_em)}`
}

/** Palavra por extenso, para frases: "Orçamento" / "Pedido". */
export function palavraDocumento(liberadoEm: string | null | undefined): string {
  return liberadoEm ? 'Pedido' : 'Orçamento'
}

/**
 * ONDE ESTE DOCUMENTO MORA. `/painel/orcamentos/<id>` enquanto é ORC;
 * `/painel/pedidos/<id>` depois de liberado.
 *
 * ORIGEM (Rodrigo, 04/08/2026): "quando clicamos em cima do ORC, ele abre em
 * PEDIDOS, não deveria fazer isso!"
 *
 * O detalhe é o mesmo componente nas duas rotas — o que estava errado era o
 * ENDEREÇO: abrir um orçamento por /painel/pedidos/… acendia "Pedidos" no menu
 * e o "Voltar" mandava para a aba onde aquele documento nem aparece. A rota
 * passa a dizer a verdade sobre o que se está olhando.
 */
export function hrefDocumento(doc: DocumentoNumerado & { id: string }): string {
  return `${tipoDocumento(doc.liberado_em) === 'PEDIDO' ? '/painel/pedidos' : '/painel/orcamentos'}/${doc.id}`
}
