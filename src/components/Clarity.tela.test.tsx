// A CLARITY NÃO PODE GRAVAR A PAREDE DA TV.
//
// 🔴 POR QUE EXISTE (revisão final, 13/09/2026): a Clarity é carregada no
// layout raiz e grava a URL de cada página. Na parede, a URL é `/tv/<CÓDIGO>` —
// e o código é a CREDENCIAL de leitura dos painéis, incluindo faturamento. Ele
// ia parar no painel de um terceiro (Microsoft), visível para quem tiver acesso
// ao projeto de lá. Nada dá erro: só vaza.
//
// `next/script` vira um <script> comum aqui — o que se prova é se o componente
// decide injetar, não como o Next agenda o carregamento.

import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import type { ReactNode } from 'react'

const caminho = vi.fn<() => string>()
vi.mock('next/navigation', () => ({ usePathname: () => caminho() }))
vi.mock('next/script', () => ({
  default: ({ id, children }: { id: string; children: ReactNode }) => <script id={id}>{children}</script>,
}))

import { Clarity } from '@/components/Clarity'

afterEach(cleanup)

describe('Clarity', () => {
  it('🔴 na parede da TV (/tv/<código>) não injeta nada — a URL carrega a credencial', () => {
    caminho.mockReturnValue('/tv/ABC234')
    render(<Clarity />)
    expect(document.getElementById('ms-clarity')).toBeNull()
  })

  it('no painel do sistema continua injetando', () => {
    caminho.mockReturnValue('/painel')
    render(<Clarity />)
    expect(document.getElementById('ms-clarity')).not.toBeNull()
  })
})
