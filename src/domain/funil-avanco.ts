/**
 * RELATÓRIO DE AVANÇO DO FUNIL — quantos leads entraram e até onde cada um foi.
 *
 * PEDIDO (Rodrigo/Kaique, 30/07/2026): "ver quando tiver rodando quantos leads
 * chegou e quanto fechou", no formato do relatório de avanço que eles já usam.
 *
 * ⚠️ NÃO confundir com o gráfico que já existe no painel comercial. Aquele é a
 * FOTO de agora — quantos negócios estão parados em cada etapa neste momento.
 * Este é o FILME de uma safra: pega os leads que ENTRARAM no período e conta
 * por quantas etapas cada um passou até parar. São perguntas diferentes:
 * "onde está minha carteira hoje" × "de cada 100 que entram, quantos fecham".
 *
 * A conta é de COORTE (a mesma do relatório que o Kaique mandou): a taxa de
 * ganho é ganhos ÷ leads que entraram, não ganhos ÷ negócios abertos hoje.
 */

import { COLUNAS_FUNIL, rotuloEtapa } from './crm'

/**
 * Ordem das etapas do funil. PERDIDO fica fora: é saída, não avanço.
 *
 * ⚠️ Deriva de COLUNAS_FUNIL/ETAPAS do CRM de propósito — o board e este
 * relatório TÊM que falar das mesmas etapas. Duplicar a lista aqui já custou
 * caro uma vez: bastaria alguém acrescentar uma coluna no kanban para o
 * relatório calar sobre ela sem erro nenhum aparecer.
 */
export const ORDEM_FUNIL = COLUNAS_FUNIL
export type EtapaFunilAvanco = (typeof COLUNAS_FUNIL)[number]

export const ROTULO_ETAPA_AVANCO = Object.fromEntries(
  COLUNAS_FUNIL.map((e) => [e, rotuloEtapa(e)]),
) as Record<EtapaFunilAvanco, string>

export interface NegocioAvanco {
  id: string
  /** Etapa em que o negócio está AGORA (inclui PERDIDO). */
  etapa: string
}

/** Uma transição registrada em toledo_eventos_status (entidade = negocio). */
export interface EventoAvanco {
  entidade_id: string
  para: string
}

export interface EtapaAvanco {
  etapa: EtapaFunilAvanco
  rotulo: string
  /** Quantos negócios da safra chegaram (pelo menos) até aqui. */
  alcancaram: number
  /** % que veio da etapa anterior. `null` na primeira etapa. */
  conversaoPct: number | null
}

export interface AvancoFunil {
  etapas: EtapaAvanco[]
  total: number
  ganhos: number
  perdidos: number
  emAberto: number
  /** Ganhos ÷ total que entrou (a "taxa de ganho" do relatório). */
  taxaGanhoPct: number
}

function indice(etapa: string): number {
  return (ORDEM_FUNIL as readonly string[]).indexOf(etapa)
}

/**
 * Até que etapa este negócio chegou?
 *
 * Duas fontes, e o MAIOR vence:
 *  1. a etapa atual — se está em NEGOCIACAO, passou por tudo antes;
 *  2. o histórico de transições — necessário para quem PERDEU, porque a etapa
 *     atual (PERDIDO) não diz onde a venda morreu.
 *
 * ⚠️ Pular etapa conta como ter passado. Arrastar o card direto de LEAD para
 * VENDIDO acontece (está no histórico real), e não contar as etapas do meio
 * faria o relatório mostrar buraco onde houve venda.
 */
export function etapaMaxima(negocio: NegocioAvanco, eventosDoNegocio: EventoAvanco[]): number {
  let max = indice(negocio.etapa)
  for (const e of eventosDoNegocio) {
    const i = indice(e.para)
    if (i > max) max = i
  }
  return max
}

/**
 * Monta o relatório de avanço de uma safra de negócios.
 *
 * `negocios` já vem filtrado pelo período (quem ENTROU na janela) — o corte é
 * de quem chama, porque a página é que conhece o filtro de data da tela.
 */
export function avancoFunil(negocios: NegocioAvanco[], eventos: EventoAvanco[]): AvancoFunil {
  const porNegocio = new Map<string, EventoAvanco[]>()
  for (const e of eventos) {
    const l = porNegocio.get(e.entidade_id) ?? []
    l.push(e)
    porNegocio.set(e.entidade_id, l)
  }

  const alcance = negocios.map((n) => etapaMaxima(n, porNegocio.get(n.id) ?? []))
  const total = negocios.length

  const etapas: EtapaAvanco[] = ORDEM_FUNIL.map((etapa, i) => {
    const alcancaram = alcance.filter((max) => max >= i).length
    return { etapa, rotulo: ROTULO_ETAPA_AVANCO[etapa], alcancaram, conversaoPct: null }
  })

  // Conversão de cada etapa em relação à ANTERIOR. Base zero → null (não existe
  // "0% de conversão" quando ninguém chegou lá; existe "não dá pra dizer").
  for (let i = 1; i < etapas.length; i++) {
    const antes = etapas[i - 1].alcancaram
    etapas[i].conversaoPct = antes > 0 ? Math.round((etapas[i].alcancaram / antes) * 1000) / 10 : null
  }

  const ganhos = negocios.filter((n) => n.etapa === 'VENDIDO').length
  const perdidos = negocios.filter((n) => n.etapa === 'PERDIDO').length

  return {
    etapas,
    total,
    ganhos,
    perdidos,
    emAberto: total - ganhos - perdidos,
    taxaGanhoPct: total > 0 ? Math.round((ganhos / total) * 1000) / 10 : 0,
  }
}
