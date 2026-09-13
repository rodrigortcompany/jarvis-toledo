/**
 * ENTREGAS AGREGADAS — a conta do painel de entregas da parede da fábrica.
 *
 * Não existia dashboard de entregas para compartilhar: a conta nasce aqui, pura,
 * e as regras que ela usa vêm de onde já moravam — "pronto para carregar" é
 * `pedidosProntosParaCarregar` (domain/carga, a mesma conta da tela de
 * Carregamento), a régua de status é a de domain/romaneio.
 *
 * A UNIDADE É A CARGA (romaneio) em "em rota", "previstas" e "entregues" —
 * a mesma da tela de Romaneios, que conta "Em rota: cargas a caminho" e
 * "Entregues: cargas concluídas". Só "prontos para carregar" conta PEDIDO,
 * porque é o pedido que ainda não tem caminhão.
 *
 * 🔴 CONTA PELA DATA DO EVENTO (`entregue_em`), NUNCA POR `updated_at`: contar
 * venda por `updated_at` já inflou um KPI em 35% — qualquer edição de
 * observação "re-entregava" a carga no mês da edição.
 */

import { pedidosProntosParaCarregar, type OpDoPedido, type VinculoDeCarga } from '@/domain/carga'
import { hojeSP } from '@/domain/kanban'

export interface LinhaRomaneio {
  id: string
  status: string
  /** 'YYYY-MM-DD' — o dia marcado para a carga sair. */
  data_prevista: string | null
  /** timestamptz ISO — gravado quando a carga passa a ENTREGUE. */
  entregue_em: string | null
}

export interface PedidoEmAberto {
  id: string
  cliente_retira: boolean | null
  retirada_cliente: boolean | null
}

export interface LinhasEntregas {
  romaneios: LinhaRomaneio[]
  /**
   * Só pedidos EM ABERTO (liberados e ainda não entregues) — o recorte vem da
   * leitura, para a consulta não crescer com o histórico inteiro.
   */
  pedidos: PedidoEmAberto[]
  /** As OPs desses pedidos — sem as não finalizadas não dá para saber se o pedido terminou. */
  ops: OpDoPedido[]
  /** Os vínculos desses pedidos com cargas, com o status da carga. */
  vinculos: VinculoDeCarga[]
}

export interface EntregasAgregadas {
  emRota: number
  entreguesNoMes: number
  prontosParaCarregar: number
  previstasHoje: number
}

/**
 * O dia em São Paulo de um instante ISO. `null` para texto que não é data.
 *
 * 🔴 NÃO É `iso.slice(0, 10)`. O banco devolve `timestamptz` em UTC: uma carga
 * entregue às 23h30 de 31/08 em SP chega como `2026-09-01T02:30:00+00:00`, e o
 * corte da string a punha no mês seguinte.
 */
function diaEmSP(iso: string | null): string | null {
  if (!iso) return null
  const instante = Date.parse(iso)
  if (!Number.isFinite(instante)) return null
  return hojeSP(new Date(instante))
}

export function agregarEntregas(linhas: LinhasEntregas, hoje: string): EntregasAgregadas {
  const mes = hoje.slice(0, 7)

  let emRota = 0
  let entreguesNoMes = 0
  let previstasHoje = 0
  for (const r of linhas.romaneios) {
    if (r.status === 'EM_ROTA') emRota++
    if (r.status === 'ENTREGUE' && diaEmSP(r.entregue_em)?.slice(0, 7) === mes) entreguesNoMes++
    // Carga que já saiu mas ainda não chegou continua "prevista para hoje": o
    // dia só está cumprido quando a entrega acontece.
    if (r.data_prevista === hoje && r.status !== 'ENTREGUE' && r.status !== 'CANCELADO') previstasHoje++
  }

  // 🔴 A MESMA CONTA DA TELA DE CARREGAMENTO, não uma régua própria. Antes
  // contava todo pedido liberado sem caminhão — inclusive o que ainda estava na
  // máquina — e a TV dizia 1 enquanto o Carregamento dizia 0 prontos.
  const prontosParaCarregar = pedidosProntosParaCarregar({ ops: linhas.ops, vinculos: linhas.vinculos, pedidos: linhas.pedidos }).length

  return { emRota, entreguesNoMes, prontosParaCarregar, previstasHoje }
}
