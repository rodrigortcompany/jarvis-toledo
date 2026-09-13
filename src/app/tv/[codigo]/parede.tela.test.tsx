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
  vendasMes: { realizado: 120_000, meta: 200_000, percentual: 60, noRitmo: true, frase: 'No ritmo' },
  producao: { emProducao: 3, naFila: 7, produzidoM2: 1234.5, maquinasFora: 1, maquinas: [{ nome: 'TM40', operando: false }] },
}

describe('a parede gira sozinha', () => {
  it('🔴 começa na primeira tela e vira sozinha no tempo configurado', () => {
    vi.useFakeTimers()
    render(<Parede inicial={{ ...DADOS }} codigo="ABC234" />)
    expect(document.body.textContent).toMatch(/VENDAS DO MÊS/i)
    // Sem esta linha o teste passaria à toa se "Produção" aparecesse em
    // qualquer lugar da primeira tela (rodapé, legenda) — ele não provaria a virada.
    expect(document.body.textContent).not.toMatch(/PRODUÇÃO/i)
    act(() => {
      vi.advanceTimersByTime(20_000)
    })
    expect(document.body.textContent).toMatch(/PRODUÇÃO/i)
  })

  it('🔴 o rodapé diz em qual tela está — sem isso ninguém sabe se travou', () => {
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
    entregas: { emRota: 2, entreguesNoMes: 14, aguardandoCarga: 5, previstasHoje: 0 },
    funil: [{ etapa: 'Novo lead', valor: 50_000, quantidade: 10 }],
    financeiro: { aReceber: 80_000, vencido: 12_345, recebidoNoMes: 40_000 },
    estoque: { abaixoDoMinimo: 0, itens: [] },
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
      vendasMes: { realizado: 345_678, meta: 200_000, percentual: 172.8, noRitmo: true, frase: 'Bateu' },
    }
    // Resposta de mentira em vez de `new Response`: o corpo de um Response de
    // verdade é lido por stream, e com relógio falso a leitura pode nunca terminar.
    const buscar = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => novo })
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
})
