'use client'

// A BARRA DA TELA DO ORÇAMENTO — some na impressão.
//
// 🔴 DOIS BOTÕES, DOIS DOCUMENTOS (Rodrigo, 14/09/2026): "dois botões para
// imprimir o orçamento, duas páginas totalmente diferentes — uma simples, que é
// exatamente como está hoje, e uma mais completa", com a apresentação da Toledo
// antes dos valores.
//
// O botão da versão que está na tela imprime na hora. O da outra versão troca a
// tela para ela (`?modelo=`) e imprime quando ela terminar de carregar
// (`ImprimirAoAbrir`) — imprimir antes das imagens chegarem levaria a capa sem
// logo para o PDF.

import { useEffect, useRef } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'

export type ModeloOrcamento = 'simples' | 'completo'

export function BarraOrcamento({ voltarHref, titulo, modelo }: { voltarHref: string; titulo: string; modelo: ModeloOrcamento }) {
  const router = useRouter()
  const caminho = usePathname()

  function imprimir(alvo: ModeloOrcamento) {
    if (alvo === modelo) {
      window.print()
      return
    }
    router.push(`${caminho}?modelo=${alvo}&imprimir=1`)
  }

  return (
    <div className="orc-toolbar sticky top-0 z-40 flex flex-wrap items-center justify-between gap-3 bg-gray-900 px-4 py-3 text-white lg:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <Link href={voltarHref} className="shrink-0 rounded-lg border border-white/25 px-3 py-1.5 text-sm font-semibold transition hover:bg-white/10">
          ← Voltar
        </Link>
        <span className="truncate font-semibold">{titulo}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="hidden text-xs text-white/60 sm:inline">
          Na tela: {modelo === 'completo' ? 'completo (apresentação + orçamento)' : 'simples'}
        </span>
        <BotaoModelo ativo={modelo === 'simples'} onClick={() => imprimir('simples')}>
          🖨 Imprimir simples
        </BotaoModelo>
        <BotaoModelo ativo={modelo === 'completo'} onClick={() => imprimir('completo')}>
          🖨 Imprimir completo
        </BotaoModelo>
      </div>
    </div>
  )
}

function BotaoModelo({ ativo, onClick, children }: { ativo: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={ativo}
      className={`rounded-lg px-3.5 py-1.5 text-sm font-semibold transition ${
        ativo ? 'bg-verde text-white hover:bg-verde-escuro' : 'border border-white/30 text-white hover:bg-white/10'
      }`}
    >
      {children}
    </button>
  )
}

/**
 * Imprime assim que a versão pedida terminou de carregar — imagens e fontes —,
 * e tira o `imprimir=1` do endereço para um F5 não abrir a impressão de novo.
 */
export function ImprimirAoAbrir({ modelo }: { modelo: ModeloOrcamento }) {
  const router = useRouter()
  const caminho = usePathname()
  const feito = useRef(false)

  useEffect(() => {
    if (feito.current) return
    feito.current = true
    let vivo = true
    const imagens = Array.from(document.images).map((img) => (img.complete ? Promise.resolve() : img.decode().catch(() => undefined)))
    void Promise.all([...imagens, document.fonts?.ready]).then(() => {
      if (!vivo) return
      router.replace(`${caminho}?modelo=${modelo}`, { scroll: false })
      window.print()
    })
    return () => {
      vivo = false
    }
  }, [caminho, modelo, router])

  return null
}
