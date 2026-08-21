/**
 * O PEDIDO QUE VIRA DUAS PRODUÇÕES CONTINUA SENDO UM PEDIDO SÓ.
 *
 * Rodrigo, 19/08/2026: "quando o pedido tem mais de um modelo de telha ele cai
 * em várias produções. Seria interessante colocar barra 1 e barra 2 pra não
 * confundir, e também não liberar meio pedido. E que no romaneio apareça, para
 * ter uma segunda conferência — evitar que o pessoal carregue apenas um dos
 * pedidos. Acontece muito isso hoje."
 *
 * ── O PROBLEMA REAL, QUE NÃO É DE TELA ─────────────────────────────────────
 *
 * A Toledo já perde entrega por isso: o pedido 10076 tem Telha Simples e Telha
 * Termo, virou duas OPs, e no pátio as duas aparecem como "Pedido 10076". Quem
 * carrega vê o número que procurava, confere, fecha o caminhão — e metade da
 * obra fica para trás. O motorista roda, o cliente recebe incompleto, e a
 * segunda viagem sai do bolso da fábrica.
 *
 * Um número igual em duas coisas diferentes é convite ao erro. `10076/1` e
 * `10076/2` são inconfundíveis, e o "de 2" grita que existe uma irmã.
 *
 * ⚠️ A BARRA NÃO É DECORAÇÃO. Ela tem que aparecer onde a conferência acontece
 * — folha de produção, board do PCP e romaneio —, não só num canto da tela do
 * escritório. Ver `faltamPartesNaCarga`, que é a segunda conferência que ele
 * pediu.
 */

export interface ParteDoPedido {
  /** Número do documento: 10076. */
  numeroPedido: number
  /** Ordem desta produção dentro do pedido: 1, 2, 3… */
  parte?: number | null
  /** Quantas produções o pedido gerou. Ausente em OP anterior à numeração. */
  partesTotal?: number | null
}

/**
 * 🔴 "3 DE 5", NÃO "/3" — decisão do Rodrigo em 19/08/2026, olhando o board:
 * "se tivesse cinco tipos de telha, três de cinco, quatro de cinco, cinco de
 * cinco. Acho mais interessante dessa forma do que só o barra dois."
 *
 * Ele está certo, e o motivo é de pátio: `10076/3` diz QUAL lote é, mas não diz
 * QUANTOS existem. Quem está com a folha na mão precisa das duas informações na
 * mesma olhada — é o total que faz a pessoa continuar procurando em vez de
 * fechar o caminhão. A barra escondia justamente o número que evita o erro.
 *
 * Devolve `null` para pedido de uma parte só. "1 de 1" em tudo viraria ruído e
 * perderia o poder de avisar quando importa.
 */
export function textoParte(p: ParteDoPedido): string | null {
  if (!p.parte || !p.partesTotal || p.partesTotal <= 1) return null
  return `${p.parte} de ${p.partesTotal}`
}

/**
 * O identificador completo numa linha só: `10076 · 2 de 3`.
 *
 * Para onde cabe um texto e não dois elementos — romaneio impresso, título de
 * aba, mensagem de log. Onde houver espaço para separar, prefira o número em
 * destaque e `textoParte` num selo ao lado.
 */
export function rotuloParte(p: ParteDoPedido): string {
  const t = textoParte(p)
  return t ? `${p.numeroPedido} · ${t}` : String(p.numeroPedido)
}

/** Este pedido se partiu em mais de uma produção? */
export function temMaisDeUmaParte(p: ParteDoPedido): boolean {
  return Boolean(p.partesTotal && p.partesTotal > 1)
}

export interface FaltaNaCarga {
  numeroPedido: number
  /** As partes que ESTÃO na carga. */
  carregadas: number[]
  /** As que ficaram para trás. */
  faltando: number[]
  partesTotal: number
}

/**
 * 🔴 A SEGUNDA CONFERÊNCIA: o caminhão está levando o pedido INTEIRO?
 *
 * Recebe o que foi posto na carga e devolve, por pedido, quais partes ficaram
 * de fora. Lista vazia quer dizer que está tudo lá.
 *
 * É a função que responde a "evitar que o pessoal carregue apenas um dos
 * pedidos". Ela não bloqueia — carga parcial existe e às vezes é de propósito
 * (a segunda telha ainda está na máquina). Ela AVISA, com o número da parte que
 * falta, para a decisão de sair assim ser consciente em vez de descoberta na
 * obra.
 */
export function faltamPartesNaCarga(
  naCarga: { numeroPedido: number; parte: number | null; partesTotal: number | null }[],
): FaltaNaCarga[] {
  const porPedido = new Map<number, { total: number; partes: Set<number> }>()

  for (const c of naCarga) {
    if (!c.parte || !c.partesTotal || c.partesTotal <= 1) continue
    const atual = porPedido.get(c.numeroPedido) ?? { total: c.partesTotal, partes: new Set<number>() }
    atual.partes.add(c.parte)
    // O maior total manda: se uma linha veio com dado velho, a que conhece mais
    // partes é a que está certa — errar para MAIS aqui gera um aviso a mais,
    // errar para menos esconde uma telha no pátio.
    atual.total = Math.max(atual.total, c.partesTotal)
    porPedido.set(c.numeroPedido, atual)
  }

  const faltas: FaltaNaCarga[] = []
  for (const [numeroPedido, v] of porPedido) {
    const faltando: number[] = []
    for (let i = 1; i <= v.total; i++) if (!v.partes.has(i)) faltando.push(i)
    if (faltando.length > 0) {
      faltas.push({
        numeroPedido,
        carregadas: [...v.partes].sort((a, b) => a - b),
        faltando,
        partesTotal: v.total,
      })
    }
  }
  return faltas.sort((a, b) => a.numeroPedido - b.numeroPedido)
}
