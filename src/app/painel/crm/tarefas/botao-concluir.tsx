'use client'

// Ações de uma tarefa na agenda "Para hoje" (Client Component — clique + refresh).
// Concluir / Adiar (reagendar) / Excluir. Cada mutação vai por uma server action
// (guard + ehDono + auditar no topo). Aqui só há interação; nada de server import.

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { alternarTarefa, reagendarTarefa, excluirTarefa } from '@/app/painel/crm/actions'
import { cls } from '@/components/ui'

export function AcoesTarefa({ atividadeId, dataTarefa }: { atividadeId: string; dataTarefa: string | null }) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  const [adiando, setAdiando] = useState(false)
  const [novaData, setNovaData] = useState(dataTarefa ? String(dataTarefa).slice(0, 10) : '')

  function rodar(fn: () => Promise<{ ok: boolean; msg: string }>) {
    setErro(null)
    iniciar(async () => {
      const r = await fn()
      if (!r.ok) {
        setErro(r.msg)
        return
      }
      router.refresh()
    })
  }

  function reagendar() {
    if (!novaData) {
      setErro('Escolha a nova data.')
      return
    }
    setAdiando(false)
    rodar(() => reagendarTarefa({ atividade_id: atividadeId, data_tarefa: novaData }))
  }

  function excluir() {
    if (!window.confirm('Excluir esta tarefa? Não dá pra desfazer.')) return
    rodar(() => excluirTarefa(atividadeId))
  }

  const btn = 'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition disabled:opacity-50'

  return (
    <div className="flex shrink-0 flex-col items-end gap-1">
      {adiando ? (
        <div className="flex items-center gap-1.5">
          <input
            type="date"
            value={novaData}
            onChange={(e) => setNovaData(e.target.value)}
            className="rounded-lg border border-gray-300 px-2 py-1 text-xs focus:border-verde focus:outline-none focus:ring-2 focus:ring-verde/30"
          />
          <button type="button" onClick={reagendar} disabled={pendente} className={cls(btn, 'bg-verde text-white hover:bg-verde-escuro')}>
            OK
          </button>
          <button type="button" onClick={() => setAdiando(false)} className={cls(btn, 'border border-gray-300 bg-white text-gray-600 hover:bg-gray-50')}>
            ✕
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => rodar(() => alternarTarefa(atividadeId))}
            disabled={pendente}
            aria-label="Concluir tarefa"
            className={cls(btn, 'border border-verde/40 bg-verde-claro text-verde-escuro hover:border-verde hover:bg-verde hover:text-white')}
          >
            <span className={cls('grid h-4 w-4 place-items-center rounded border border-current text-[10px] leading-none', pendente && 'animate-pulse')}>
              {pendente ? '' : '✓'}
            </span>
            Concluir
          </button>
          <button
            type="button"
            onClick={() => setAdiando(true)}
            disabled={pendente}
            className={cls(btn, 'border border-gray-300 bg-white text-gray-600 hover:bg-gray-50')}
          >
            Adiar
          </button>
          <button
            type="button"
            onClick={excluir}
            disabled={pendente}
            aria-label="Excluir tarefa"
            className={cls(btn, 'border border-gray-200 bg-white text-gray-400 hover:border-red-300 hover:bg-red-50 hover:text-red-600')}
          >
            ✕
          </button>
        </div>
      )}
      {erro && <span className="max-w-52 text-right text-[11px] font-medium text-red-600">{erro}</span>}
    </div>
  )
}
