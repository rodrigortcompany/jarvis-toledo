// OS DOIS IMPRESSOS NO TOPO (Rodrigo, 14/09/2026: "os botões Orçamento Simples e
// Orçamento completo devem ficar aqui: AMBOS").

import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { BotoesImprimirOrcamento } from './botoes-imprimir-orcamento'

afterEach(cleanup)

describe('🔴 simples e completo, lado a lado', () => {
  it('os dois botões existem, cada um abre a SUA versão já pedindo a impressão', () => {
    render(<BotoesImprimirOrcamento negocioId="neg-1" />)
    const simples = screen.getByRole('link', { name: '🖨 Orçamento simples' })
    const completo = screen.getByRole('link', { name: '🖨 Orçamento completo' })
    expect(simples.getAttribute('href')).toBe('/orcamento/neg-1?modelo=simples&imprimir=1')
    expect(completo.getAttribute('href')).toBe('/orcamento/neg-1?modelo=completo&imprimir=1')
    // Aba nova: a vendedora não perde a tela do negócio.
    expect(simples.getAttribute('target')).toBe('_blank')
    expect(completo.getAttribute('target')).toBe('_blank')
  })

  it('pedido liberado diz "Pedido" — a palavra segue o documento', () => {
    render(<BotoesImprimirOrcamento negocioId="neg-1" palavra="Pedido" />)
    expect(screen.getByRole('link', { name: '🖨 Pedido simples' })).toBeTruthy()
    expect(screen.getByRole('link', { name: '🖨 Pedido completo' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: /Orçamento/ })).toBeNull()
  })
})
