'use client'

// Filtro de período dos dashboards (Client Component — navega por searchParams).
// último mês / mês atual / 30 dias (padrão) / personalizado. Só importa domínio
// puro (PERIODOS) e o ui — nada de server.
import { useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { PERIODOS } from '@/domain/dashboard'
import { Btn, Select } from '@/components/ui'

const rotuloData = 'mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-500'
const inputData = 'rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-verde focus:outline-none focus:ring-2 focus:ring-verde/30'

export function FiltroPeriodo() {
  const router = useRouter()
  const sp = useSearchParams()
  const path = usePathname()

  const [tipo, setTipo] = useState(sp.get('periodo') ?? '30d')
  const [de, setDe] = useState(sp.get('de') ?? '')
  const [ate, setAte] = useState(sp.get('ate') ?? '')

  function aplicar(novoTipo: string, d?: string, a?: string) {
    // Parte dos params ATUAIS: trocar o período não pode derrubar o filtro de
    // vendedora do painel comercial (que vive no mesmo querystring).
    const p = new URLSearchParams(sp.toString())
    p.delete('de')
    p.delete('ate')
    p.set('periodo', novoTipo)
    if (novoTipo === 'custom') {
      if (d) p.set('de', d)
      if (a) p.set('ate', a)
    }
    router.push(`${path}?${p.toString()}`)
  }

  function onSelect(v: string) {
    setTipo(v)
    if (v !== 'custom') aplicar(v)
  }

  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="block">
        <span className={rotuloData}>Período</span>
        <Select value={tipo} onChange={(e) => onSelect(e.target.value)} className="w-48">
          {PERIODOS.map((p) => (
            <option key={p.valor} value={p.valor}>
              {p.rotulo}
            </option>
          ))}
        </Select>
      </label>
      {tipo === 'custom' && (
        <>
          <label className="block">
            <span className={rotuloData}>De</span>
            <input type="date" value={de} onChange={(e) => setDe(e.target.value)} className={inputData} />
          </label>
          <label className="block">
            <span className={rotuloData}>Até</span>
            <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} className={inputData} />
          </label>
          <Btn type="button" variante="secundario" onClick={() => aplicar('custom', de, ate)} disabled={!de || !ate}>
            Aplicar
          </Btn>
        </>
      )}
    </div>
  )
}
