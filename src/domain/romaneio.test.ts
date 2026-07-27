import { describe, it, expect } from 'vitest'
import {
  podeAvancarRomaneio,
  proximoStatus,
  eventoNotifDoStatus,
  ocupacaoPeso,
  agruparPorDataPrevista,
  moverParada,
} from './romaneio'

describe('podeAvancarRomaneio', () => {
  it('avança um passo por vez', () => {
    expect(podeAvancarRomaneio('MONTANDO', 'CARREGANDO')).toBe(true)
    expect(podeAvancarRomaneio('CARREGANDO', 'EM_ROTA')).toBe(true)
    expect(podeAvancarRomaneio('EM_ROTA', 'ENTREGUE')).toBe(true)
  })
  it('não pula etapas nem volta', () => {
    expect(podeAvancarRomaneio('MONTANDO', 'EM_ROTA')).toBe(false)
    expect(podeAvancarRomaneio('EM_ROTA', 'CARREGANDO')).toBe(false)
    expect(podeAvancarRomaneio('MONTANDO', 'MONTANDO')).toBe(false)
  })
  it('cancela de qualquer status não-terminal', () => {
    expect(podeAvancarRomaneio('MONTANDO', 'CANCELADO')).toBe(true)
    expect(podeAvancarRomaneio('EM_ROTA', 'CANCELADO')).toBe(true)
    expect(podeAvancarRomaneio('ENTREGUE', 'CANCELADO')).toBe(false)
    expect(podeAvancarRomaneio('CANCELADO', 'CANCELADO')).toBe(false)
  })
})

describe('proximoStatus', () => {
  it('devolve o próximo da régua', () => {
    expect(proximoStatus('MONTANDO')).toBe('CARREGANDO')
    expect(proximoStatus('EM_ROTA')).toBe('ENTREGUE')
    expect(proximoStatus('ENTREGUE')).toBeNull()
    expect(proximoStatus('CANCELADO')).toBeNull()
  })
})

describe('eventoNotifDoStatus', () => {
  it('mapeia status → evento de notificação', () => {
    expect(eventoNotifDoStatus('CARREGANDO')).toBe('CARREGAMENTO')
    expect(eventoNotifDoStatus('EM_ROTA')).toBe('ROTA')
    expect(eventoNotifDoStatus('ENTREGUE')).toBe('ENTREGUE')
    expect(eventoNotifDoStatus('MONTANDO')).toBeNull()
    expect(eventoNotifDoStatus('CANCELADO')).toBeNull()
  })
})

describe('ocupacaoPeso', () => {
  it('calcula % e sinaliza excedido', () => {
    expect(ocupacaoPeso(6000, 12000)).toEqual({ pct: 50, excedido: false })
    expect(ocupacaoPeso(13000, 12000)).toEqual({ pct: 108.3, excedido: true })
  })
  it('sem capacidade cadastrada → 0%, não excede', () => {
    expect(ocupacaoPeso(5000, null)).toEqual({ pct: 0, excedido: false })
    expect(ocupacaoPeso(5000, 0)).toEqual({ pct: 0, excedido: false })
  })
})

describe('agruparPorDataPrevista (mapa mental 7.2)', () => {
  const r = (id: string, data_prevista: string | null) => ({ id, data_prevista })

  it('agrupa por dia e ordena cronologicamente', () => {
    const g = agruparPorDataPrevista([r('a', '2026-07-30'), r('b', '2026-07-28'), r('c', '2026-07-30')])
    expect(g.map((x) => x.data)).toEqual(['2026-07-28', '2026-07-30'])
    expect(g[1].itens.map((x) => x.id)).toEqual(['a', 'c'])
  })

  it('cargas sem data vão para um grupo próprio no FIM (não somem)', () => {
    const g = agruparPorDataPrevista([r('x', null), r('y', '2026-07-28')])
    expect(g[0].data).toBe('2026-07-28')
    expect(g[1].data).toBeNull()
    expect(g[1].itens.map((x) => x.id)).toEqual(['x'])
  })

  it('atravessa a virada de ano na ordem certa', () => {
    const g = agruparPorDataPrevista([r('a', '2027-01-02'), r('b', '2026-12-30')])
    expect(g.map((x) => x.data)).toEqual(['2026-12-30', '2027-01-02'])
  })

  it('lista vazia devolve nenhum grupo', () => {
    expect(agruparPorDataPrevista([])).toEqual([])
  })
})

describe('moverParada — ordem de entrega manual (mapa mental 7.1)', () => {
  const paradas = [{ pedido_id: 'a' }, { pedido_id: 'b' }, { pedido_id: 'c' }]

  it('sobe um item', () => {
    const r = moverParada(paradas, 'b', 'cima')
    expect(r.mudou).toBe(true)
    expect(r.itens.map((p) => p.pedido_id)).toEqual(['b', 'a', 'c'])
  })

  it('desce um item', () => {
    const r = moverParada(paradas, 'b', 'baixo')
    expect(r.itens.map((p) => p.pedido_id)).toEqual(['a', 'c', 'b'])
  })

  it('o primeiro não sobe e o último não desce', () => {
    expect(moverParada(paradas, 'a', 'cima').mudou).toBe(false)
    expect(moverParada(paradas, 'c', 'baixo').mudou).toBe(false)
  })

  it('pedido que não está na carga não move nada', () => {
    const r = moverParada(paradas, 'zzz', 'cima')
    expect(r.mudou).toBe(false)
    expect(r.itens).toEqual(paradas)
  })

  it('não muta o array original', () => {
    moverParada(paradas, 'b', 'cima')
    expect(paradas.map((p) => p.pedido_id)).toEqual(['a', 'b', 'c'])
  })
})
