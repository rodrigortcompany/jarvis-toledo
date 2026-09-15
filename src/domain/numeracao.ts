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

/**
 * Ano de um ISO/`YYYY-MM-DD`, no fuso da fábrica, com DOIS DÍGITOS.
 *
 * REGRA (Rodrigo, 04/08/2026): "pode ser xxxxx/26 e não 2026 (pra orçamento e
 * pedido)". É como a fábrica escreve no papel — e encurta a coluna, que com
 * 2 mil orçamentos por mês passa a ser lida de relance.
 *
 * Sem data, cai no ano corrente.
 */
function anoDe(dataISO: string | null | undefined): string {
  const bruto = String(dataISO ?? '').trim()
  const m = bruto.match(/^(\d{4})-\d{2}-\d{2}/)
  if (m) return m[1].slice(-2)
  const d = bruto ? new Date(bruto) : new Date()
  const fmt = (x: Date) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric' }).format(x).slice(-2)
  return Number.isNaN(d.getTime()) ? fmt(new Date()) : fmt(d)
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
export function hrefDocumento(doc: DocumentoNumerado & { id: string }, origem?: OrigemNavegacao): string {
  const base = `${tipoDocumento(doc.liberado_em) === 'PEDIDO' ? '/painel/pedidos' : '/painel/orcamentos'}/${doc.id}`
  return origem ? `${base}?de=${origem}` : base
}

/**
 * DE ONDE A PESSOA VEIO — para o "Voltar" devolver ao lugar certo.
 *
 * REGRA (Rodrigo, 05/08/2026): "quando clico num Lead GANHO no CRM ele abre a
 * tela, e quando clico em VOLTAR deveria voltar de onde VEIO, no caso a tela do
 * CRM. E ele vai para pedidos."
 *
 * ⚠️ O documento é servido em duas rotas e alcançado de três lugares (funil,
 * lista de orçamentos, lista de pedidos). Sem carregar a origem, o "Voltar" só
 * podia chutar pela rota — e chutava sempre a lista, jogando fora o filtro, o
 * período e a rolagem que a pessoa tinha no board.
 *
 * Por querystring e não por `Referer`: o header some em navegação client-side
 * do Next e não sobrevive a um F5. O `?de=` fica no endereço, então funciona
 * até em link colado no WhatsApp.
 */
/** `clientes`: aberto do histórico do cliente (Comercial › Clientes, 15/09/2026). */
export type OrigemNavegacao = 'funil' | 'clientes'

/** Para onde o "Voltar" leva. Sem origem conhecida, cai na lista do tipo. */
export function hrefVoltar(liberadoEm: string | null | undefined, origem?: string | null): string {
  if (origem === 'funil') return '/painel/crm'
  if (origem === 'clientes') return '/painel/crm/clientes'
  return tipoDocumento(liberadoEm) === 'PEDIDO' ? '/painel/pedidos' : '/painel/orcamentos'
}
