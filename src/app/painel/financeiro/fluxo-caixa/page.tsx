// Financeiro → Fluxo de Caixa. Realizado (últimos 6 meses, pelos eventos reais
// de caixa) + projeção (próximos 3 meses = a receber − a pagar sobre o saldo da
// tesouraria) + runway e ponto de aperto. Responde "tenho caixa pra próxima bobina?".

import { db, fmtNum } from '@/lib/data'
import { Badge, Card, Kpi, PageHeader, Tabela, Td, Th } from '@/components/ui'
import { guardFinanceiro } from '@/app/painel/financeiro/shared'
import { diaSP } from '@/app/painel/estoque/apoio'
import { saldoConta, saldoConsolidado, type MovimentoCaixa } from '@/domain/tesouraria'
import { saldoAReceber } from '@/domain/pagamento'
import { saldoAPagar } from '@/domain/conta-pagar'
import {
  resumoMensal,
  bucketPorMes,
  projetarSaldo,
  menorSaldo,
  runwayMeses,
  queimaMedia,
  mesesSequencia,
  shiftMes,
  type Lancamento,
  type ItemVencimento,
  type ResumoMes,
} from '@/domain/fluxo-caixa'

const reais = (v: number) => `R$ ${fmtNum(v, 0)}`
const reais2 = (v: number) => `R$ ${fmtNum(v, 2)}`
const MES_ABREV = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
function rotuloMes(mes: string): string {
  const [y, m] = mes.split('-')
  return `${MES_ABREV[Number(m) - 1]}/${y.slice(2)}`
}

export default async function FluxoCaixaPage() {
  await guardFinanceiro()
  const mesAtual = diaSP().slice(0, 7)

  const [contasRes, movRes, pagRes, pedRes, recRes, titRes, titPagRes] = await Promise.all([
    db().from('toledo_fin_contas_bancarias').select('id, saldo_inicial, ativo'),
    db().from('toledo_fin_movimentos_caixa').select('conta_bancaria_id, tipo, valor, data, origem_tipo'),
    db().from('toledo_pedido_pagamentos').select('pedido_id, valor, data').limit(20000),
    // Orçamento não projeta entrada de caixa — o cliente ainda não fechou.
    db().from('toledo_pedidos').select('id, valor_total, status_pagamento, previsao_entrega').neq('status_pagamento', 'PAGO').not('liberado_em', 'is', null).limit(5000),
    db().from('toledo_fin_recebiveis').select('pedido_id, vencimento_previsto, status').limit(20000),
    db().from('toledo_fin_titulos_pagar').select('id, valor, vencimento, status').in('status', ['ABERTO', 'PARCIAL']).limit(20000),
    db().from('toledo_fin_pagamentos').select('titulo_id, valor').limit(20000),
  ])
  const contas = (contasRes.data ?? []) as unknown as { id: string; saldo_inicial: number | string; ativo: boolean }[]
  const movs = (movRes.data ?? []) as unknown as { conta_bancaria_id: string; tipo: 'ENTRADA' | 'SAIDA'; valor: number; data: string | null; origem_tipo: string }[]
  const pagamentos = (pagRes.data ?? []) as unknown as { pedido_id: string; valor: number; data: string | null }[]
  const pedidos = (pedRes.data ?? []) as unknown as { id: string; valor_total: number | string; previsao_entrega: string | null }[]
  const recebiveis = (recRes.data ?? []) as unknown as { pedido_id: string; vencimento_previsto: string; status: string }[]
  const titulos = (titRes.data ?? []) as unknown as { id: string; valor: number | string; vencimento: string; status: string }[]
  const titPagamentos = (titPagRes.data ?? []) as unknown as { titulo_id: string; valor: number }[]

  // Saldo consolidado (tesouraria) = saldo inicial + movimentos por conta ativa.
  const movPorConta = new Map<string, MovimentoCaixa[]>()
  for (const m of movs) {
    const lista = movPorConta.get(m.conta_bancaria_id) ?? []
    lista.push({ tipo: m.tipo, valor: Number(m.valor) })
    movPorConta.set(m.conta_bancaria_id, lista)
  }
  const saldoCaixa = saldoConsolidado(
    contas.filter((c) => c.ativo).map((c) => saldoConta(Number(c.saldo_inicial), movPorConta.get(c.id) ?? [])),
  )

  // ── Realizado (últimos 6 meses) ──
  const mesesReal = mesesSequencia(shiftMes(mesAtual, -5), 6)
  const entradasReal: Lancamento[] = [
    ...pagamentos.map((p) => ({ data: p.data, valor: Number(p.valor) })), // recebimentos de pedidos = fonte única de AR
    ...movs.filter((m) => m.tipo === 'ENTRADA' && m.origem_tipo !== 'AR').map((m) => ({ data: m.data, valor: Number(m.valor) })), // aportes/ajustes (AR já contado acima → evita dobro)
  ]
  const saidasReal: Lancamento[] = movs.filter((m) => m.tipo === 'SAIDA').map((m) => ({ data: m.data, valor: Number(m.valor) }))
  const resumoReal = resumoMensal(entradasReal, saidasReal, mesesReal)

  // ── Projeção (próximos 3 meses) ──
  const mesesProj = mesesSequencia(shiftMes(mesAtual, 1), 3)

  const pagoTitulo = new Map<string, number>()
  for (const p of titPagamentos) pagoTitulo.set(p.titulo_id, (pagoTitulo.get(p.titulo_id) ?? 0) + Number(p.valor))
  const aPagar: ItemVencimento[] = titulos.map((t) => ({ vencimento: t.vencimento, valor: saldoAPagar(pagoTitulo.get(t.id) ?? 0, Number(t.valor)) }))

  const pagoPedido = new Map<string, number>()
  for (const p of pagamentos) pagoPedido.set(p.pedido_id, (pagoPedido.get(p.pedido_id) ?? 0) + Number(p.valor))
  const vencPedido = new Map<string, string>()
  for (const r of recebiveis) {
    if (r.status !== 'A_VENCER' && r.status !== 'PARCIAL') continue
    const atual = vencPedido.get(r.pedido_id)
    if (!atual || r.vencimento_previsto < atual) vencPedido.set(r.pedido_id, r.vencimento_previsto)
  }
  const aReceber: ItemVencimento[] = pedidos
    .map((p) => {
      const saldo = saldoAReceber(pagoPedido.get(p.id) ?? 0, Number(p.valor_total ?? 0))
      const prev = (p.previsao_entrega ?? '').slice(0, 10)
      const venc = vencPedido.get(p.id) ?? (/^\d{4}-\d{2}-\d{2}$/.test(prev) ? prev : null)
      return { vencimento: venc, valor: saldo }
    })
    .filter((x) => x.valor > 0.005)

  const bucketAR = bucketPorMes(aReceber, mesesProj)
  const bucketAP = bucketPorMes(aPagar, mesesProj)
  const resumoProj: ResumoMes[] = mesesProj.map((mes) => {
    const ent = bucketAR.get(mes) ?? 0
    const sai = bucketAP.get(mes) ?? 0
    return { mes, entradas: ent, saidas: sai, liquido: Math.round((ent - sai) * 100) / 100 }
  })
  const projecao = projetarSaldo(saldoCaixa, resumoProj)
  const aperto = menorSaldo(projecao)
  const queima = queimaMedia(resumoReal)
  const runway = runwayMeses(saldoCaixa, queima)
  const liquido30 = projecao[0]?.liquido ?? 0

  return (
    <div>
      <PageHeader titulo="Fluxo de caixa" sub="Realizado, projeção 3 meses e runway — tenho caixa pra próxima bobina?" />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi titulo="Caixa hoje" valor={reais(saldoCaixa)} sub="saldo consolidado" v={saldoCaixa >= 0 ? 'verde' : 'vermelho'} />
        <Kpi titulo="Runway" valor={runway != null ? `${runway} ${runway === 1 ? 'mês' : 'meses'}` : '∞'} sub={runway != null ? 'no ritmo atual' : 'não queima caixa'} v={runway != null && runway <= 2 ? 'vermelho' : 'azul'} />
        <Kpi
          titulo="Menor saldo (90d)"
          valor={aperto ? reais(aperto.saldo) : '—'}
          sub={aperto ? `em ${rotuloMes(aperto.mes)}` : 'sem projeção'}
          v={aperto && aperto.saldo < 0 ? 'vermelho' : aperto && aperto.saldo < saldoCaixa ? 'amarelo' : 'verde'}
        />
        <Kpi titulo="Próximo mês (líq.)" valor={reais(liquido30)} sub={liquido30 >= 0 ? 'entra mais do que sai' : 'sai mais do que entra'} v={liquido30 >= 0 ? 'verde' : 'laranja'} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Projeção */}
        <Card className="p-4">
          <h2 className="mb-1 font-bold text-grafite">Projeção — próximos 3 meses</h2>
          <p className="mb-3 text-xs text-gray-400">A receber (por vencimento) − a pagar (por vencimento), partindo do caixa de hoje.</p>
          <Tabela className="rounded-none border-0">
            <thead>
              <tr>
                <Th>Mês</Th>
                <Th className="text-right">Entra</Th>
                <Th className="text-right">Sai</Th>
                <Th className="text-right">Saldo fim</Th>
              </tr>
            </thead>
            <tbody>
              {projecao.map((p) => (
                <tr key={p.mes}>
                  <Td className="font-medium text-grafite">{rotuloMes(p.mes)}</Td>
                  <Td className="tnum text-right text-verde-escuro">{reais(p.entradas)}</Td>
                  <Td className="tnum text-right text-red-700">{reais(p.saidas)}</Td>
                  <Td className={`tnum text-right font-bold ${p.saldoFim < 0 ? 'text-red-700' : 'text-grafite'}`}>{reais(p.saldoFim)}</Td>
                </tr>
              ))}
            </tbody>
          </Tabela>
          {aperto && aperto.saldo < 0 && (
            <p className="mt-3 rounded-lg bg-red-50 p-2 text-xs font-semibold text-red-800">
              ⚠️ Caixa fica negativo em {rotuloMes(aperto.mes)} ({reais2(aperto.saldo)}). Antecipe recebimentos ou renegocie pagamentos.
            </p>
          )}
        </Card>

        {/* Realizado */}
        <Card className="p-4">
          <h2 className="mb-1 font-bold text-grafite">Realizado — últimos 6 meses</h2>
          <p className="mb-3 text-xs text-gray-400">Pelos eventos reais de caixa (recebimentos de pedidos, baixas e ajustes).</p>
          <Tabela className="rounded-none border-0">
            <thead>
              <tr>
                <Th>Mês</Th>
                <Th className="text-right">Entradas</Th>
                <Th className="text-right">Saídas</Th>
                <Th className="text-right">Líquido</Th>
              </tr>
            </thead>
            <tbody>
              {resumoReal.map((r) => (
                <tr key={r.mes}>
                  <Td className="font-medium text-grafite">{rotuloMes(r.mes)}</Td>
                  <Td className="tnum text-right text-verde-escuro">{reais(r.entradas)}</Td>
                  <Td className="tnum text-right text-red-700">{reais(r.saidas)}</Td>
                  <Td className={`tnum text-right font-bold ${r.liquido < 0 ? 'text-red-700' : 'text-grafite'}`}>{reais(r.liquido)}</Td>
                </tr>
              ))}
            </tbody>
          </Tabela>
        </Card>
      </div>

      <p className="mt-4 text-xs text-gray-400">
        O caixa de hoje é o saldo da Tesouraria. Recebimentos de pedidos e baixas de contas a pagar entram
        automaticamente na 1ª conta ativa; a projeção usa os vencimentos de a-receber e a-pagar. Cadastre ao menos uma
        conta na Tesouraria para o caixa refletir os recebimentos.
      </p>
    </div>
  )
}
