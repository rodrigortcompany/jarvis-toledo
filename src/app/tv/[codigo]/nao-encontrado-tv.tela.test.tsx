// A TELA DE "NÃO CONSEGUI ABRIR" DA PAREDE — sozinha, sem operador, decide
// tentar de novo. Sem este teste, um reload que nunca dispara prende a TV na
// tela de erro do Next até alguém subir na escada e apertar F5 na mão.

import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, cleanup, act } from '@testing-library/react'
import { NaoEncontradoTv, INTERVALO_RECARGA_MS } from './nao-encontrado-tv'
import NaoEncontradoPadrao from './not-found'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('a TV que não abriu tenta de novo sozinha', () => {
  it('🔴 não diz "código inválido" nem "parede desligada" — resolverCodigoTv responde igual pros três casos, e esta tela cobre um quarto (banco fora do ar)', () => {
    render(<NaoEncontradoTv recarregar={() => {}} />)
    const texto = document.body.textContent ?? ''
    expect(texto).toMatch(/tentando de novo/i)
    expect(texto).not.toMatch(/código inválido/i)
    expect(texto).not.toMatch(/parede desligada/i)
  })

  it('recarrega sozinha depois de 60 segundos — o rate limit (10/min por IP) aguenta um reload por minuto', () => {
    vi.useFakeTimers()
    const recarregar = vi.fn()
    render(<NaoEncontradoTv recarregar={recarregar} />)
    expect(recarregar).not.toHaveBeenCalled()

    act(() => {
      vi.advanceTimersByTime(INTERVALO_RECARGA_MS - 1)
    })
    expect(recarregar).not.toHaveBeenCalled()

    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(recarregar).toHaveBeenCalledTimes(1)
  })

  it('o not-found.tsx que o Next usa é exatamente esta tela — só o `default` sai de lá (export a mais quebra a validação de página)', () => {
    render(<NaoEncontradoPadrao />)
    expect(document.body.textContent).toMatch(/tentando de novo/i)
  })
})
