import { describe, it, expect } from 'vitest'
import {
  somaBaixas,
  saldoAPagar,
  statusPorPago,
  statusTitulo,
  estaEmAberto,
  diasAteVencimento,
  faixaVencimento,
  totalEmAberto,
  resumoAgenda,
} from './conta-pagar'

describe('conta-pagar — baixas e saldo', () => {
  it('soma baixas com 2 casas e ignora inválidos', () => {
    expect(somaBaixas([{ valor: 100.5 }, { valor: 49.5 }])).toBe(150)
    expect(somaBaixas([{ valor: NaN }, { valor: 10 }])).toBe(10)
  })
  it('saldo a pagar nunca negativo', () => {
    expect(saldoAPagar(300, 1000)).toBe(700)
    expect(saldoAPagar(1000, 1000)).toBe(0)
    expect(saldoAPagar(1200, 1000)).toBe(0)
  })
  it('status por pago com tolerância de meio centavo', () => {
    expect(statusPorPago(0, 1000)).toBe('ABERTO')
    expect(statusPorPago(400, 1000)).toBe('PARCIAL')
    expect(statusPorPago(999.999, 1000)).toBe('PAGO')
  })
})

describe('conta-pagar — status exibido por vencimento', () => {
  it('PAGO e CANCELADO não viram VENCIDO', () => {
    expect(statusTitulo('PAGO', '2020-01-01', '2026-07-22')).toBe('PAGO')
    expect(statusTitulo('CANCELADO', '2020-01-01', '2026-07-22')).toBe('CANCELADO')
  })
  it('ABERTO com vencimento no passado vira VENCIDO', () => {
    expect(statusTitulo('ABERTO', '2026-07-21', '2026-07-22')).toBe('VENCIDO')
    expect(statusTitulo('PARCIAL', '2026-07-21', '2026-07-22')).toBe('VENCIDO')
  })
  it('ABERTO com vencimento futuro/hoje continua ABERTO', () => {
    expect(statusTitulo('ABERTO', '2026-07-22', '2026-07-22')).toBe('ABERTO')
    expect(statusTitulo('ABERTO', '2026-08-01', '2026-07-22')).toBe('ABERTO')
    expect(statusTitulo('ABERTO', null, '2026-07-22')).toBe('ABERTO')
  })
  it('estaEmAberto', () => {
    expect(estaEmAberto('ABERTO')).toBe(true)
    expect(estaEmAberto('PARCIAL')).toBe(true)
    expect(estaEmAberto('PAGO')).toBe(false)
    expect(estaEmAberto('CANCELADO')).toBe(false)
  })
})

describe('conta-pagar — vencimento e agenda', () => {
  it('dias até vencimento (UTC, sem drift)', () => {
    expect(diasAteVencimento('2026-07-29', '2026-07-22')).toBe(7)
    expect(diasAteVencimento('2026-07-20', '2026-07-22')).toBe(-2)
    expect(diasAteVencimento(null, '2026-07-22')).toBeNull()
  })
  it('faixa de vencimento', () => {
    expect(faixaVencimento('2026-07-20', '2026-07-22')).toBe('VENCIDO')
    expect(faixaVencimento('2026-07-22', '2026-07-22')).toBe('HOJE')
    expect(faixaVencimento('2026-07-27', '2026-07-22')).toBe('ATE_7D')
    expect(faixaVencimento('2026-08-10', '2026-07-22')).toBe('ATE_30D')
    expect(faixaVencimento('2026-09-30', '2026-07-22')).toBe('FUTURO')
  })
  it('total em aberto soma só ABERTO/PARCIAL', () => {
    const titulos = [
      { vencimento: '2026-07-20', saldo: 1000, armazenado: 'ABERTO' as const },
      { vencimento: '2026-07-25', saldo: 500, armazenado: 'PARCIAL' as const },
      { vencimento: '2026-07-10', saldo: 0, armazenado: 'PAGO' as const },
      { vencimento: '2026-07-10', saldo: 300, armazenado: 'CANCELADO' as const },
    ]
    expect(totalEmAberto(titulos)).toBe(1500)
  })
  it('resumo da agenda agrupa por faixa', () => {
    const hoje = '2026-07-22'
    const titulos = [
      { vencimento: '2026-07-20', saldo: 1000, armazenado: 'ABERTO' as const },
      { vencimento: '2026-07-22', saldo: 200, armazenado: 'ABERTO' as const },
      { vencimento: '2026-07-27', saldo: 300, armazenado: 'PARCIAL' as const },
      { vencimento: '2026-07-10', saldo: 999, armazenado: 'PAGO' as const },
    ]
    const r = resumoAgenda(titulos, hoje)
    expect(r.VENCIDO).toEqual({ n: 1, valor: 1000 })
    expect(r.HOJE).toEqual({ n: 1, valor: 200 })
    expect(r.ATE_7D).toEqual({ n: 1, valor: 300 })
    expect(r.FUTURO).toEqual({ n: 0, valor: 0 })
  })
})
