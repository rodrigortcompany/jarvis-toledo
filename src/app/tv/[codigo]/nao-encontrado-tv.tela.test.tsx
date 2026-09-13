// A TELA DE "NÃO CONSEGUI ABRIR" DA PAREDE — sozinha, sem operador, decide
// tentar de novo. Sem este teste, um reload que nunca dispara prende a TV na
// tela de erro do Next até alguém subir na escada e apertar F5 na mão.

import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, cleanup, act } from '@testing-library/react'
import { NaoEncontradoTv, INTERVALO_RECARGA_MS } from './nao-encontrado-tv'
import NaoEncontradoPadrao from './not-found'

/** A sonda de rede (`recarga.ts`) responde: há internet, pode recarregar. */
const comRede = () => vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200 }))

beforeEach(comRede)

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('a TV que não abriu tenta de novo sozinha', () => {
  it('🔴 não diz "código inválido", "parede desligada" nem "sem conexão" — resolverCodigoTv responde igual pros três casos, e esta tela cobre um quarto (erro de servidor)', () => {
    render(<NaoEncontradoTv recarregar={() => {}} />)
    const texto = document.body.textContent ?? ''
    expect(texto).toMatch(/Não foi possível abrir este painel agora/)
    expect(texto).toMatch(/Se continuar, avise o responsável pelo Toledo OS/)
    expect(texto).not.toMatch(/código inválido/i)
    expect(texto).not.toMatch(/desligad/i)
    expect(texto).not.toMatch(/sem conexão|internet|rede/i)
  })

  it('🔴 com o cabeçalho da parede (logo e relógio) e a HORA da próxima tentativa — frase solta no preto lia como TV travada', () => {
    vi.useFakeTimers({ now: Date.parse('2026-09-13T14:00:10.000Z') })
    render(<NaoEncontradoTv recarregar={() => {}} />)
    act(() => {})
    expect(document.querySelector('img')?.getAttribute('alt')).toBe('Toledo Metais')
    // Relógio em São Paulo (11:00) e a tentativa um minuto depois (11:01).
    expect(document.body.textContent).toMatch(/11:00/)
    expect(document.body.textContent).toMatch(/Nova tentativa às 11:01\./)
  })

  it('recarrega sozinha depois de 60 segundos — o rate limit (10/min por IP) aguenta um reload por minuto', async () => {
    vi.useFakeTimers()
    const recarregar = vi.fn()
    render(<NaoEncontradoTv recarregar={recarregar} />)
    expect(recarregar).not.toHaveBeenCalled()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(INTERVALO_RECARGA_MS - 1)
    })
    expect(recarregar).not.toHaveBeenCalled()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1)
    })
    expect(recarregar).toHaveBeenCalledTimes(1)
  })

  it('🔴 sem rede NÃO recarrega (a página de erro do navegador não tem timer) e tenta de novo no minuto seguinte', async () => {
    vi.useFakeTimers()
    const buscar = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    vi.stubGlobal('fetch', buscar)
    const recarregar = vi.fn()
    render(<NaoEncontradoTv recarregar={recarregar} />)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(INTERVALO_RECARGA_MS)
    })
    // Sem código conhecido, a sonda é a rota de saúde — pública e sem credencial.
    expect(buscar).toHaveBeenCalledWith('/api/health', { cache: 'no-store' })
    expect(recarregar).not.toHaveBeenCalled()

    buscar.mockResolvedValue({ ok: false, status: 404 })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(INTERVALO_RECARGA_MS)
    })
    expect(recarregar).toHaveBeenCalledTimes(1)
  })

  it('o not-found.tsx que o Next usa é exatamente esta tela — só o `default` sai de lá (export a mais quebra a validação de página)', () => {
    render(<NaoEncontradoPadrao />)
    expect(document.body.textContent).toMatch(/Nova tentativa/)
  })

  it('🔴 o error.tsx (banco fora do ar ao abrir a página) é a MESMA tela — erro de banco nunca vira o notFound() de código errado, e a tela não diferencia os casos', async () => {
    const { default: ErroDaParede } = await import('./error')
    render(<ErroDaParede />)
    expect(document.body.textContent).toMatch(/Não foi possível abrir este painel agora/)
    expect(document.body.textContent).toMatch(/Nova tentativa/)
  })

  it('🔴 Fix round 1 — um rerender no meio do caminho não reseta o relógio: com prop ESTÁVEL, a recarga dispara 60s do MONTAR, não 60s do rerender', async () => {
    vi.useFakeTimers()
    // A MESMA referência nos dois renders — é o que o chamador controla quando passa a prop.
    const recarregar = vi.fn()
    const { rerender } = render(<NaoEncontradoTv recarregar={recarregar} />)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(40_000)
    })
    expect(recarregar).not.toHaveBeenCalled()

    rerender(<NaoEncontradoTv recarregar={recarregar} />)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000)
    })
    // 40s + 20s = 60s do MONTAR. Se o efeito reagendasse a cada render (mesmo
    // com identidade estável), isto falharia — o relógio só bateria em 100s.
    expect(recarregar).toHaveBeenCalledTimes(1)
  })

  it('🔴 Fix round 1 — sem prop (o uso real em produção via not-found.tsx), o default precisa ter referência ESTÁVEL entre renders', async () => {
    vi.useFakeTimers()
    const reload = vi.fn()
    const localizacaoOriginal = window.location
    // Duas coisas que o jsdom NÃO deixa: espiar `location.reload` direto (a
    // propriedade não é configurável — "Cannot redefine property: reload") e
    // interceptar a chamada interna a `recarregarPadrao` via `vi.spyOn` num
    // `import * as`: o efeito lê a referência local do módulo, não o objeto
    // de exports, então o mock nunca é visto por dentro (testado — o mock
    // ficava com 0 chamadas e o jsdom acusava "Not implemented: navigation to
    // another Document", provando que a chamada real escapou por baixo).
    // Troca o `window.location` inteiro por um objeto de mentira em vez disso.
    // @ts-expect-error -- substitui só para o teste
    delete window.location
    // @ts-expect-error -- objeto de mentira, só precisa do `reload`
    window.location = { ...localizacaoOriginal, reload }

    const { rerender } = render(<NaoEncontradoTv />)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(40_000)
    })
    expect(reload).not.toHaveBeenCalled()

    // Força o componente a reavaliar o parâmetro padrão — é exatamente o
    // gatilho do defeito original (Fast Refresh, um pai que ganhe estado no
    // futuro, etc.): `recarregar = () => location.reload()` inline criava uma
    // função NOVA a cada chamada, o `[recarregar]` do efeito via a
    // identidade mudar, cancelava o `setTimeout` armado e recomeçava os 60s.
    rerender(<NaoEncontradoTv />)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000)
    })
    // 60s do MONTAR. Com o defeito original o `setTimeout` teria sido
    // reagendado no rerender (t=40) e só dispararia em t=100 — este `expect`
    // veria 0 chamadas, não 1 (ver "Fix round 1" no report para a mordida).
    expect(reload).toHaveBeenCalledTimes(1)

    // @ts-expect-error -- devolve o location de verdade para não vazar entre testes
    window.location = localizacaoOriginal
  })
})
