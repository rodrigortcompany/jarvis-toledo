import { describe, it, expect } from 'vitest'
import {
  ROTULO_SITUACAO,
  carteiraDeClientes,
  donaDoCliente,
  historicoDoCliente,
  podeVerCliente,
  situacaoDaCompra,
  type ClienteBase,
  type NegocioDoCliente,
  type PedidoDoCliente,
} from './clientes-ganhos'

const cli = (id: string, nome: string, dona: string | null, telefones: string[] = []): ClienteBase => ({ id, nome, telefones, vendedor_dono_id: dona })
const neg = (p: Partial<NegocioDoCliente> & { id: string; cliente_id: string }): NegocioDoCliente => ({
  vendedor_id: null,
  etapa: 'ORCAMENTO',
  ganho_em: null,
  perdido_em: null,
  motivo_perda: null,
  criado_em: '2026-09-01T12:00:00Z',
  valor_estimado: null,
  pedido_id: null,
  ...p,
})
const ped = (id: string, valor: number, extra: Partial<PedidoDoCliente> = {}): PedidoDoCliente => ({
  id,
  numero: 10001,
  criado_em: '2026-09-01T12:00:00Z',
  liberado_em: null,
  valor_total: valor,
  status_pagamento: 'PENDENTE',
  ...extra,
})

describe('carteiraDeClientes — só quem virou cliente GANHO', () => {
  const clientes = [cli('c1', 'Construtora Alfa', 'julia'), cli('c2', 'Obra Beta', 'julia'), cli('c3', 'Casa Gama', 'milene')]
  const negocios = [
    neg({ id: 'n1', cliente_id: 'c1', vendedor_id: 'julia', etapa: 'VENDIDO', ganho_em: '2026-09-02T10:00:00Z', pedido_id: 'p1' }),
    neg({ id: 'n2', cliente_id: 'c1', vendedor_id: 'julia', etapa: 'VENDIDO', ganho_em: '2026-09-10T10:00:00Z', pedido_id: 'p2' }),
    // Orçamento em aberto: ainda não é cliente ganho.
    neg({ id: 'n3', cliente_id: 'c2', vendedor_id: 'julia', etapa: 'ORCAMENTO', valor_estimado: 5000 }),
    neg({ id: 'n4', cliente_id: 'c3', vendedor_id: 'milene', etapa: 'VENDIDO', ganho_em: '2026-09-05T10:00:00Z', pedido_id: 'p3' }),
  ]
  const pedidos = [ped('p1', 1000), ped('p2', 3000), ped('p3', 2500)]

  it('🔴 a vendedora vê só os DELA, e só os ganhos', () => {
    const r = carteiraDeClientes({ clientes, negocios, pedidos, escopo: 'julia' })
    expect(r.map((c) => c.id)).toEqual(['c1'])
    expect(r[0]).toMatchObject({ nome: 'Construtora Alfa', donaId: 'julia', compras: 2, totalComprado: 4000, ticketMedio: 2000 })
    expect(r[0].primeiraCompra).toBe('2026-09-02T10:00:00Z')
    expect(r[0].ultimaCompra).toBe('2026-09-10T10:00:00Z')
  })

  it('gestão vê todos, do que comprou por último para o mais antigo, e filtra por vendedora', () => {
    expect(carteiraDeClientes({ clientes, negocios, pedidos, escopo: null }).map((c) => c.id)).toEqual(['c1', 'c3'])
    expect(carteiraDeClientes({ clientes, negocios, pedidos, escopo: null, vendedoras: ['milene'] }).map((c) => c.id)).toEqual(['c3'])
  })

  it('busca por nome (sem acento, sem caixa) e por telefone só com números', () => {
    const lista = [cli('c1', 'Construção São João', 'julia', ['(19) 99999-1234'])]
    const n = [neg({ id: 'n1', cliente_id: 'c1', vendedor_id: 'julia', etapa: 'VENDIDO', ganho_em: '2026-09-02T10:00:00Z' })]
    expect(carteiraDeClientes({ clientes: lista, negocios: n, pedidos: [], escopo: null, busca: 'sao joao' })).toHaveLength(1)
    expect(carteiraDeClientes({ clientes: lista, negocios: n, pedidos: [], escopo: null, busca: '999991234' })).toHaveLength(1)
    expect(carteiraDeClientes({ clientes: lista, negocios: n, pedidos: [], escopo: null, busca: 'alfa' })).toHaveLength(0)
  })

  it('venda sem pedido vale pelo valor do negócio — nunca some da soma', () => {
    const n = [neg({ id: 'n1', cliente_id: 'c1', vendedor_id: 'julia', etapa: 'VENDIDO', ganho_em: '2026-09-02T10:00:00Z', valor_estimado: 750 })]
    expect(carteiraDeClientes({ clientes, negocios: n, pedidos: [], escopo: 'julia' })[0].totalComprado).toBe(750)
  })
})

describe('donaDoCliente', () => {
  it('é a dona do cadastro; sem dona, quem fez a primeira venda', () => {
    const ganhos = [
      neg({ id: 'b', cliente_id: 'c', vendedor_id: 'milene', ganho_em: '2026-09-09T00:00:00Z' }),
      neg({ id: 'a', cliente_id: 'c', vendedor_id: 'julia', ganho_em: '2026-09-01T00:00:00Z' }),
    ]
    expect(donaDoCliente(cli('c', 'X', 'creuza'), ganhos)).toBe('creuza')
    expect(donaDoCliente(cli('c', 'X', null), ganhos)).toBe('julia')
    expect(donaDoCliente(cli('c', 'X', null), [])).toBeNull()
  })

  it('🔴 cliente sem dona nenhuma não é de vendedora nenhuma — só a gestão vê', () => {
    expect(podeVerCliente('julia', null)).toBe(false)
    expect(podeVerCliente(null, null)).toBe(true)
    expect(podeVerCliente('julia', 'julia')).toBe(true)
    expect(podeVerCliente('julia', 'milene')).toBe(false)
  })
})

describe('situacaoDaCompra', () => {
  const base = { liberado_em: '2026-09-02T00:00:00Z', retirado_em: null, cliente_retira: false, sem_producao: false, statusOps: [] as string[], statusCargas: [] as string[] }
  it('segue a venda do Ganho até a entrega', () => {
    expect(situacaoDaCompra({ ...base, liberado_em: null })).toBe('AGUARDANDO_LIBERACAO')
    expect(situacaoDaCompra(base)).toBe('LIBERADO')
    expect(situacaoDaCompra({ ...base, statusOps: ['PENDENTE', 'FINALIZADO'] })).toBe('EM_PRODUCAO')
    expect(situacaoDaCompra({ ...base, statusOps: ['FINALIZADO'] })).toBe('PRONTO')
    expect(situacaoDaCompra({ ...base, sem_producao: true })).toBe('PRONTO')
    expect(situacaoDaCompra({ ...base, statusOps: ['FINALIZADO'], statusCargas: ['EM_ROTA'] })).toBe('EM_ROTA')
    expect(situacaoDaCompra({ ...base, statusOps: ['FINALIZADO'], statusCargas: ['CANCELADO', 'ENTREGUE'] })).toBe('ENTREGUE')
    expect(situacaoDaCompra({ ...base, cliente_retira: true, retirado_em: '2026-09-12T00:00:00Z' })).toBe('RETIRADO')
  })

  it('carga cancelada não conta como saída', () => {
    expect(situacaoDaCompra({ ...base, statusOps: ['FINALIZADO'], statusCargas: ['CANCELADO'] })).toBe('PRONTO')
  })

  it('toda situação tem rótulo', () => {
    for (const s of ['AGUARDANDO_LIBERACAO', 'LIBERADO', 'EM_PRODUCAO', 'PRONTO', 'EM_ROTA', 'ENTREGUE', 'RETIRADO'] as const) {
      expect(ROTULO_SITUACAO[s]).toBeTruthy()
    }
  })
})

describe('historicoDoCliente', () => {
  it('separa compras (ganhos, da mais nova para a mais antiga) de negócios em aberto e perdidos', () => {
    const negocios = [
      neg({ id: 'g1', cliente_id: 'c', etapa: 'VENDIDO', ganho_em: '2026-08-01T00:00:00Z', pedido_id: 'p1' }),
      neg({ id: 'g2', cliente_id: 'c', etapa: 'VENDIDO', ganho_em: '2026-09-01T00:00:00Z', pedido_id: 'p2' }),
      neg({ id: 'a1', cliente_id: 'c', etapa: 'NEGOCIACAO', valor_estimado: 900 }),
      neg({ id: 'x1', cliente_id: 'c', etapa: 'PERDIDO', perdido_em: '2026-07-01T00:00:00Z', motivo_perda: 'PRECO' }),
    ]
    const h = historicoDoCliente(negocios, [ped('p1', 1000), ped('p2', 2000)])
    expect(h.compras.map((c) => c.negocio.id)).toEqual(['g2', 'g1'])
    expect(h.compras[0].valor).toBe(2000)
    expect(h.emAberto.map((n) => n.id)).toEqual(['a1'])
    expect(h.perdidos.map((n) => n.id)).toEqual(['x1'])
    expect(h.resumo).toMatchObject({ compras: 2, totalComprado: 3000, ticketMedio: 1500, primeiraCompra: '2026-08-01T00:00:00Z', ultimaCompra: '2026-09-01T00:00:00Z' })
  })
})
