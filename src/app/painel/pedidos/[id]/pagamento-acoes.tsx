'use client'

// Botões de pagamento (PENDENTE/PARCIAL/PAGO) com CONFIRMAÇÃO no PAGO.
// PAGO é a alavanca-gatilho da cascata (auto-gera as OPs), a ação de maior
// impacto do detalhe do pedido — então pede confirmação com resumo antes de
// disparar. PENDENTE e PARCIAL não movem a produção e vão direto.

import { useEffect, useState } from 'react'
import { Btn } from '@/components/ui'

interface OpcaoPagamento {
  status: 'PENDENTE' | 'PARCIAL' | 'PAGO'
  label: string
  atual: boolean
}

export default function PagamentoAcoes({
  pedidoId,
  numero,
  valorTotal,
  opcoes,
  action,
}: {
  pedidoId: string
  numero: number
  valorTotal: string
  opcoes: OpcaoPagamento[]
  action: (formData: FormData) => void | Promise<void>
}) {
  const [confirmando, setConfirmando] = useState(false)

  // Fecha a confirmação no ESC enquanto o modal está aberto (a11y).
  useEffect(() => {
    if (!confirmando) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirmando(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [confirmando])

  const btnBase = (atual: boolean) =>
    `rounded-lg px-3.5 py-2 text-sm font-semibold border transition ${
      atual
        ? 'bg-gray-100 text-gray-400 border-gray-200 cursor-default'
        : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
    }`

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {opcoes.map((o) => {
          // PAGO (e ainda não pago): não submete direto — abre a confirmação.
          if (o.status === 'PAGO' && !o.atual) {
            return (
              <button key={o.status} type="button" onClick={() => setConfirmando(true)} className={btnBase(false)}>
                Marcar {o.label}
              </button>
            )
          }
          return (
            <form key={o.status} action={action}>
              <input type="hidden" name="pedido_id" value={pedidoId} />
              <input type="hidden" name="status" value={o.status} />
              <button disabled={o.atual} className={btnBase(o.atual)}>
                {o.atual ? `● ${o.label}` : `Marcar ${o.label}`}
              </button>
            </form>
          )
        })}
      </div>

      {confirmando && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-grafite/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <h3 className="text-base font-bold text-grafite">Confirmar pagamento</h3>
            <p className="mt-2 text-sm text-gray-600">
              Marcar o <b>Pedido Nº {numero}</b> ({valorTotal}) como <b>PAGO</b>? Isso <b>libera a produção automaticamente</b> — as
              ordens do PCP são geradas na hora.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                autoFocus
                onClick={() => setConfirmando(false)}
                className="rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
              >
                Cancelar
              </button>
              <form action={action}>
                <input type="hidden" name="pedido_id" value={pedidoId} />
                <input type="hidden" name="status" value="PAGO" />
                <Btn>Confirmar e liberar produção</Btn>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
