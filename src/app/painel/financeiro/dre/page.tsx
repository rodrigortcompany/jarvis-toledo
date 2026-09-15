// Financeiro → DRE gerencial (competência). Receita (vendas do mês) − impostos
// (rascunho até o fiscal) − CMV REAL (consumo valorizado) − despesas (contas a
// pagar classificadas por conta). O placar do mês numa página.

import { db, fmtNum } from '@/lib/data'
import { Badge, Card, Kpi, PageHeader } from '@/components/ui'
import { guardFinanceiro } from '@/app/painel/financeiro/shared'
import { diaSP, custoEfetivo } from '@/app/painel/estoque/apoio'
import { shiftMes } from '@/domain/fluxo-caixa'
import { cmvTotal, linhasSemCusto, custoPorM2, type LinhaConsumo } from '@/domain/cmv'
import { montarDRE } from '@/domain/dre'
import { noPeriodo } from '@/domain/competencia'

const reais = (v: number) => `R$ ${fmtNum(v, 2)}`
const MES_ABREV = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
function rotuloMes(mes: string): string {
  const [y, m] = mes.split('-')
  return `${MES_ABREV[Number(m) - 1]}/${y}`
}

export default async function DrePage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  await guardFinanceiro()
  const sp = await searchParams
  const mes = sp.mes && /^\d{4}-\d{2}$/.test(sp.mes) ? sp.mes : diaSP().slice(0, 7)
  const proximo = shiftMes(mes, 1)
  const inicioISO = `${mes}-01T00:00:00-03:00`
  const proximoISO = `${proximo}-01T00:00:00-03:00`
  const ini = new Date(inicioISO).getTime()
  const fim = new Date(proximoISO).getTime()
  const inicioD = `${mes}-01`
  const proximoD = `${proximo}-01`

  const [pedRes, consumoRes, matsRes, titRes, contasRes, opAreaRes] = await Promise.all([
    // Só PEDIDO é receita. Orçamento não aprovado (liberado_em null) entrava na
    // Receita Bruta pela data de criação — 3 orçamentos montados e não fechados
    // viravam faturamento do mês e inflavam o resultado.
    db().from('toledo_pedidos').select('valor_produtos, valor_frete, vendido_em, liberado_em, criado_em').not('liberado_em', 'is', null).limit(5000),
    db().from('toledo_movimentacao_estoque').select('material_id, qtd, custo_unit_snapshot, ref').eq('tipo', 'CONSUMO').gte('ts', inicioISO).lt('ts', proximoISO).limit(20000),
    db().from('toledo_materiais').select('id, custo_medio, custo_referencia'),
    db().from('toledo_fin_titulos_pagar').select('valor, competencia, vencimento, conta_id, status').neq('status', 'CANCELADO').limit(20000),
    db().from('toledo_fin_plano_contas').select('id, grupo'),
    db().from('toledo_ordens_producao').select('finalizado_ts, op_itens:toledo_op_itens(item:toledo_itens_pedido(area_m2))').eq('status', 'FINALIZADO').gte('finalizado_ts', inicioISO).lt('finalizado_ts', proximoISO).limit(20000),
  ])

  // Receita bruta = vendas do mês (por data de venda), em DUAS linhas.
  // Rodrigo (31/07): "pode entrar na receita, porém não como TELHA, mas como
  // FRETE". Antes o frete ficava de fora da receita inteira.
  const pedidos = (pedRes.data ?? []) as unknown as {
    valor_produtos: number | string | null
    valor_frete: number | string | null
    vendido_em: string | null
    liberado_em: string | null
    criado_em: string | null
  }[]
  // 🔴 COMPETÊNCIA (auditoria 05/08/2026): era `vendido_em ?? criado_em`, e
  // `vendido_em` só é gravado pelo importador do ERP — no fluxo normal fica
  // NULO. A receita caía sempre na data do ORÇAMENTO: um orçamento de 28/jul
  // vendido em 3/ago entrava em JULHO. `liberado_em` (a venda confirmada) entra
  // no meio da escada. Ver domain/competencia.
  const doMes = pedidos.filter((p) => noPeriodo(p, ini, fim))
  const cent = (n: number) => Math.round(n * 100) / 100
  const receitaProdutos = cent(doMes.reduce((a, p) => a + Number(p.valor_produtos ?? 0), 0))
  const receitaFrete = cent(doMes.reduce((a, p) => a + Number(p.valor_frete ?? 0), 0))

  // CMV = consumo do mês valorizado (snapshot no consumo, ou custo médio como fallback).
  const mats = (matsRes.data ?? []) as unknown as { id: string; custo_medio: number | null; custo_referencia: number | null }[]
  const custoMat = new Map(mats.map((m) => [m.id, custoEfetivo({ custo_medio: m.custo_medio, custo_referencia: m.custo_referencia }).valor]))
  const consumos = (consumoRes.data ?? []) as unknown as { material_id: string; qtd: number; custo_unit_snapshot: number | null; ref: string | null }[]
  const paraLinha = (c: (typeof consumos)[number]): LinhaConsumo => ({
    qtd: Number(c.qtd),
    custoUnit: c.custo_unit_snapshot != null ? Number(c.custo_unit_snapshot) : custoMat.get(c.material_id) ?? null,
  })
  const linhas: LinhaConsumo[] = consumos.map(paraLinha)
  const cmv = cmvTotal(linhas)
  // CMV POR m² só com o que a PRODUÇÃO consumiu (ref OP:). A saída de parafuso
  // (ref SAIDA:, 15/09/2026) é custo de venda, mas não tem m² — dividi-la pela
  // área produzida inflaria o custo da telha.
  const cmvProducao = cmvTotal(consumos.filter((c) => String(c.ref ?? '').startsWith('OP:')).map(paraLinha))
  const semCusto = linhasSemCusto(linhas)

  // m² produzido no mês (OPs finalizadas) → CMV por m².
  let areaProduzida = 0
  for (const op of (opAreaRes.data ?? []) as unknown as { op_itens: { item: { area_m2: number | string | null } | null }[] }[]) {
    for (const oi of op.op_itens ?? []) areaProduzida += Number(oi.item?.area_m2 ?? 0)
  }
  const cmvM2 = custoPorM2(cmvProducao, areaProduzida)

  // Despesas = contas a pagar classificadas (competência no mês), por grupo.
  const grupoConta = new Map(((contasRes.data ?? []) as unknown as { id: string; grupo: string }[]).map((c) => [c.id, c.grupo]))
  let despOperacional = 0
  let despFinanceira = 0
  let semClassificacao = 0
  for (const t of (titRes.data ?? []) as unknown as { valor: number | string; competencia: string | null; vencimento: string | null; conta_id: string | null }[]) {
    const dref = (t.competencia ?? t.vencimento ?? '').slice(0, 10)
    if (!(dref >= inicioD && dref < proximoD)) continue
    const g = t.conta_id ? grupoConta.get(t.conta_id) : undefined
    const v = Number(t.valor)
    if (g === 'DESP_OPERACIONAL') despOperacional += v
    else if (g === 'DESP_FINANCEIRA') despFinanceira += v
    else if (!g) semClassificacao += 1 // sem conta = despesa não classificada (fica de fora)
  }
  despOperacional = Math.round(despOperacional * 100) / 100
  despFinanceira = Math.round(despFinanceira * 100) / 100

  const dre = montarDRE({ receitaProdutos, receitaFrete, deducoes: 0, cmv, despOperacional, despFinanceira })

  const Linha = ({ rotulo, valor, tipo = 'normal', pct }: { rotulo: string; valor: number; tipo?: 'normal' | 'subtotal' | 'total' | 'menos'; pct?: number }) => (
    <div
      className={`flex items-baseline justify-between gap-3 px-3 py-2 ${
        tipo === 'total' ? 'border-t-2 border-grafite bg-verde-claro font-extrabold text-grafite' : tipo === 'subtotal' ? 'border-t border-gray-200 font-bold text-grafite' : 'text-gray-700'
      }`}
    >
      <span className="text-sm">{tipo === 'menos' ? '(−) ' : ''}{rotulo}</span>
      <span className="tnum text-sm">
        {reais(valor)}
        {pct != null && <span className="ml-2 text-xs text-gray-400">{fmtNum(pct, 1)}%</span>}
      </span>
    </div>
  )

  return (
    <div>
      <PageHeader titulo="DRE — Resultado do mês" sub="Receita − impostos − CMV real − despesas. Regime de competência (gerencial)." />

      <Card className="mb-6 p-4">
        <form className="flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-gray-500">Mês</span>
            <input type="month" name="mes" defaultValue={mes} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
          </label>
          <button className="rounded-lg bg-verde px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-verde-escuro">Ver {rotuloMes(mes)}</button>
        </form>
      </Card>

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi titulo="Receita líquida" valor={reais(dre.receitaLiquida)} sub={rotuloMes(mes)} v="azul" />
        <Kpi titulo="Margem bruta" valor={reais(dre.margemBruta)} sub={`${fmtNum(dre.margemBrutaPct, 1)}% da líquida`} v={dre.margemBruta >= 0 ? 'verde' : 'vermelho'} />
        <Kpi titulo="Resultado" valor={reais(dre.resultado)} sub={`${fmtNum(dre.margemLiquidaPct, 1)}% margem líquida`} v={dre.resultado >= 0 ? 'verde' : 'vermelho'} />
        <Kpi titulo="CMV / Receita" valor={dre.receitaBruta > 0 ? `${fmtNum((dre.cmv / dre.receitaBruta) * 100, 1)}%` : '—'} sub={cmvM2 != null ? `${reais(cmvM2)}/m²` : 'custo do vendido'} v="laranja" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="p-1 lg:col-span-2">
          <Linha rotulo="Receita de produtos (telhas)" valor={dre.receitaProdutos} />
          <Linha rotulo="Receita de frete" valor={dre.receitaFrete} />
          <Linha rotulo="Receita bruta de vendas" valor={dre.receitaBruta} />
          <Linha rotulo="Impostos / deduções" valor={-dre.deducoes} tipo="menos" />
          <Linha rotulo="Receita líquida" valor={dre.receitaLiquida} tipo="subtotal" />
          <Linha rotulo="CMV (custo do produto vendido)" valor={-dre.cmv} tipo="menos" />
          <Linha rotulo="Margem bruta" valor={dre.margemBruta} tipo="subtotal" pct={dre.margemBrutaPct} />
          <Linha rotulo="Despesas operacionais" valor={-dre.despOperacional} tipo="menos" />
          <Linha rotulo="Despesas financeiras" valor={-dre.despFinanceira} tipo="menos" />
          <Linha rotulo="Resultado do mês" valor={dre.resultado} tipo="total" pct={dre.margemLiquidaPct} />
        </Card>

        <Card className="p-4">
          <h3 className="mb-3 font-bold text-grafite">Premissas & avisos</h3>
          <ul className="space-y-2 text-xs text-gray-600">
            <li>📅 <strong>Receita</strong> = vendas do mês (pela data da venda). <strong>CMV</strong> = consumo valorizado das OPs do mês.</li>
            <li>🧾 <strong>Despesas</strong> vêm das contas a pagar classificadas por conta (competência no mês).</li>
            {dre.deducoes === 0 && (
              <li className="rounded-lg bg-amber-50 p-2 text-amber-800">⚠️ <strong>Impostos = 0 (rascunho).</strong> Entram quando o módulo Fiscal for configurado com o contador.</li>
            )}
            {semCusto > 0 && (
              <li className="rounded-lg bg-amber-50 p-2 text-amber-800">⚠️ {semCusto} consumo(s) sem custo cadastrado — CMV subestimado. Cadastre o custo do material.</li>
            )}
            {semClassificacao > 0 && (
              <li className="rounded-lg bg-amber-50 p-2 text-amber-800">⚠️ {semClassificacao} conta(s) a pagar sem classificação ficaram de fora. Classifique no plano de contas.</li>
            )}
          </ul>
        </Card>
      </div>
    </div>
  )
}
