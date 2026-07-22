import { describe, it, expect } from 'vitest'
import { saldoConta, saldoConsolidado, totaisMovimento } from './tesouraria'

describe('tesouraria', () => {
  it('saldo da conta = inicial + entradas − saídas', () => {
    expect(
      saldoConta(1000, [
        { tipo: 'ENTRADA', valor: 500 },
        { tipo: 'SAIDA', valor: 200 },
        { tipo: 'SAIDA', valor: 50.5 },
      ]),
    ).toBe(1249.5)
  })
  it('saldo pode ficar negativo (conta estourada)', () => {
    expect(saldoConta(100, [{ tipo: 'SAIDA', valor: 300 }])).toBe(-200)
  })
  it('ignora valores inválidos', () => {
    expect(saldoConta(0, [{ tipo: 'ENTRADA', valor: NaN }, { tipo: 'ENTRADA', valor: 10 }])).toBe(10)
  })
  it('saldo consolidado soma as contas', () => {
    expect(saldoConsolidado([1249.5, -200, 1000])).toBe(2049.5)
  })
  it('totais separa entradas e saídas e líquido', () => {
    const t = totaisMovimento([
      { tipo: 'ENTRADA', valor: 1000 },
      { tipo: 'ENTRADA', valor: 500 },
      { tipo: 'SAIDA', valor: 300 },
    ])
    expect(t).toEqual({ entradas: 1500, saidas: 300, liquido: 1200 })
  })
})
