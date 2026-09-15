/**
 * CONDIÇÕES DO ORÇAMENTO — o padrão da empresa e a exceção da venda.
 *
 * PEDIDO (Rodrigo, 05/08/2026): "precisava de um campo OBS pra vendedora
 * adicionar informações. E essas condições podem ficar padrão pra todas, porém
 * com possibilidade de alteração pela vendedora."
 *
 * ⚠️ PADRÃO **E** OVERRIDE, não texto livre em cada orçamento. As condições são
 * compromisso da EMPRESA: prazo de entrega, forma de pagamento e frete são o
 * que a Toledo assina. Deixar cada vendedora escrever do zero faz o prazo
 * variar de proposta para proposta e vira promessa que a fábrica não fez. O
 * padrão é a palavra da casa; o override é a exceção negociada — e fica
 * visível COMO exceção, tanto para quem confere quanto para quem cobra depois.
 *
 * ⚠️ A OBS É OUTRA COISA. Ela ACRESCENTA ("entrega no galpão dos fundos",
 * "cliente retira dia 12"), não substitui condição nenhuma. Misturar as duas
 * faria a vendedora apagar sem querer a garantia da empresa ao escrever um
 * recado.
 */

export interface CondicoesPadrao {
  forma_pagamento: string
  prazo_entrega: string
  frete: string
  dias_validade: number
  observacao_padrao?: string | null
}

/** O que a vendedora sobrescreveu NESTE orçamento. `null` = segue o padrão. */
export interface CondicoesDaVenda {
  orc_forma_pagamento?: string | null
  orc_prazo_entrega?: string | null
  orc_frete?: string | null
  orc_obs?: string | null
}

export interface CondicaoResolvida {
  rotulo: string
  texto: string
  /** Veio do override desta venda (e não do padrão da empresa). */
  alterada: boolean
}

/** Vazio e só-espaço contam como "não preenchido" — senão um espaço apagaria a condição. */
function limpo(s: string | null | undefined): string | null {
  const t = String(s ?? '').trim()
  return t || null
}

/**
 * As três condições prontas para o impresso, na ordem em que o cliente lê:
 * como paga, quando recebe, quem leva.
 */
export function condicoesDoOrcamento(padrao: CondicoesPadrao, venda: CondicoesDaVenda): CondicaoResolvida[] {
  const par: [string, string | null | undefined, string][] = [
    ['Forma de pagamento', venda.orc_forma_pagamento, padrao.forma_pagamento],
    ['Prazo de entrega', venda.orc_prazo_entrega, padrao.prazo_entrega],
    ['Frete', venda.orc_frete, padrao.frete],
  ]
  return par
    .map(([rotulo, override, base]) => {
      const alterado = limpo(override)
      return { rotulo, texto: alterado ?? limpo(base) ?? '', alterada: alterado != null }
    })
    // Condição sem texto some do papel: linha com rótulo e nada depois só
    // levanta pergunta.
    .filter((c) => c.texto !== '')
}

/**
 * Observações que saem no impresso. A da venda vem depois da padrão — o recado
 * específico daquele cliente é o que ele procura, então fica por último, mais
 * perto do olho.
 */
export function observacoesDoOrcamento(padrao: CondicoesPadrao, venda: CondicoesDaVenda): string[] {
  return [limpo(padrao.observacao_padrao), limpo(venda.orc_obs)].filter((s): s is string => s != null)
}

/**
 * 🔴 AS OBSERVAÇÕES QUE SAEM NO ORÇAMENTO IMPRESSO (Rodrigo, 15/09/2026: "as
 * observações precisam sair no orçamento também se tiver preenchidas").
 *
 * A padrão do cadastro, a do negócio (`orc_obs`) e — novo — a do pedido
 * (`toledo_pedidos.observacoes`, o campo da tela do orçamento/pedido, que só ia
 * para o PDF de produção). Só as preenchidas, na ordem, sem repetir texto igual.
 */
export function observacoesDoImpresso(padrao: CondicoesPadrao, venda: CondicoesDaVenda, obsDoPedido: string | null | undefined): string[] {
  const vistas = new Set<string>()
  return [...observacoesDoOrcamento(padrao, venda), limpo(obsDoPedido)].filter((s): s is string => {
    if (s == null || vistas.has(s)) return false
    vistas.add(s)
    return true
  })
}

/** Quantas condições a vendedora mudou — para a tela avisar que fugiu do padrão. */
export function quantasAlteradas(padrao: CondicoesPadrao, venda: CondicoesDaVenda): number {
  return condicoesDoOrcamento(padrao, venda).filter((c) => c.alterada).length
}

/** Validade em dias, saneada. Fora da faixa cai no padrão de 15. */
export function diasValidade(padrao: CondicoesPadrao): number {
  const n = Number(padrao?.dias_validade)
  return Number.isFinite(n) && n >= 1 && n <= 365 ? Math.floor(n) : 15
}

/** Padrão de fábrica — usado quando a tabela de config ainda não respondeu. */
export const CONDICOES_FALLBACK: CondicoesPadrao = {
  forma_pagamento: 'A combinar com o vendedor (à vista, entrada + saldo, ou parcelado).',
  prazo_entrega: 'Confirmado na aprovação do pedido, conforme a programação da produção.',
  frete: 'A combinar conforme o local de entrega.',
  dias_validade: 15,
  observacao_padrao: null,
}
