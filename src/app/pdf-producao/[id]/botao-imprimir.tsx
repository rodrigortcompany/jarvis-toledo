'use client'

// Botão de imprimir do print-view. Ao imprimir a folha do PCP, o pedido entra
// "Em produção" sozinho (marcarPedidoEmProducao, best-effort) — a impressão abre
// primeiro; ao fechar o diálogo, as OPs pendentes do pedido avançam no Kanban.

import { Btn } from '@/components/ui'
import { marcarPedidoEmProducao } from '@/app/painel/pcp/actions'

export function BotaoImprimir({ pedidoId }: { pedidoId?: string }) {
  function imprimir() {
    window.print()
    if (pedidoId) marcarPedidoEmProducao(pedidoId).catch(() => {})
  }
  return (
    <Btn type="button" variante="primario" onClick={imprimir}>
      Imprimir
    </Btn>
  )
}
