'use client'

// FILTROS DO FUNIL — aplicam SOZINHOS, sem botão.
//
// Rodrigo (29/07/2026): "quando clicar no filtro, já deve filtrar IMEDIATO, sem
// a função de apertar em Filtrar".
//
// Por que Client Component: a filtragem continua no servidor (searchParams), mas
// o estado dos campos vive AQUI. Numa navegação do App Router os Server
// Components re-renderizam e este componente permanece montado — então o texto
// que a pessoa está digitando e o cursor não se perdem a cada tecla. Com o
// <form> anterior, cada aplicação remontava tudo.
//
// Texto e valor entram com atraso (DEBOUNCE); select aplica na hora, porque
// escolher numa lista é uma decisão fechada, não algo em construção.

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Input, Select } from '@/components/ui'

const ESPERA_DIGITACAO_MS = 350

export interface EstadoFiltros {
  busca: string
  vendedor: string
  funil: string
  origem: string
  valorMin: string
  liberacao: string
}

export function FiltrosFunil({
  inicial,
  vendedoras,
  origens,
  gestao,
  tiposFunil,
}: {
  inicial: EstadoFiltros
  vendedoras: { user_id: string; nome: string }[]
  origens: string[]
  gestao: boolean
  tiposFunil: { valor: string; rotulo: string }[]
}) {
  const router = useRouter()
  const [f, setF] = useState<EstadoFiltros>(inicial)
  // Guarda o que já foi para a URL: sem isso o efeito re-navega a cada render.
  const ultimaUrl = useRef<string | null>(null)
  const primeiraVez = useRef(true)

  useEffect(() => {
    // Não navega na montagem — a página já veio filtrada do servidor.
    if (primeiraVez.current) {
      primeiraVez.current = false
      return
    }
    const p = new URLSearchParams()
    for (const [k, v] of Object.entries(f)) if (v.trim() !== '') p.set(k, v.trim())
    const url = p.toString() ? `/painel/crm?${p}` : '/painel/crm'
    if (url === ultimaUrl.current) return

    const t = setTimeout(() => {
      ultimaUrl.current = url
      // `replace` + scroll:false: filtrar não é navegar. Não empilha histórico
      // (o "voltar" continua saindo do funil) e não joga a página pro topo.
      router.replace(url, { scroll: false })
    }, ESPERA_DIGITACAO_MS)
    return () => clearTimeout(t)
  }, [f, router])

  const set = (k: keyof EstadoFiltros) => (v: string) => setF((s) => ({ ...s, [k]: v }))
  const limpo = Object.values(f).every((v) => v.trim() === '')

  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="block grow">
        <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-400">Buscar</span>
        <Input
          value={f.busca}
          onChange={(e) => set('busca')(e.target.value)}
          placeholder="Cliente, contato ou telefone…"
          className="min-w-52"
          autoComplete="off"
        />
      </label>

      {gestao && (
        <label className="block">
          <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-400">Vendedora</span>
          <Select value={f.vendedor} onChange={(e) => set('vendedor')(e.target.value)} className="w-52">
            <option value="">Todas as vendedoras</option>
            {vendedoras.map((v) => (
              <option key={v.user_id} value={v.user_id}>
                {v.nome}
              </option>
            ))}
          </Select>
        </label>
      )}

      <label className="block">
        <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-400">Funil</span>
        <Select value={f.funil} onChange={(e) => set('funil')(e.target.value)} className="w-48">
          <option value="">Os dois funis</option>
          {tiposFunil.map((t) => (
            <option key={t.valor} value={t.valor}>
              {t.rotulo}
            </option>
          ))}
        </Select>
      </label>

      {origens.length > 0 && (
        <label className="block">
          <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-400">Origem</span>
          <Select value={f.origem} onChange={(e) => set('origem')(e.target.value)} className="w-44">
            <option value="">Todas as origens</option>
            {origens.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </Select>
        </label>
      )}

      <label className="block">
        <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-400">Valor mínimo</span>
        <Input
          type="number"
          min={0}
          step={100}
          inputMode="numeric"
          value={f.valorMin}
          onChange={(e) => set('valorMin')(e.target.value)}
          placeholder="R$ 0"
          className="w-32"
        />
      </label>

      <label className="block">
        <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-400">Liberação</span>
        <Select value={f.liberacao} onChange={(e) => set('liberacao')(e.target.value)} className="w-44">
          <option value="">Todas</option>
          <option value="AGUARDANDO">⏳ Aguardando liberação</option>
          <option value="LIBERADO">✓ Liberado</option>
        </Select>
      </label>

      {!limpo && (
        <button
          type="button"
          onClick={() => setF({ busca: '', vendedor: '', funil: '', origem: '', valorMin: '', liberacao: '' })}
          className="rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
        >
          Limpar
        </button>
      )}
    </div>
  )
}
