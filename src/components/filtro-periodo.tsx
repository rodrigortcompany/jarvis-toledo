'use client'

// BARRA DE PERÍODO em pílulas — o filtro que o Rodrigo pediu (04/08/2026), no
// formato do print: mês atual · mês passado · 7d · 30d · 90d · 6M · YTD · 12M ·
// tudo · personalizado, com o intervalo escolhido escrito à direita.
//
// Vive em components/ (e não dentro de dashboards/) porque é usado em quatro
// telas — painel comercial, funil, orçamentos e pedidos. Uma barra por tela
// significaria quatro barras divergindo.

import { useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { PERIODOS } from '@/domain/dashboard'
import { Btn, cls } from '@/components/ui'

const inputData =
  'rounded-lg border border-gray-300 px-2.5 py-1.5 text-sm focus:border-verde focus:outline-none focus:ring-2 focus:ring-verde/30'

export function FiltroPeriodoPills({ intervaloRotulo }: { intervaloRotulo?: string }) {
  const router = useRouter()
  const sp = useSearchParams()
  const path = usePathname()

  const atual = sp.get('periodo') ?? '30d'
  const [de, setDe] = useState(sp.get('de') ?? '')
  const [ate, setAte] = useState(sp.get('ate') ?? '')

  function aplicar(tipo: string, d?: string, a?: string) {
    // Parte dos params ATUAIS: trocar o período não pode derrubar o filtro de
    // vendedora nem a busca que a pessoa já digitou.
    const p = new URLSearchParams(sp.toString())
    p.set('periodo', tipo)
    p.delete('de')
    p.delete('ate')
    if (tipo === 'custom') {
      if (d) p.set('de', d)
      if (a) p.set('ate', a)
    }
    router.push(`${path}?${p.toString()}`)
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex flex-wrap items-center gap-0.5 rounded-xl bg-gray-100 p-1">
        {PERIODOS.filter((p) => p.valor !== 'custom').map((p) => (
          <button
            key={p.valor}
            type="button"
            onClick={() => aplicar(p.valor)}
            className={cls(
              'rounded-lg px-3 py-1.5 text-sm font-semibold transition',
              atual === p.valor ? 'bg-verde text-white shadow-sm' : 'text-gray-600 hover:bg-white',
            )}
          >
            {p.rotulo}
          </button>
        ))}
        <button
          type="button"
          onClick={() => aplicar('custom', de, ate)}
          className={cls(
            'rounded-lg px-3 py-1.5 text-sm font-semibold transition',
            atual === 'custom' ? 'bg-verde text-white shadow-sm' : 'text-gray-600 hover:bg-white',
          )}
        >
          Personalizado
        </button>
      </div>

      {atual === 'custom' ? (
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" value={de} onChange={(e) => setDe(e.target.value)} className={inputData} />
          <span className="text-sm text-gray-400">até</span>
          <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} className={inputData} />
          <Btn type="button" variante="secundario" className="!py-1.5" onClick={() => aplicar('custom', de, ate)} disabled={!de || !ate}>
            Aplicar
          </Btn>
        </div>
      ) : (
        intervaloRotulo && (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 py-1.5 text-sm text-gray-500">
            📅 {intervaloRotulo}
          </span>
        )
      )}
    </div>
  )
}
