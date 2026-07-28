'use client'

// Aviso do canto superior direito que pode ser FECHADO — e volta sozinho depois.
//
// PEDIDO (Rodrigo, 28/07/2026): "nas notificações em cima, colocar um x pra poder
// fechar... mais a cada 2 horas ele volta a aparecer".
//
// O "volta a aparecer" é a parte importante: são avisos de dinheiro (pedido
// travado esperando liberação, entrega saindo sem receber). Fechar de vez seria
// deixar o problema sumir da tela sem ter sumido da operação. Por isso o fechar é
// SONECA, não descarte.
//
// O estado vive no localStorage do navegador: é preferência de tela, não dado da
// empresa — não vale uma coluna no banco nem um round-trip.

import { useEffect, useState } from 'react'

const DUAS_HORAS_MS = 2 * 60 * 60 * 1000

function chave(id: string): string {
  return `toledo:aviso-dispensado:${id}`
}

export function AvisoDispensavel({ id, children }: { id: string; children: React.ReactNode }) {
  // Começa OCULTO e só aparece depois de conferir o localStorage: renderizar e
  // sumir logo em seguida faria o aviso "piscar" em toda navegação.
  const [visivel, setVisivel] = useState(false)

  useEffect(() => {
    try {
      const salvo = window.localStorage.getItem(chave(id))
      const desde = salvo ? Number(salvo) : 0
      const aindaNaSoneca = Number.isFinite(desde) && Date.now() - desde < DUAS_HORAS_MS
      setVisivel(!aindaNaSoneca)
    } catch {
      setVisivel(true) // navegador sem localStorage: melhor mostrar que esconder
    }
  }, [id])

  function dispensar() {
    try {
      window.localStorage.setItem(chave(id), String(Date.now()))
    } catch {
      // sem localStorage o aviso volta no próximo carregamento — aceitável
    }
    setVisivel(false)
  }

  if (!visivel) return null

  return (
    <div className="pointer-events-auto relative">
      {children}
      <button
        type="button"
        onClick={dispensar}
        aria-label="Fechar aviso por 2 horas"
        title="Fechar — volta a aparecer em 2 horas"
        className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full border border-gray-300 bg-white text-gray-500 shadow-sm transition hover:bg-gray-100 hover:text-gray-800"
      >
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>
  )
}
