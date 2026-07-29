'use client'

// Seletor de telas por setor — o coração da tela de Cargos.
//
// Client Component só pelo que precisa ser interativo: marcar/desmarcar em
// bloco e a contagem ao vivo. O que vale é o que chega no servidor (name=telas),
// que revalida tudo contra o catálogo antes de gravar.

import { useState } from 'react'
import { SETORES } from '@/app/painel/nav'

export function SeletorTelas({ marcadas, desabilitado = false }: { marcadas: string[]; desabilitado?: boolean }) {
  const [sel, setSel] = useState<Set<string>>(new Set(marcadas))

  function alternar(href: string) {
    setSel((s) => {
      const n = new Set(s)
      if (n.has(href)) n.delete(href)
      else n.add(href)
      return n
    })
  }

  function alternarSetor(hrefs: string[], marcar: boolean) {
    setSel((s) => {
      const n = new Set(s)
      for (const h of hrefs) (marcar ? n.add(h) : n.delete(h)) as unknown
      return n
    })
  }

  return (
    <div className={desabilitado ? 'pointer-events-none opacity-50' : undefined}>
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-bold uppercase tracking-wide text-gray-400">Telas liberadas</span>
        <span className="rounded-full bg-verde/10 px-2 py-0.5 text-xs font-bold text-verde-escuro">
          {sel.size} de {SETORES.reduce((a, s) => a + s.itens.length, 0)}
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {SETORES.map((setor) => {
          const hrefs = setor.itens.map((i) => i.href)
          const todas = hrefs.every((h) => sel.has(h))
          return (
            <div key={setor.key} className="rounded-lg border border-gray-200 p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-grafite">{setor.label}</span>
                <button
                  type="button"
                  onClick={() => alternarSetor(hrefs, !todas)}
                  className="text-[11px] font-semibold text-verde-escuro hover:underline"
                >
                  {todas ? 'desmarcar' : 'marcar tudo'}
                </button>
              </div>
              <ul className="space-y-1">
                {setor.itens.map((item) => (
                  <li key={item.href}>
                    <label className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-sm text-gray-700 hover:bg-gray-50">
                      <input
                        type="checkbox"
                        name="telas"
                        value={item.href}
                        checked={sel.has(item.href)}
                        onChange={() => alternar(item.href)}
                        className="h-4 w-4 rounded border-gray-300 text-verde focus:ring-verde"
                      />
                      {item.label}
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </div>
    </div>
  )
}
