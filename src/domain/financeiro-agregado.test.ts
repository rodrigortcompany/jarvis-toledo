import { describe, it, expect } from 'vitest'
import { intervaloPeriodo, dentroDoIntervalo, type Intervalo } from '@/domain/dashboard'
import { saldoAReceber } from '@/domain/pagamento'
import { agingPedidos, totalVencido } from '@/domain/recebivel'
import {
  agingDaCarteira,
  carteiraAReceber,
  recebidoNoPeriodo,
  totalAReceber,
  type PagamentoDoPedido,
  type PedidoFinanceiro,
  type RecebivelPrevisto,
} from '@/domain/financeiro-agregado'

// ─── COMO ERA ────────────────────────────────────────────────────────────────
// As três telas que já mostravam "a receber", "vencido" e "recebido", copiadas
// LETRA POR LETRA de f547b30 antes de a conta sair para o domínio. São os
// oráculos da equivalência: a parede entra, e nenhuma dessas telas pode mudar
// de número. Não "melhore" as cópias — elas valem por serem iguais ao antigo.

/** `dashboardFinanceiro` — `src/app/painel/dashboards/metricas.ts:219-237`. */
function dashboardFinanceiroComoEra(pedidos: PedidoFinanceiro[], pagamentos: PagamentoDoPedido[], r: Intervalo) {
  const pagoPorPedido = new Map<string, number>()
  for (const p of pagamentos) pagoPorPedido.set(p.pedido_id, (pagoPorPedido.get(p.pedido_id) ?? 0) + Number(p.valor))
  const valorEmAberto =
    Math.round(
      pedidos
        .filter((p) => p.status_pagamento !== 'PAGO')
        .reduce((a, p) => a + saldoAReceber(pagoPorPedido.get(p.id) ?? 0, Number(p.valor_total ?? 0)), 0) * 100,
    ) / 100
  const faturado =
    Math.round(
      pagamentos
        .filter((p) => p.data && dentroDoIntervalo(`${p.data}T12:00:00-03:00`, r))
        .reduce((a, p) => a + Number(p.valor), 0) * 100,
    ) / 100
  return { valorEmAberto, faturado }
}

/** Cockpit do financeiro — `src/app/painel/financeiro/page.tsx:83-102` e `:116`. */
function cockpitComoEra(pedidos: PedidoFinanceiro[], pagamentos: PagamentoDoPedido[], recebiveis: RecebivelPrevisto[], hoje: string) {
  const mes = hoje.slice(0, 7)
  const [y, m] = mes.split('-').map(Number)
  const proximo = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
  const inicioD = `${mes}-01`
  const proximoD = `${proximo}-01`

  const pagoPedido = new Map<string, number>()
  for (const p of pagamentos) pagoPedido.set(p.pedido_id, (pagoPedido.get(p.pedido_id) ?? 0) + Number(p.valor))
  const vencPedido = new Map<string, string>()
  for (const r of recebiveis) {
    if (r.status !== 'A_VENCER' && r.status !== 'PARCIAL') continue
    const a = vencPedido.get(r.pedido_id)
    if (!a || r.vencimento_previsto < a) vencPedido.set(r.pedido_id, r.vencimento_previsto)
  }
  const carteira = pedidos
    .filter((p) => p.status_pagamento !== 'PAGO')
    .map((p) => {
      const saldo = saldoAReceber(pagoPedido.get(p.id) ?? 0, Number(p.valor_total ?? 0))
      const prev = (p.previsao_entrega ?? '').slice(0, 10)
      return { vencimento: vencPedido.get(p.id) ?? (/^\d{4}-\d{2}-\d{2}$/.test(prev) ? prev : null), saldo }
    })
    .filter((x) => x.saldo > 0.005)
  const aReceber = Math.round(carteira.reduce((a, l) => a + l.saldo, 0) * 100) / 100
  const agingAR = agingPedidos(carteira, hoje)
  const vencidoAR = totalVencido(agingAR)
  const recebidoMes =
    Math.round(pagamentos.filter((p) => p.data && p.data >= inicioD && p.data < proximoD).reduce((a, p) => a + Number(p.valor), 0) * 100) / 100
  return { aReceber, agingAR, vencidoAR, recebidoMes }
}

/** Contas a receber — `src/app/painel/financeiro/a-receber/page.tsx:57-109`. */
function contasAReceberComoEra(pedidos: PedidoFinanceiro[], pagamentos: PagamentoDoPedido[], recebiveis: RecebivelPrevisto[], hoje: string) {
  const pagoPorPedido = new Map<string, number>()
  for (const p of pagamentos) pagoPorPedido.set(p.pedido_id, (pagoPorPedido.get(p.pedido_id) ?? 0) + Number(p.valor))
  const vencPorPedido = new Map<string, string>()
  for (const r of recebiveis) {
    if (r.status !== 'A_VENCER' && r.status !== 'PARCIAL') continue
    const atual = vencPorPedido.get(r.pedido_id)
    if (!atual || r.vencimento_previsto < atual) vencPorPedido.set(r.pedido_id, r.vencimento_previsto)
  }
  const carteira: { id: string; pago: number; saldo: number; vencimento: string | null }[] = []
  // A tela já lia sem os PAGO (filtro no banco): o oráculo recebe a mesma lista.
  for (const p of pedidos.filter((x) => x.status_pagamento !== 'PAGO')) {
    const saldo = saldoAReceber(pagoPorPedido.get(p.id) ?? 0, Number(p.valor_total ?? 0))
    if (saldo <= 0.005) continue
    const prev = (p.previsao_entrega ?? '').slice(0, 10)
    const venc = vencPorPedido.get(p.id) ?? (/^\d{4}-\d{2}-\d{2}$/.test(prev) ? prev : null)
    carteira.push({ id: p.id, pago: pagoPorPedido.get(p.id) ?? 0, saldo, vencimento: venc })
  }
  const totalReceber = Math.round(carteira.reduce((a, l) => a + l.saldo, 0) * 100) / 100
  const aging = agingPedidos(carteira.map((l) => ({ vencimento: l.vencimento, saldo: l.saldo })), hoje)
  const vencido = totalVencido(aging)
  return { carteira, totalReceber, aging, vencido }
}

// ─── Casos ───────────────────────────────────────────────────────────────────

function sorteador(semente: number) {
  let s = semente >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

const DIAS = ['2026-08-31', '2026-09-01', '2026-09-13', '2026-09-30', '2026-10-01', '2026-07-15', '2026-12-31', '2027-01-01']
const STATUS_PAG = ['PENDENTE', 'PARCIAL', 'PAGO']
const STATUS_REC = ['A_VENCER', 'PARCIAL', 'PAGO', 'CANCELADO']

function cenarioAleatorio(sortear: () => number) {
  const escolha = <T,>(lista: T[]) => lista[Math.floor(sortear() * lista.length)]
  const nPedidos = Math.floor(sortear() * 12)
  const pedidos: PedidoFinanceiro[] = []
  const pagamentos: PagamentoDoPedido[] = []
  const recebiveis: RecebivelPrevisto[] = []
  for (let i = 0; i < nPedidos; i++) {
    const id = `p${i}`
    const total = Math.round(sortear() * 5_000_000) / 100
    const tipoTotal = Math.floor(sortear() * 5)
    const previsoes = [null, escolha(DIAS), `${escolha(DIAS)}T10:00:00`, '13/09/2026', '']
    pedidos.push({
      id,
      status_pagamento: escolha(STATUS_PAG),
      valor_total: tipoTotal === 0 ? null : tipoTotal === 1 ? String(total) : tipoTotal === 2 ? 0 : total,
      prioridade: sortear() < 0.3,
      previsao_entrega: escolha(previsoes),
    })
    const nPag = Math.floor(sortear() * 4)
    for (let j = 0; j < nPag; j++) {
      const v = Math.round(sortear() * total * 70) / 100
      pagamentos.push({ pedido_id: sortear() < 0.9 ? id : 'orfao', valor: sortear() < 0.5 ? String(v) : v, data: sortear() < 0.15 ? null : escolha(DIAS) })
    }
    const nRec = Math.floor(sortear() * 4)
    for (let j = 0; j < nRec; j++) {
      recebiveis.push({ pedido_id: id, vencimento_previsto: escolha(DIAS), status: escolha(STATUS_REC) })
    }
  }
  return { pedidos, pagamentos, recebiveis, hoje: escolha(DIAS) }
}

const BORDAS = {
  pedidos: [
    // Pago de verdade: fora da carteira mesmo com saldo no cálculo.
    { id: 'pago', status_pagamento: 'PAGO', valor_total: 1000, prioridade: false, previsao_entrega: '2026-08-01' },
    // Pagou a mais: saldo não fica negativo, e o pedido sai da carteira.
    { id: 'pagou-a-mais', status_pagamento: 'PARCIAL', valor_total: '500.00', prioridade: true, previsao_entrega: null },
    // Duas parcelas em aberto: o vencimento é a MAIS PRÓXIMA; a paga não conta.
    { id: 'parcelado', status_pagamento: 'PARCIAL', valor_total: 3000, prioridade: false, previsao_entrega: '2026-12-01' },
    // Sem parcela gerada: vence na previsão de entrega, se ela for data de verdade.
    { id: 'sem-parcela', status_pagamento: 'PENDENTE', valor_total: 700.3, prioridade: false, previsao_entrega: '2026-09-01T00:00:00' },
    { id: 'previsao-torta', status_pagamento: 'PENDENTE', valor_total: 250, prioridade: false, previsao_entrega: '01/09/2026' },
    { id: 'total-nulo', status_pagamento: 'PENDENTE', valor_total: null, prioridade: false, previsao_entrega: null },
  ] satisfies PedidoFinanceiro[],
  pagamentos: [
    { pedido_id: 'pagou-a-mais', valor: '600', data: '2026-09-01' },
    { pedido_id: 'parcelado', valor: 1000, data: '2026-08-31' },
    { pedido_id: 'parcelado', valor: 0.1, data: '2026-09-30' },
    { pedido_id: 'parcelado', valor: 0.2, data: '2026-10-01' },
    { pedido_id: 'sem-parcela', valor: 100, data: null },
  ] satisfies PagamentoDoPedido[],
  recebiveis: [
    { pedido_id: 'parcelado', vencimento_previsto: '2026-07-01', status: 'PAGO' },
    { pedido_id: 'parcelado', vencimento_previsto: '2026-09-10', status: 'PARCIAL' },
    { pedido_id: 'parcelado', vencimento_previsto: '2026-08-10', status: 'A_VENCER' },
  ] satisfies RecebivelPrevisto[],
}

// ─── Testes ──────────────────────────────────────────────────────────────────

describe('carteiraAReceber — a conta única do "a receber" e do "vencido"', () => {
  it('saldo pelo LEDGER de pagamentos, não pelo valor_total; pago e quitado ficam fora', () => {
    const c = carteiraAReceber(BORDAS.pedidos, BORDAS.pagamentos, BORDAS.recebiveis)
    expect(c.map((l) => [l.pedido.id, l.saldo])).toEqual([
      ['parcelado', 1999.7],
      ['sem-parcela', 600.3],
      ['previsao-torta', 250],
    ])
    expect(totalAReceber(c)).toBe(2850)
  })

  it('vence na parcela em aberto mais próxima; sem parcela, na previsão de entrega; previsão torta não vence', () => {
    const c = carteiraAReceber(BORDAS.pedidos, BORDAS.pagamentos, BORDAS.recebiveis)
    expect(c.map((l) => [l.pedido.id, l.vencimento])).toEqual([
      ['parcelado', '2026-08-10'],
      ['sem-parcela', '2026-09-01'],
      ['previsao-torta', null],
    ])
  })

  it('vencido é o saldo com vencimento já passado', () => {
    const c = carteiraAReceber(BORDAS.pedidos, BORDAS.pagamentos, BORDAS.recebiveis)
    expect(totalVencido(agingDaCarteira(c, '2026-09-13'))).toBe(2600)
    // No dia do vencimento ainda não venceu.
    expect(totalVencido(agingDaCarteira(c, '2026-09-01'))).toBe(1999.7)
  })

  it('recebido no período é pela DATA DE CAIXA do pagamento, com o fim exclusivo', () => {
    expect(recebidoNoPeriodo(BORDAS.pagamentos, intervaloPeriodo('mes_atual', '2026-09-13'))).toBe(600.1)
  })
})

describe('🔴 equivalência — as telas que já existiam não mudam de número', () => {
  it('dashboard financeiro (e a home): "A receber" e "Recebido" iguais aos de f547b30', () => {
    const sortear = sorteador(1309)
    const casos = [{ ...BORDAS, hoje: '2026-09-13' }, ...Array.from({ length: 400 }, () => cenarioAleatorio(sortear))]
    for (const caso of casos) {
      for (const tipo of ['mes_atual', '30d', 'tudo', 'mes_passado']) {
        const r = intervaloPeriodo(tipo, caso.hoje)
        const antes = dashboardFinanceiroComoEra(caso.pedidos, caso.pagamentos, r)
        expect(totalAReceber(carteiraAReceber(caso.pedidos, caso.pagamentos, []))).toBe(antes.valorEmAberto)
        expect(recebidoNoPeriodo(caso.pagamentos, r)).toBe(antes.faturado)
      }
    }
  })

  it('cockpit do financeiro: "A receber", aging, vencido e "Recebido no mês" iguais aos de f547b30', () => {
    const sortear = sorteador(2026)
    const casos = [{ ...BORDAS, hoje: '2026-09-13' }, ...Array.from({ length: 400 }, () => cenarioAleatorio(sortear))]
    for (const caso of casos) {
      const antes = cockpitComoEra(caso.pedidos, caso.pagamentos, caso.recebiveis, caso.hoje)
      const carteira = carteiraAReceber(caso.pedidos, caso.pagamentos, caso.recebiveis)
      expect(totalAReceber(carteira)).toBe(antes.aReceber)
      expect(agingDaCarteira(carteira, caso.hoje)).toEqual(antes.agingAR)
      expect(totalVencido(agingDaCarteira(carteira, caso.hoje))).toBe(antes.vencidoAR)
      expect(recebidoNoPeriodo(caso.pagamentos, intervaloPeriodo('mes_atual', caso.hoje))).toBe(antes.recebidoMes)
    }
  })

  it('contas a receber: as linhas da carteira, o total e o vencido iguais aos de f547b30', () => {
    const sortear = sorteador(77)
    const casos = [{ ...BORDAS, hoje: '2026-09-13' }, ...Array.from({ length: 400 }, () => cenarioAleatorio(sortear))]
    for (const caso of casos) {
      const antes = contasAReceberComoEra(caso.pedidos, caso.pagamentos, caso.recebiveis, caso.hoje)
      const carteira = carteiraAReceber(caso.pedidos, caso.pagamentos, caso.recebiveis)
      expect(carteira.map((l) => ({ id: l.pedido.id, pago: l.pago, saldo: l.saldo, vencimento: l.vencimento }))).toEqual(antes.carteira)
      expect(totalAReceber(carteira)).toBe(antes.totalReceber)
      expect(agingDaCarteira(carteira, caso.hoje)).toEqual(antes.aging)
      expect(totalVencido(agingDaCarteira(carteira, caso.hoje))).toBe(antes.vencido)
    }
  })

  it('⚠️ a ÚNICA diferença conhecida: valor_total que não é número', () => {
    // O dashboard antigo e o contas a receber deixavam o NaN passar e mostravam
    // "R$ NaN" no "A receber"; o cockpit já descartava a linha (`> 0.005` é
    // falso para NaN, `<= 0.005` também). Ao virar uma conta só, vale a do
    // cockpit. O banco guarda `numeric not null default 0`, então o caso não
    // aparece pelo sistema — fica escrito aqui para ninguém tropeçar nele
    // achando que a equivalência mentiu.
    const pedidos: PedidoFinanceiro[] = [
      { id: 'a', status_pagamento: 'PENDENTE', valor_total: 'NaN', prioridade: false, previsao_entrega: null },
      { id: 'b', status_pagamento: 'PENDENTE', valor_total: 100, prioridade: false, previsao_entrega: null },
    ]
    expect(dashboardFinanceiroComoEra(pedidos, [], intervaloPeriodo('mes_atual', '2026-09-13')).valorEmAberto).toBeNaN()
    expect(contasAReceberComoEra(pedidos, [], [], '2026-09-13').totalReceber).toBeNaN()
    expect(cockpitComoEra(pedidos, [], [], '2026-09-13').aReceber).toBe(100)
    expect(totalAReceber(carteiraAReceber(pedidos, [], []))).toBe(100)
  })
})
