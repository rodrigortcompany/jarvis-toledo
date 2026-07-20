import { describe, it, expect } from 'vitest'
import { podeAvancarRomaneio, proximoStatus, eventoNotifDoStatus, ocupacaoPeso } from './romaneio'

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
