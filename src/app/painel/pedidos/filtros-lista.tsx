'use client'

// FILTROS DA LISTA (orçamentos e pedidos) — aplicam SOZINHOS, sem botão.
//
// Mesmo padrão de /painel/crm/filtros-funil.tsx, pelo mesmo motivo (Rodrigo,
// 29/07/2026: "quando clicar no filtro, já deve filtrar IMEDIATO"). O botão
// "Filtrar" tinha sobrado só nesta tela.
//
// O componente serve às DUAS listas — a base da URL vem por prop, porque
// orçamento e pedido são a mesma tabela vista de dois lados.

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Input, Select } from '@/components/ui'

const ESPERA_DIGITACAO_MS = 350

export interface EstadoFiltrosLista {
  q: string
  status: string
  origem: string
}

export function FiltrosLista({ base, inicial }: { base: string; inicial: EstadoFiltrosLista }) {
  const router = useRouter()
  const [f, setF] = useState<EstadoFiltrosLista>(inicial)
  const ultimaUrl = useRef<string | null>(null)
  const primeiraVez = useRef(true)

  useEffect(() => {
    if (primeiraVez.current) {
      primeiraVez.current = false
      return
    }
    const p = new URLSearchParams()
    for (const [k, v] of Object.entries(f)) if (v.trim() !== '') p.set(k, v.trim())
    const url = p.toString() ? `${base}?${p}` : base
    if (url === ultimaUrl.current) return

    const t = setTimeout(() => {
      ultimaUrl.current = url
      router.replace(url, { scroll: false })
    }, ESPERA_DIGITACAO_MS)
    return () => clearTimeout(t)
  }, [f, base, router])

  const set = (k: keyof EstadoFiltrosLista) => (v: string) => setF((s) => ({ ...s, [k]: v }))
  const limpo = Object.values(f).every((v) => v.trim() === '')

  return (
    <div className="flex flex-wrap items-end gap-3 mb-4">
      <label className="block">
        <span className="block text-xs font-semibold text-gray-500 mb-1">Busca (nº do orçamento, NF, cliente ou telefone)</span>
        <Input
          value={f.q}
          onChange={(e) => set('q')(e.target.value)}
          placeholder="Nº do orçamento, nº da NF, cliente ou telefone"
          className="w-72"
          autoComplete="off"
        />
      </label>

      <label className="block">
        <span className="block text-xs font-semibold text-gray-500 mb-1">Pagamento</span>
        <Select value={f.status} onChange={(e) => set('status')(e.target.value)} className="w-44">
          <option value="">Todos</option>
          <option value="PENDENTE">Pendente</option>
          <option value="PARCIAL">Parcial</option>
          <option value="PAGO">Pago</option>
        </Select>
      </label>

      <label className="block">
        <span className="block text-xs font-semibold text-gray-500 mb-1">Origem</span>
        <Select value={f.origem} onChange={(e) => set('origem')(e.target.value)} className="w-44">
          <option value="">Todas</option>
          <option value="MANUAL">Manual</option>
          <option value="IMPORTADO_PDF">Importado PDF</option>
          <option value="CRM">CRM</option>
        </Select>
      </label>

      {!limpo && (
        <button
          type="button"
          onClick={() => setF({ q: '', status: '', origem: '' })}
          className="rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
        >
          Limpar
        </button>
      )}
    </div>
  )
}
