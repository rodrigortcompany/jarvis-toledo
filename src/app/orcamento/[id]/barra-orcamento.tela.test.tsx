// A IMPRESSÃO AO TROCAR DE MODELO — o botão "Imprimir completo" leva para a
// outra versão e imprime sozinho quando ela termina de carregar.

import { describe, it, expect, afterEach, vi, beforeEach } from 'vitest'
import { render, cleanup, waitFor } from '@testing-library/react'
import { ImprimirAoAbrir } from './barra-orcamento'

vi.mock('next/navigation', () => ({
  usePathname: () => '/orcamento/neg-1',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}))

let impressoes = 0

beforeEach(() => {
  impressoes = 0
  vi.spyOn(window, 'print').mockImplementation(() => {
    impressoes++
  })
  window.history.replaceState(null, '', '/orcamento/neg-1?modelo=simples&imprimir=1')
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('🔴 imprimir ao abrir', () => {
  it('imprime uma vez e tira o imprimir=1 do endereço — um F5 não abre a impressão de novo', async () => {
    render(<ImprimirAoAbrir modelo="simples" />)
    await waitFor(() => expect(impressoes).toBe(1))
    expect(window.location.search).toBe('?modelo=simples')
  })

  it('🔴 simples e depois completo na mesma aba: as DUAS imprimem', async () => {
    // O componente continua montado entre as trocas. Com uma trava booleana, a
    // segunda troca não imprimia — visto no navegador em 14/09/2026.
    const { rerender } = render(<ImprimirAoAbrir modelo="simples" />)
    await waitFor(() => expect(impressoes).toBe(1))

    window.history.replaceState(null, '', '/orcamento/neg-1?modelo=completo&imprimir=1')
    rerender(<ImprimirAoAbrir modelo="completo" />)
    await waitFor(() => expect(impressoes).toBe(2))
    expect(window.location.search).toBe('?modelo=completo')
  })

  it('re-render do mesmo modelo não imprime de novo', async () => {
    const { rerender } = render(<ImprimirAoAbrir modelo="completo" />)
    await waitFor(() => expect(impressoes).toBe(1))
    rerender(<ImprimirAoAbrir modelo="completo" />)
    await new Promise((r) => setTimeout(r, 30))
    expect(impressoes).toBe(1)
  })
})
