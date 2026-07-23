// Financeiro → Cockpit do Dono (raiz). Leitura de 30 segundos: caixa, a receber,
// a pagar, resultado do mês e alertas — consolidando os módulos da Onda 1.

import Link from 'next/link'
import { db, fmtNum } from '@/lib/data'
import { Badge, Card, Kpi, PageHeader } from '@/components/ui'
import { guardFinanceiro } from '@/app/painel/financeiro/shared'
import { diaSP, custoEfetivo } from '@/app/painel/estoque/apoio'
import { saldoConta, saldoConsolidado, type MovimentoCaixa } from '@/domain/tesouraria'
import { saldoAReceber } from '@/domain/pagamento'
import { saldoAPagar, resumoAgenda, totalEmAberto, type TituloResumo } from '@/domain/conta-pagar'
import { agingPedidos, totalVencido } from '@/domain/recebivel'
import { resumoMensal, queimaMedia, runwayMeses, mesesSequencia, shiftMes, type Lancamento } from '@/domain/fluxo-caixa'
import { cmvTotal, type LinhaConsumo } from '@/domain/cmv'
import { montarDRE } from '@/domain/dre'

const reais = (v: number) => `R$ ${fmtNum(v, 0)}`
const MES_ABREV = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const rotuloMes = (mes: string) => `${MES_ABREV[Number(mes.split('-')[1]) - 1]}/${mes.split('-')[0]}`

export default async function CockpitFinanceiro() {
  await guardFinanceiro()
  const hoje = diaSP()
  const mes = hoje.slice(0, 7)
  const proximo = shiftMes(mes, 1)
  const inicioISO = `${mes}-01T00:00:00-03:00`
  const proximoISO = `${proximo}-01T00:00:00-03:00`
  const ini = new Date(inicioISO).getTime()
  const fim = new Date(proximoISO).getTime()
  const inicioD = `${mes}-01`
  const proximoD = `${proximo}-01`
  const seisMesesISO = `${shiftMes(mes, -5)}-01T00:00:00-03:00`

  const [contasRes, movsRes, titRes, titPagRes, pedRes, pagRes, recRes, consumoRes, matsRes, planoRes] = await Promise.all([
    db().from('toledo_fin_contas_bancarias').select('id, saldo_inicial, ativo'),
    db().from('toledo_fin_movimentos_caixa').select('conta_bancaria_id, tipo, valor, data, origem_tipo').gte('data', shiftMes(mes, -5) + '-01').limit(20000),
    db().from('toledo_fin_titulos_pagar').select('id, valor, vencimento, competencia, conta_id, status').neq('status', 'CANCELADO').limit(20000),
    db().from('toledo_fin_pagamentos').select('titulo_id, valor').limit(20000),
    db().from('toledo_pedidos').select('id, valor_total, valor_produtos, status_pagamento, previsao_entrega, vendido_em, criado_em').limit(5000),
    db().from('toledo_pedido_pagamentos').select('pedido_id, valor, data').limit(20000),
    db().from('toledo_fin_recebiveis').select('pedido_id, vencimento_previsto, status').limit(20000),
    db().from('toledo_movimentacao_estoque').select('material_id, qtd, custo_unit_snapshot').eq('tipo', 'CONSUMO').gte('ts', inicioISO).lt('ts', proximoISO).limit(20000),
    db().from('toledo_materiais').select('id, custo_medio, custo_referencia'),
    db().from('toledo_fin_plano_contas').select('id, grupo'),
  ])

  // ── Caixa (tesouraria) ──
  const contas = (contasRes.data ?? []) as unknown as { id: string; saldo_inicial: number | string; ativo: boolean }[]
  const movs = (movsRes.data ?? []) as unknown as { conta_bancaria_id: string; tipo: 'ENTRADA' | 'SAIDA'; valor: number; data: string | null; origem_tipo: string }[]
  const movPorConta = new Map<string, MovimentoCaixa[]>()
  for (const m of movs) {
    const l = movPorConta.get(m.conta_bancaria_id) ?? []
    l.push({ tipo: m.tipo, valor: Number(m.valor) })
    movPorConta.set(m.conta_bancaria_id, l)
  }
  const saldoCaixa = saldoConsolidado(contas.filter((c) => c.ativo).map((c) => saldoConta(Number(c.saldo_inicial), movPorConta.get(c.id) ?? [])))

  // ── A pagar ──
  const pagoTitulo = new Map<string, number>()
  for (const p of (titPagRes.data ?? []) as unknown as { titulo_id: string; valor: number }[]) pagoTitulo.set(p.titulo_id, (pagoTitulo.get(p.titulo_id) ?? 0) + Number(p.valor))
  const titulos = (titRes.data ?? []) as unknown as { id: string; valor: number | string; vencimento: string; competencia: string | null; conta_id: string | null; status: 'ABERTO' | 'PARCIAL' | 'PAGO' | 'CANCELADO' }[]
  const resumoAP: TituloResumo[] = titulos.map((t) => ({ vencimento: t.vencimento, saldo: saldoAPagar(pagoTitulo.get(t.id) ?? 0, Number(t.valor)), armazenado: t.status }))
  const aPagarAberto = totalEmAberto(resumoAP)
  const agendaAP = resumoAgenda(resumoAP, hoje)
  const vencendo7d = agendaAP.VENCIDO.valor + agendaAP.HOJE.valor + agendaAP.ATE_7D.valor

  // ── A receber ──
  const pagoPedido = new Map<string, number>()
  for (const p of (pagRes.data ?? []) as unknown as { pedido_id: string; valor: number; data: string | null }[]) pagoPedido.set(p.pedido_id, (pagoPedido.get(p.pedido_id) ?? 0) + Number(p.valor))
  const vencPedido = new Map<string, string>()
  for (const r of (recRes.data ?? []) as unknown as { pedido_id: string; vencimento_previsto: string; status: string }[]) {
    if (r.status !== 'A_VENCER' && r.status !== 'PARCIAL') continue
    const a = vencPedido.get(r.pedido_id)
    if (!a || r.vencimento_previsto < a) vencPedido.set(r.pedido_id, r.vencimento_previsto)
  }
  const pedidos = (pedRes.data ?? []) as unknown as { id: string; valor_total: number | string; valor_produtos: number | string | null; status_pagamento: string; previsao_entrega: string | null; vendido_em: string | null; criado_em: string | null }[]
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
  const inadimplenciaPct = aReceber > 0 ? Math.round((vencidoAR / aReceber) * 1000) / 10 : 0

  // ── Runway (últimos 6 meses realizados) ──
  const mesesReal = mesesSequencia(shiftMes(mes, -5), 6)
  const pagamentos = (pagRes.data ?? []) as unknown as { pedido_id: string; valor: number; data: string | null }[]
  const entradasReal: Lancamento[] = [
    ...pagamentos.map((p) => ({ data: p.data, valor: Number(p.valor) })),
    ...movs.filter((m) => m.tipo === 'ENTRADA' && m.origem_tipo !== 'AR').map((m) => ({ data: m.data, valor: Number(m.valor) })),
  ]
  const saidasReal: Lancamento[] = movs.filter((m) => m.tipo === 'SAIDA').map((m) => ({ data: m.data, valor: Number(m.valor) }))
  const runway = runwayMeses(saldoCaixa, queimaMedia(resumoMensal(entradasReal, saidasReal, mesesReal)))

  // ── DRE do mês ──
  const recebidoMes = Math.round(pagamentos.filter((p) => p.data && p.data >= inicioD && p.data < proximoD).reduce((a, p) => a + Number(p.valor), 0) * 100) / 100
  const receitaMes = Math.round(pedidos.reduce((a, p) => {
    const d = p.vendido_em ?? p.criado_em
    if (!d) return a
    const t = new Date(d).getTime()
    return t >= ini && t < fim ? a + Number(p.valor_produtos ?? 0) : a
  }, 0) * 100) / 100
  const custoMat = new Map(((matsRes.data ?? []) as unknown as { id: string; custo_medio: number | null; custo_referencia: number | null }[]).map((m) => [m.id, custoEfetivo({ custo_medio: m.custo_medio, custo_referencia: m.custo_referencia }).valor]))
  const linhasCMV: LinhaConsumo[] = ((consumoRes.data ?? []) as unknown as { material_id: string; qtd: number; custo_unit_snapshot: number | null }[]).map((c) => ({ qtd: Number(c.qtd), custoUnit: c.custo_unit_snapshot != null ? Number(c.custo_unit_snapshot) : custoMat.get(c.material_id) ?? null }))
  const cmvMes = cmvTotal(linhasCMV)
  const grupoConta = new Map(((planoRes.data ?? []) as unknown as { id: string; grupo: string }[]).map((c) => [c.id, c.grupo]))
  let despOp = 0
  let despFin = 0
  for (const t of titulos) {
    const dref = (t.competencia ?? t.vencimento ?? '').slice(0, 10)
    if (!(dref >= inicioD && dref < proximoD)) continue
    const g = t.conta_id ? grupoConta.get(t.conta_id) : undefined
    if (g === 'DESP_OPERACIONAL') despOp += Number(t.valor)
    else if (g === 'DESP_FINANCEIRA') despFin += Number(t.valor)
  }
  const dre = montarDRE({ receitaBruta: receitaMes, deducoes: 0, cmv: cmvMes, despOperacional: despOp, despFinanceira: despFin })

  // ── Semáforo ──
  const alertas: { txt: string; sev: 'alta' | 'media' }[] = []
  if (saldoCaixa < 0) alertas.push({ txt: `Caixa negativo hoje (${reais(saldoCaixa)})`, sev: 'alta' })
  if (runway != null && runway <= 2) alertas.push({ txt: `Runway curto: ${runway} ${runway === 1 ? 'mês' : 'meses'} de fôlego`, sev: 'alta' })
  if (vencendo7d > saldoCaixa && vencendo7d > 0) alertas.push({ txt: `A pagar em 7 dias (${reais(vencendo7d)}) maior que o caixa`, sev: 'alta' })
  if (vencidoAR > 0) alertas.push({ txt: `${reais(vencidoAR)} a receber vencido (inadimplência ${fmtNum(inadimplenciaPct, 0)}%)`, sev: 'media' })
  if (dre.resultado < 0) alertas.push({ txt: `Resultado do mês negativo (${reais(dre.resultado)})`, sev: 'media' })
  alertas.sort((a, b) => (a.sev === b.sev ? 0 : a.sev === 'alta' ? -1 : 1))

  const atalho = (href: string, label: string) => (
    <Link key={href} href={href} className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 transition hover:bg-gray-50">
      {label}
    </Link>
  )

  return (
    <div>
      <PageHeader titulo="Financeiro" sub={`Cockpit do dono — visão de ${rotuloMes(mes)}`} />

      {/* Semáforo */}
      {alertas.length === 0 ? (
        <Card className="mb-6 border-verde/40 bg-verde-claro p-3 text-sm text-verde-escuro">✓ Sem alertas — finanças no verde.</Card>
      ) : (
        <div className="mb-6 space-y-2">
          {alertas.slice(0, 3).map((a, i) => (
            <Card key={i} className={`p-3 text-sm ${a.sev === 'alta' ? 'border-red-300 bg-red-50 text-red-800' : 'border-amber-300 bg-amber-50 text-amber-900'}`}>
              {a.sev === 'alta' ? '🔴' : '🟡'} {a.txt}
            </Card>
          ))}
        </div>
      )}

      <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi titulo="Caixa hoje" valor={reais(saldoCaixa)} sub="tesouraria consolidada" v={saldoCaixa >= 0 ? 'verde' : 'vermelho'} />
        <Kpi titulo="Runway" valor={runway != null ? `${runway} ${runway === 1 ? 'mês' : 'meses'}` : '∞'} sub={runway != null ? 'no ritmo atual' : 'não queima caixa'} v={runway != null && runway <= 2 ? 'vermelho' : 'azul'} />
        <Kpi titulo="A receber" valor={reais(aReceber)} sub={`${reais(vencidoAR)} vencido`} v="laranja" />
        <Kpi titulo="A pagar" valor={reais(aPagarAberto)} sub={`${reais(vencendo7d)} em 7 dias`} v="laranja" />
      </div>

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi titulo="Recebido no mês" valor={reais(recebidoMes)} sub="entrou no caixa" v="verde" />
        <Kpi titulo="Receita do mês" valor={reais(dre.receitaBruta)} sub="vendas (competência)" v="azul" />
        <Kpi titulo="Margem bruta" valor={`${fmtNum(dre.margemBrutaPct, 0)}%`} sub={reais(dre.margemBruta)} v={dre.margemBruta >= 0 ? 'verde' : 'vermelho'} />
        <Kpi titulo="Resultado do mês" valor={reais(dre.resultado)} sub={`${fmtNum(dre.margemLiquidaPct, 0)}% margem líq.`} v={dre.resultado >= 0 ? 'verde' : 'vermelho'} />
      </div>

      <Card className="p-4">
        <div className="mb-2 flex items-center gap-2">
          <Badge v="cinza">Ir para</Badge>
          <span className="text-sm font-bold text-grafite">Módulos do financeiro</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {atalho('/painel/financeiro/a-receber', 'Contas a receber')}
          {atalho('/painel/financeiro/a-pagar', 'Contas a pagar')}
          {atalho('/painel/financeiro/contas', 'Tesouraria')}
          {atalho('/painel/financeiro/fluxo-caixa', 'Fluxo de caixa')}
          {atalho('/painel/financeiro/dre', 'DRE do mês')}
          {atalho('/painel/financeiro/fornecedores', 'Fornecedores')}
          {atalho('/painel/financeiro/plano-contas', 'Plano de contas')}
        </div>
      </Card>
    </div>
  )
}
