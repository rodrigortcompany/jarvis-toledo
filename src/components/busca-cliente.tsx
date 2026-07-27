'use client'

// BUSCA DE CLIENTE EXISTENTE — mapa mental 1.1: "Campo de Busca por cliente
// existente → Celular, Nome".
//
// Kaique, na call: "ela digita o celular e vai filtrando na hora".
// Rodrigo: "fiz isso pra Ana, ela tem 300 pacientes, ficou muito bom".
//
// Filtra em memória sobre a lista JÁ carregada no escopo da vendedora (o servidor
// nunca manda carteira alheia — o anti-IDOR do CRM continua de pé). Sem round-trip:
// o resultado aparece enquanto digita, que é exatamente o que foi pedido.

import { useMemo, useRef, useState } from 'react'
import { cls } from '@/components/ui'
import { filtrarClientes, telefonePrincipal, type ClienteBuscavel } from '@/domain/busca-cliente'

export type { ClienteBuscavel }

const MAX_VISIVEL = 40

export function BuscaCliente({
  clientes,
  valor,
  onEscolher,
  autoFocus,
}: {
  clientes: ClienteBuscavel[]
  valor: string
  onEscolher: (id: string) => void
  autoFocus?: boolean
}) {
  const [busca, setBusca] = useState('')
  const [aberto, setAberto] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)

  const escolhido = useMemo(() => clientes.find((c) => c.id === valor) ?? null, [clientes, valor])
  const achados = useMemo(() => filtrarClientes(clientes, busca), [clientes, busca])
  const visiveis = achados.slice(0, MAX_VISIVEL)

  // Já escolhido: mostra o cartão do cliente com um botão para trocar.
  if (escolhido && !aberto) {
    const tel = telefonePrincipal(escolhido)
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg border border-verde/40 bg-verde/5 px-3 py-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-bold text-grafite">{escolhido.nome}</div>
          {tel && <div className="truncate text-xs text-gray-500">{tel}</div>}
        </div>
        <button
          type="button"
          onClick={() => {
            onEscolher('')
            setBusca('')
            setAberto(true)
          }}
          className="shrink-0 rounded-md border border-gray-300 bg-white px-2.5 py-1 text-xs font-semibold text-gray-600 transition hover:bg-gray-50"
        >
          Trocar
        </button>
      </div>
    )
  }

  return (
    <div ref={boxRef} className="relative">
      <input
        type="text"
        value={busca}
        autoFocus={autoFocus}
        onChange={(e) => {
          setBusca(e.target.value)
          setAberto(true)
        }}
        onFocus={() => setAberto(true)}
        placeholder="Digite o nome ou o celular…"
        inputMode="text"
        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-verde focus:outline-none focus:ring-1 focus:ring-verde"
      />

      {aberto && (
        <div className="absolute z-30 mt-1 max-h-64 w-full overflow-auto rounded-lg border border-gray-200 bg-white shadow-lg">
          {clientes.length === 0 ? (
            <p className="px-3 py-2.5 text-sm text-gray-500">Nenhum cliente na sua carteira ainda.</p>
          ) : visiveis.length === 0 ? (
            <p className="px-3 py-2.5 text-sm text-gray-500">
              Nenhum cliente encontrado. Use <strong>Contato novo</strong> para cadastrar.
            </p>
          ) : (
            <>
              {visiveis.map((c) => {
                const tel = telefonePrincipal(c)
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      onEscolher(c.id)
                      setAberto(false)
                    }}
                    className={cls(
                      'block w-full border-b border-gray-100 px-3 py-2 text-left transition last:border-b-0 hover:bg-verde/10',
                    )}
                  >
                    <span className="block truncate text-sm font-semibold text-grafite">{c.nome}</span>
                    {tel && <span className="block truncate text-xs text-gray-500">{tel}</span>}
                  </button>
                )
              })}
              {achados.length > MAX_VISIVEL && (
                <p className="px-3 py-2 text-xs text-gray-400">
                  Mostrando {MAX_VISIVEL} de {achados.length} — refine a busca.
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
