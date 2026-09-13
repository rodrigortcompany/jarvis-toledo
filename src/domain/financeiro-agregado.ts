/**
 * FINANCEIRO AGREGADO — a conta única de "a receber", "vencido" e "recebido".
 *
 * Três telas já mostravam esses números, cada uma com a SUA cópia da conta: o
 * dashboard financeiro (e a home), o cockpit do financeiro e o contas a
 * receber. As três batiam por terem sido copiadas com cuidado — e o próprio
 * contas a receber avisava que, se uma filtrasse diferente da outra, "o
 * financeiro vê dois números para a mesma pergunta e nenhum dos dois parece
 * errado". A parede seria a quarta cópia; em vez disso, as quatro leem daqui.
 *
 * Extraída sem mudar regra — a equivalência com o código antigo das três telas
 * está provada em `financeiro-agregado.test.ts`.
 */

import { dentroDoIntervalo, type Intervalo } from '@/domain/dashboard'
import { saldoAReceber } from '@/domain/pagamento'
import { agingPedidos, type FaixaAging } from '@/domain/recebivel'

export interface PedidoFinanceiro {
  id: string
  status_pagamento: string
  valor_total: number | string | null
  prioridade?: boolean | null
  previsao_entrega?: string | null
}

export interface PagamentoDoPedido {
  pedido_id: string
  valor: number | string
  /** 'YYYY-MM-DD' — a data em que o dinheiro entrou no caixa. */
  data: string | null
}

export interface RecebivelPrevisto {
  pedido_id: string
  vencimento_previsto: string
  status: string
}

export interface LinhaCarteira<P extends PedidoFinanceiro> {
  pedido: P
  /** Soma do ledger, sem arredondar — é o que o contas a receber mostra como "pago". */
  pago: number
  saldo: number
  vencimento: string | null
}

/**
 * A CARTEIRA: pedido que ainda deve alguma coisa, com o saldo e o vencimento.
 *
 * 🔴 O SALDO É DO LEDGER (`toledo_pedido_pagamentos`), NÃO `valor_total`: o
 * total ignora entrada e parcela já quitadas e superestima a carteira.
 *
 * O vencimento é a parcela EM ABERTO mais próxima; sem parcela gerada, a
 * previsão de entrega — se ela for uma data de verdade. Previsão em texto torto
 * não vence nunca (cai em "a vencer"), em vez de inventar um dia.
 *
 * Pedido que só aparece com saldo zero (pago a mais, total nulo) sai da carteira:
 * não há o que cobrar.
 */
export function carteiraAReceber<P extends PedidoFinanceiro>(
  pedidos: P[],
  pagamentos: PagamentoDoPedido[],
  recebiveis: RecebivelPrevisto[],
): LinhaCarteira<P>[] {
  const pagoPorPedido = new Map<string, number>()
  for (const p of pagamentos) pagoPorPedido.set(p.pedido_id, (pagoPorPedido.get(p.pedido_id) ?? 0) + Number(p.valor))

  const vencimentoPorPedido = new Map<string, string>()
  for (const r of recebiveis) {
    if (r.status !== 'A_VENCER' && r.status !== 'PARCIAL') continue
    const atual = vencimentoPorPedido.get(r.pedido_id)
    if (!atual || r.vencimento_previsto < atual) vencimentoPorPedido.set(r.pedido_id, r.vencimento_previsto)
  }

  const carteira: LinhaCarteira<P>[] = []
  for (const pedido of pedidos) {
    if (pedido.status_pagamento === 'PAGO') continue
    const pago = pagoPorPedido.get(pedido.id) ?? 0
    const saldo = saldoAReceber(pago, Number(pedido.valor_total ?? 0))
    // ⚠️ `> 0.005` e não `> 0`: é o corte que o cockpit e o contas a receber
    // sempre usaram. Com `saldoAReceber` arredondando em centavos, só o zero
    // cai aqui — e o `NaN` de um total ilegível, que também não é cobrável
    // (escrito como `!(> 0.005)` de propósito: `<= 0.005` deixa o NaN passar).
    if (!(saldo > 0.005)) continue
    const previsao = (pedido.previsao_entrega ?? '').slice(0, 10)
    const vencimento = vencimentoPorPedido.get(pedido.id) ?? (/^\d{4}-\d{2}-\d{2}$/.test(previsao) ? previsao : null)
    carteira.push({ pedido, pago, saldo, vencimento })
  }
  return carteira
}

/** "A receber": a soma dos saldos da carteira, em centavos. */
export function totalAReceber(carteira: { saldo: number }[]): number {
  return Math.round(carteira.reduce((a, l) => a + l.saldo, 0) * 100) / 100
}

/** A carteira distribuída pelas faixas de atraso — `totalVencido` em cima disto é o "vencido". */
export function agingDaCarteira(
  carteira: { vencimento: string | null; saldo: number }[],
  hoje: string,
): Record<FaixaAging, { n: number; valor: number }> {
  return agingPedidos(
    carteira.map((l) => ({ vencimento: l.vencimento, saldo: l.saldo })),
    hoje,
  )
}

/**
 * Recebido no período pela DATA DE CAIXA do pagamento — não pela data do
 * pedido. Pagamento sem data não entra em período nenhum.
 */
export function recebidoNoPeriodo(pagamentos: PagamentoDoPedido[], r: Intervalo): number {
  return (
    Math.round(
      pagamentos
        .filter((p) => p.data && dentroDoIntervalo(`${p.data}T12:00:00-03:00`, r))
        .reduce((a, p) => a + Number(p.valor), 0) * 100,
    ) / 100
  )
}
