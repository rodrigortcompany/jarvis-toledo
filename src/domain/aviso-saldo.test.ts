import { describe, it, expect } from 'vitest'
import { avisoFinanceiro, avisoVendedor, type PedidoSaindo } from './aviso-saldo'

const ana = 'v-ana'
const bia = 'v-bia'

const base: PedidoSaindo[] = [
  { pedido_id: 'p1', numero: 10001, cliente: 'Construtora Horizonte', vendedor_id: ana, saldo: 1500 },
  { pedido_id: 'p2', numero: 10002, cliente: 'José Aparecido', vendedor_id: bia, saldo: 800.5 },
  { pedido_id: 'p3', numero: 10003, cliente: 'Agropecuária', vendedor_id: ana, saldo: 0 }, // quitado
  { pedido_id: 'p4', numero: 10004, cliente: 'MS Metalúrgica', vendedor_id: null, saldo: 300 },
]

describe('avisoFinanceiro — o financeiro vê a operação inteira', () => {
  it('lista só os pedidos com saldo em aberto', () => {
    const r = avisoFinanceiro(base)
    expect(r.pedidos.map((p) => p.numero)).toEqual([10001, 10002, 10004])
  })

  it('soma o total a receber das entregas de hoje', () => {
    expect(avisoFinanceiro(base).totalSaldo).toBe(2600.5)
  })

  it('pedido quitado não vira alerta', () => {
    expect(avisoFinanceiro(base).pedidos.some((p) => p.numero === 10003)).toBe(false)
  })

  it('saldo de centavo residual não vira alerta', () => {
    const r = avisoFinanceiro([{ pedido_id: 'x', numero: 1, cliente: null, vendedor_id: ana, saldo: 0.004 }])
    expect(r.pedidos).toHaveLength(0)
  })

  it('lista vazia devolve total zero, não NaN', () => {
    expect(avisoFinanceiro([])).toEqual({ pedidos: [], totalSaldo: 0 })
  })

  it('não perde centavos na soma', () => {
    const r = avisoFinanceiro([
      { pedido_id: 'a', numero: 1, cliente: null, vendedor_id: ana, saldo: 0.1 },
      { pedido_id: 'b', numero: 2, cliente: null, vendedor_id: ana, saldo: 0.2 },
    ])
    expect(r.totalSaldo).toBe(0.3)
  })
})

describe('avisoVendedor — cada uma só vê a dela (anti-IDOR)', () => {
  it('Ana vê os pedidos da Ana', () => {
    expect(avisoVendedor(base, ana).pedidos.map((p) => p.numero)).toEqual([10001])
  })

  it('Bia vê os da Bia — e NUNCA os da Ana', () => {
    const r = avisoVendedor(base, bia)
    expect(r.pedidos.map((p) => p.numero)).toEqual([10002])
    expect(r.pedidos.some((p) => p.vendedor_id === ana)).toBe(false)
  })

  it('pedido sem vendedor atribuído não aparece para ninguém', () => {
    expect(avisoVendedor(base, ana).pedidos.some((p) => p.numero === 10004)).toBe(false)
    expect(avisoVendedor(base, bia).pedidos.some((p) => p.numero === 10004)).toBe(false)
  })

  it('vendedor sem id não recebe aviso (melhor silêncio que aviso do colega)', () => {
    expect(avisoVendedor(base, null)).toEqual({ pedidos: [], totalSaldo: 0 })
  })

  it('vendedor sem pendência não recebe aviso', () => {
    expect(avisoVendedor(base, 'v-ninguem').pedidos).toHaveLength(0)
  })

  it('o total do vendedor é só o dele, não o da casa', () => {
    expect(avisoVendedor(base, ana).totalSaldo).toBe(1500)
    expect(avisoVendedor(base, bia).totalSaldo).toBe(800.5)
  })

  it('pedido quitado da própria vendedora também não aparece', () => {
    expect(avisoVendedor(base, ana).pedidos.some((p) => p.numero === 10003)).toBe(false)
  })
})
