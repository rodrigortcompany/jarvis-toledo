// A PAREDE DA FÁBRICA, RENDERIZADA E DEIXADA RODANDO SOZINHA.
//
// 🔴 POR QUE EXISTE: ninguém opera a TV. Tudo que numa tela comum seria clique
// aqui é TEMPO — a parede vira sozinha, lê de novo sozinha e diz sozinha em que
// tela está. Se a rotação travar ou a leitura nova não entrar, a fábrica olha
// número parado achando que é o de agora, e nada dá erro.

import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, cleanup, act } from '@testing-library/react'
import type { DadosTv } from '@/app/api/tv/[codigo]/payload'
import type { ChavePainelTv } from '@/domain/painel-tv'
import { Parede } from './parede'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const DADOS: DadosTv = {
  empresa: 'Toledo Metais',
  lidoEm: '2026-09-13T14:00:00.000Z',
  segundosPorTela: 20,
  telas: ['VENDAS_MES', 'PRODUCAO'],
  vendasMes: { realizado: 120_000, meta: 200_000, percentual: 60, noRitmo: true, ritmoPct: 43.3, falta: 80_000 },
  producao: { emProducao: 3, naFila: 7, produzidoM2: 1234.5, maquinasFora: 1, maquinas: [{ nome: 'TM40', operando: false }] },
}

describe('a parede gira sozinha', () => {
  it('🔴 começa na primeira tela e vira sozinha no tempo configurado', () => {
    vi.useFakeTimers()
    render(<Parede inicial={{ ...DADOS }} codigo="ABC234" />)
    expect(document.body.textContent).toMatch(/VENDAS DO MÊS/i)
    // Sem esta linha o teste passaria à toa se "Produção" aparecesse em
    // qualquer lugar da primeira tela (cabeçalho, faixa, legenda) — ele não provaria a virada.
    expect(document.body.textContent).not.toMatch(/PRODUÇÃO/i)
    act(() => {
      vi.advanceTimersByTime(20_000)
    })
    expect(document.body.textContent).toMatch(/PRODUÇÃO/i)
  })

  it('🔴 o cabeçalho diz em qual tela está — sem isso ninguém sabe se travou', () => {
    render(<Parede inicial={{ ...DADOS }} codigo="ABC234" />)
    expect(document.body.textContent).toMatch(/1\s*\/\s*2/)
  })

  it('uma tela só não fica trocando de lugar consigo mesma', () => {
    vi.useFakeTimers()
    render(<Parede inicial={{ ...DADOS, telas: ['PRODUCAO'] }} codigo="ABC234" />)
    act(() => {
      vi.advanceTimersByTime(60_000)
    })
    expect(document.body.textContent).toMatch(/PRODUÇÃO/i)
  })
})

describe('cada painel ligado desenha a sua tela', () => {
  // 🔴 A escolha do componente mora num `switch` por chave. Um caso esquecido
  // cai no `default`, que diz "não consegui ler" — com o pacote CERTO na mão.
  // Nada dá erro: a fábrica só vê um aviso de falha que não é falha.
  const COM_OS_SEIS: DadosTv = {
    ...DADOS,
    entregas: { emRota: 2, entreguesNoMes: 14, prontosParaCarregar: 5, previstasHoje: 0 },
    funil: [{ etapa: 'Novo lead', valor: 50_000, quantidade: 10 }],
    financeiro: { aReceber: 80_000, vencido: 12_345, recebidoNoMes: 40_000 },
    estoque: { abaixoDoMinimo: 0, comMinimo: 5, itens: [] },
  }
  const CASOS: [ChavePainelTv, RegExp][] = [
    ['ENTREGAS', /nenhuma prevista para hoje/i],
    ['FUNIL', /Novo lead/],
    ['FINANCEIRO', /R\$\s?12\.345/],
    ['ESTOQUE', /tudo acima do mínimo/i],
  ]
  for (const [chave, marca] of CASOS) {
    it(`${chave} com pacote mostra o painel, não o aviso de leitura`, () => {
      render(<Parede inicial={{ ...COM_OS_SEIS, telas: [chave] }} codigo="ABC234" />)
      expect(document.body.textContent).toMatch(marca)
      expect(document.body.textContent).not.toMatch(/não consegui ler/i)
    })
  }
})

describe('a parede lê de novo sem piscar e sem inventar', () => {
  it('🔴 painel ligado que não foi lido diz que não leu — não desenha R$ 0', () => {
    // `vendasMes` ausente é o que o servidor manda quando a leitura daquele
    // painel falhou. Mostrar zero ali seria afirmar que a empresa não vendeu.
    const { vendasMes: _fora, ...semVendas } = DADOS
    render(<Parede inicial={{ ...semVendas, telas: ['VENDAS_MES'] }} codigo="ABC234" />)
    expect(document.body.textContent).toMatch(/VENDAS DO MÊS/i)
    expect(document.body.textContent).toMatch(/não consegui ler/i)
    expect(document.body.textContent).not.toMatch(/R\$\s?0\b/)
  })

  it('🔴 a leitura nova entra quando chega, e uma leitura que falha não apaga a tela', async () => {
    vi.useFakeTimers()
    const novo: DadosTv = {
      ...DADOS,
      telas: ['VENDAS_MES'],
      lidoEm: '2026-09-13T14:03:00.000Z',
      vendasMes: { realizado: 345_678, meta: 200_000, percentual: 172.8, noRitmo: true, ritmoPct: 43.3, falta: 0 },
    }
    // Resposta de mentira em vez de `new Response`: o corpo de um Response de
    // verdade é lido por stream, e com relógio falso a leitura pode nunca terminar.
    const buscar = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => novo })
      .mockRejectedValueOnce(new Error('rede caiu'))
    vi.stubGlobal('fetch', buscar)

    render(<Parede inicial={{ ...DADOS, telas: ['VENDAS_MES'] }} codigo="ABC234" />)
    expect(document.body.textContent).toMatch(/120\.000/)

    // Antes dos 3 minutos ninguém bate na rota: a primeira pintura veio do servidor.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3 * 60_000 - 1)
    })
    expect(buscar).not.toHaveBeenCalled()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1)
    })
    expect(buscar).toHaveBeenCalledWith('/api/tv/ABC234', { cache: 'no-store' })
    expect(document.body.textContent).toMatch(/345\.678/)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3 * 60_000)
    })
    expect(buscar).toHaveBeenCalledTimes(2)
    expect(document.body.textContent).toMatch(/345\.678/)
  })

  it('🔴 pacote torto não entra: segundos por tela fora da régua e lidoEm que não é data mantêm a tela', async () => {
    // `segundosPorTela: 0` virava um `setTimeout(…, 0)` em laço — a parede
    // girando sem parar; `lidoEm` que não é data passava pela guarda de ordem
    // (NaN < x é falso) e gravava "Invalid Date" no cabeçalho.
    vi.useFakeTimers()
    const torto = (extra: Partial<DadosTv>): DadosTv => ({
      ...DADOS,
      telas: ['VENDAS_MES'],
      vendasMes: { realizado: 999_999, meta: 200_000, percentual: 500, noRitmo: true, ritmoPct: 43.3, falta: 0 },
      ...extra,
    })
    const buscar = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => torto({ lidoEm: '2026-09-13T14:03:00.000Z', segundosPorTela: 0 }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => torto({ lidoEm: '2026-09-13T14:06:00.000Z', segundosPorTela: 3 }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => torto({ lidoEm: 'ontem' }) })
    vi.stubGlobal('fetch', buscar)

    render(<Parede inicial={{ ...DADOS, telas: ['VENDAS_MES'] }} codigo="ABC234" />)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(9 * 60_000)
    })
    expect(buscar).toHaveBeenCalledTimes(3)
    expect(document.body.textContent).toMatch(/120\.000/)
    expect(document.body.textContent).not.toMatch(/999\.999/)
    expect(document.body.textContent).not.toMatch(/Invalid Date/)
  })

  it('🔴 404 no polling recarrega a página — a parede desligada ou com código trocado sai do ar', async () => {
    // Antes o 404 era tratado como falha passageira: a TV seguia mostrando os
    // números por até 6h depois de o Kaique apertar "Desligar", e a tela de
    // admin prometia "o link não abre".
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404, json: async () => ({}) }))
    const recarregar = vi.fn()
    render(<Parede inicial={{ ...DADOS, telas: ['VENDAS_MES'] }} codigo="ABC234" recarregar={recarregar} />)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3 * 60_000)
    })
    expect(recarregar).toHaveBeenCalledTimes(1)
  })

  it('🔴 503 e 429 no polling NÃO recarregam e mantêm o dado — falha passageira não é revogação', async () => {
    vi.useFakeTimers()
    const buscar = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({}) })
      .mockResolvedValueOnce({ ok: false, status: 429, json: async () => ({}) })
    vi.stubGlobal('fetch', buscar)
    const recarregar = vi.fn()
    render(<Parede inicial={{ ...DADOS, telas: ['VENDAS_MES'] }} codigo="ABC234" recarregar={recarregar} />)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(6 * 60_000)
    })
    expect(buscar).toHaveBeenCalledTimes(2)
    expect(recarregar).not.toHaveBeenCalled()
    expect(document.body.textContent).toMatch(/120\.000/)
  })

  it('🔴 resposta atrasada da rede não faz o dado regredir', async () => {
    const inicioMs = Date.parse('2026-09-13T14:00:00.000Z')
    vi.useFakeTimers({ now: inicioMs })

    // A 1ª resposta (chega no polling dos 3min) já é a MAIS NOVA. A 2ª (chega
    // no polling dos 6min) é uma leitura MAIS VELHA que a rede da fábrica
    // entregou fora de ordem — achado da revisão da Task 3. Sem a checagem de
    // ordem, ela sobrescreveria a leitura mais nova e o número voltaria.
    const vendas = (realizado: number) => ({ realizado, meta: 200_000, percentual: 50, noRitmo: true, ritmoPct: 43.3, falta: 100_000 })
    const maisNovo: DadosTv = { ...DADOS, telas: ['VENDAS_MES'], lidoEm: new Date(inicioMs + 3 * 60_000).toISOString(), vendasMes: vendas(345_678) }
    const maisVelho: DadosTv = { ...DADOS, telas: ['VENDAS_MES'], lidoEm: new Date(inicioMs + 1 * 60_000).toISOString(), vendasMes: vendas(111_111) }
    const buscar = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => maisNovo })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => maisVelho })
    vi.stubGlobal('fetch', buscar)

    render(<Parede inicial={{ ...DADOS, telas: ['VENDAS_MES'], lidoEm: '2026-09-13T14:00:00.000Z' }} codigo="ABC234" />)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3 * 60_000)
    })
    expect(document.body.textContent).toMatch(/345\.678/)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3 * 60_000)
    })
    expect(buscar).toHaveBeenCalledTimes(2)
    // Ainda mostra a leitura MAIS NOVA — a atrasada foi descartada.
    expect(document.body.textContent).toMatch(/345\.678/)
    expect(document.body.textContent).not.toMatch(/111\.111/)
  })
})

describe('a parede avisa quando o dado envelhece — Task 6', () => {
  it('🔴 sem leitura boa por 30 minutos aparece a faixa "Dado parado desde" e o painel apaga — e os dois somem quando uma leitura boa chega', async () => {
    const inicioMs = Date.parse('2026-09-13T14:00:00.000Z')
    vi.useFakeTimers({ now: inicioMs })
    const buscar = vi.fn().mockRejectedValue(new Error('rede caiu'))
    vi.stubGlobal('fetch', buscar)

    render(<Parede inicial={{ ...DADOS, lidoEm: '2026-09-13T14:00:00.000Z' }} codigo="ABC234" />)
    expect(document.body.textContent).not.toMatch(/Dado parado/i)

    // Passa dos 30 minutos e o fetch mockado só falha — nenhuma leitura boa chega.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(31 * 60_000)
    })
    // Caixa normal, não caixa alta (achado `all-caps-body`), com a hora do dado.
    expect(document.body.textContent).toMatch(/Dado parado desde 11:00 — confira a internet da TV/)
    // O número velho perde a autoridade: a área do painel apaga.
    expect(document.querySelector('main')?.style.opacity).toBe('0.45')

    // Agora o fetch volta a responder com uma leitura fresca...
    const fresco: DadosTv = { ...DADOS, lidoEm: new Date(inicioMs + 31 * 60_000).toISOString() }
    buscar.mockResolvedValue({ ok: true, status: 200, json: async () => fresco })

    // ...e o próximo polling (até 3 minutos depois) traz ela para a tela.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3 * 60_000)
    })
    expect(document.body.textContent).not.toMatch(/Dado parado/i)
    expect(document.querySelector('main')?.style.opacity).toBe('1')
  })

  it('🔴 entre 6 e 30 minutos sem leitura boa, o cabeçalho troca por uma etiqueta "DADO DAS HH:MM" (sem a faixa vermelha)', async () => {
    const inicioMs = Date.parse('2026-09-13T14:00:00.000Z')
    vi.useFakeTimers({ now: inicioMs })
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('rede caiu')))

    render(<Parede inicial={{ ...DADOS, lidoEm: '2026-09-13T14:00:00.000Z' }} codigo="ABC234" />)
    // FRESCO não mostra a hora da leitura: era "15:51" duas vezes no cabeçalho.
    expect(document.body.textContent).not.toMatch(/Dado das|Lido às/i)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(8 * 60_000)
    })
    expect(document.body.textContent).toMatch(/Dado das 11:00/i)
    expect(document.body.textContent).not.toMatch(/Dado parado/i)
  })
})

describe('🔴 a recarga de 6h só acontece com rede — sem internet, a página de erro do navegador não se recupera', () => {
  it('sem rede na hora marcada NÃO recarrega; quando a sonda volta a responder, recarrega', async () => {
    vi.useFakeTimers()
    const buscar = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    vi.stubGlobal('fetch', buscar)
    const recarregar = vi.fn()
    render(<Parede inicial={{ ...DADOS, telas: ['VENDAS_MES'] }} codigo="ABC234" recarregar={recarregar} />)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(6 * 60 * 60_000)
    })
    expect(recarregar).not.toHaveBeenCalled()
    expect(buscar).toHaveBeenCalledWith('/api/tv/ABC234', { cache: 'no-store' })

    // A rede volta: qualquer resposta HTTP serve de prova.
    buscar.mockResolvedValue({ ok: false, status: 503, json: async () => ({}) })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3 * 60_000)
    })
    expect(recarregar).toHaveBeenCalledTimes(1)
  })
})

describe('🔴 o aviso de dado velho mede pelo relógio DA TV, não pelo do servidor', () => {
  // `lidoEm` vem do relógio do SERVIDOR. Comparar com o `Date.now()` da TV
  // mistura dois relógios: TV adiantada 1h mostrava faixa vermelha com a leitura
  // acabando de chegar; TV atrasada nunca mostrava aviso nenhum.
  it('TV com o relógio 1h adiantado e leitura que acabou de chegar continua FRESCO', () => {
    const lidoEmMs = Date.parse('2026-09-13T14:00:00.000Z')
    vi.useFakeTimers({ now: lidoEmMs + 60 * 60_000 })
    render(<Parede inicial={{ ...DADOS, lidoEm: new Date(lidoEmMs).toISOString() }} codigo="ABC234" />)
    act(() => {
      vi.advanceTimersByTime(30_000)
    })
    expect(document.body.textContent).not.toMatch(/Dado parado/i)
    expect(document.body.textContent).not.toMatch(/Dado atrasado|DADO DAS/i)
  })

  it('TV com o relógio 1h ATRASADO e 31 minutos locais sem leitura boa vai para PARADO', async () => {
    const lidoEmMs = Date.parse('2026-09-13T14:00:00.000Z')
    vi.useFakeTimers({ now: lidoEmMs - 60 * 60_000 })
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('rede caiu')))
    render(<Parede inicial={{ ...DADOS, lidoEm: new Date(lidoEmMs).toISOString() }} codigo="ABC234" />)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(31 * 60_000)
    })
    expect(document.body.textContent).toMatch(/Dado parado/i)
  })
})

describe('wake lock não pode derrubar a parede — Task 6', () => {
  afterEach(() => {
    // @ts-expect-error -- devolve o navigator do jsdom (sem wakeLock) para não vazar entre testes
    delete navigator.wakeLock
  })

  it('🔴 API que falha não derruba a parede, e avisa só uma vez mesmo com mais de uma tentativa', async () => {
    const pedir = vi.fn().mockRejectedValue(new Error('negado pela política do navegador'))
    Object.defineProperty(navigator, 'wakeLock', { value: { request: pedir }, configurable: true })
    const avisar = vi.spyOn(console, 'warn').mockImplementation(() => {})

    render(<Parede inicial={{ ...DADOS }} codigo="ABC234" />)
    await act(async () => {
      await Promise.resolve()
    })

    // A aba esconde e volta a ficar visível: reação a `visibilitychange`
    // tenta de novo (o navegador solta o lock ao esconder a aba).
    await act(async () => {
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
      await Promise.resolve()
    })

    expect(document.body.textContent).toMatch(/VENDAS DO MÊS/i) // a parede segue no ar
    expect(pedir).toHaveBeenCalledTimes(2) // montou + voltou a ficar visível
    expect(avisar).toHaveBeenCalledTimes(1) // um aviso só, não um por tentativa

    avisar.mockRestore()
  })
})

describe('🔴 a faixa de alarme aparece em QUALQUER tela — B2', () => {
  // Com seis painéis girando, a máquina parada só aparecia 1/6 do tempo: quem
  // passava de empilhadeira tinha uma chance em seis de ver.
  const faixa = () => document.querySelector<HTMLElement>('[role="status"][aria-label="Alarmes"]')

  it('com máquina parada e a tela de Vendas no ar, a faixa mostra a máquina; na tela de Produção, não repete', () => {
    vi.useFakeTimers()
    render(<Parede inicial={{ ...DADOS }} codigo="ABC234" />)
    expect(document.body.textContent).toMatch(/VENDAS DO MÊS/i)
    expect(faixa()?.textContent).toMatch(/Máquina parada: TM40/)

    act(() => {
      vi.advanceTimersByTime(20_000)
    })
    expect(document.body.textContent).toMatch(/PRODUÇÃO/i)
    // O painel de produção já desenha a máquina, maior: a faixa não repete.
    expect(faixa()?.textContent ?? '').not.toMatch(/TM40/)
  })

  it('junta os alarmes dos painéis ligados: máquinas, materiais e vencido', () => {
    render(
      <Parede
        inicial={{
          ...DADOS,
          telas: ['VENDAS_MES', 'PRODUCAO', 'ESTOQUE', 'FINANCEIRO'],
          producao: { ...DADOS.producao!, maquinasFora: 5, maquinas: ['TM40/980', 'TM25/1020', 'Perfiladeira 3', 'P4', 'P5'].map((nome) => ({ nome, operando: false })) },
          estoque: { abaixoDoMinimo: 7, comMinimo: 9, itens: [] },
          financeiro: { aReceber: 80_000, vencido: 12_345, recebidoNoMes: 0 },
        }}
        codigo="ABC234"
      />,
    )
    const texto = faixa()?.textContent ?? ''
    expect(texto).toMatch(/Máquinas paradas: TM40\/980, TM25\/1020/)
    // Conta pelo total: o que não coube na faixa vira "+N", não some.
    expect(texto).toMatch(/\+\d/)
    expect(texto).toMatch(/7 materiais abaixo do mínimo/)
    expect(texto).toMatch(/R\$\s?12\.345 vencido/)
  })

  it('🔴 vencido só com o FINANCEIRO ligado — dinheiro não vaza para a faixa de uma parede sem financeiro', () => {
    render(
      <Parede
        inicial={{ ...DADOS, telas: ['VENDAS_MES'], producao: undefined, financeiro: { aReceber: 0, vencido: 99_999, recebidoNoMes: 0 } }}
        codigo="ABC234"
      />,
    )
    expect(document.body.textContent).not.toMatch(/99\.999/)
    expect(faixa()).toBeNull()
  })

  it('sem alarme, a faixa não aparece — mas o espaço dela continua reservado', () => {
    const { container } = render(<Parede inicial={{ ...DADOS, producao: { ...DADOS.producao!, maquinasFora: 0, maquinas: [] } }} codigo="ABC234" />)
    expect(faixa()).toBeNull()
    const reservado = container.querySelector('main')?.nextElementSibling as HTMLElement | null
    expect(reservado?.style.height).toMatch(/calc/)
  })
})

describe('🔴 a barra da rotação é a do rodapé da parede do RastreIA — e anda por transform', () => {
  it('fica no rodapé, fina (3px), em verde neon, e anda por transform (não por width)', () => {
    vi.useFakeTimers()
    const { container } = render(<Parede inicial={{ ...DADOS }} codigo="ABC234" />)
    act(() => {
      vi.advanceTimersByTime(5_000)
    })
    const barra = container.querySelector<HTMLElement>('footer [style*="scaleX"]')
    expect(barra).not.toBeNull()
    expect(barra?.style.background).toBe('var(--tv-verde)')
    expect(barra?.style.transform).toBe('scaleX(0.25)')
    expect(barra?.style.width).toBe('')
    expect((barra?.parentElement as HTMLElement | null)?.style.height).toBe('3px')
    // O cabeçalho não carrega mais barra de rotação.
    expect(container.querySelector('header [style*="scaleX"]')).toBeNull()
  })

  it('o cabeçalho abre com "AO VIVO" pulsando e diz a tela e a hora da leitura', () => {
    render(<Parede inicial={{ ...DADOS }} codigo="ABC234" />)
    const cabecalho = document.querySelector('header')
    expect(cabecalho?.textContent).toMatch(/Ao vivo/)
    expect(cabecalho?.textContent).toMatch(/Tela 1 de \d+/)
    expect(cabecalho?.textContent).toMatch(/Lido \d{2}:\d{2}/)
    expect(cabecalho?.querySelector('.tv-pulso')).not.toBeNull()
  })
})
