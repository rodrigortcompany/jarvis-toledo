// Núcleo de dados dos DASHBOARDS (server-only). Cada função agrega uma área e
// devolve KPIs prontos (strings formatadas) + detalhes p/ a página da área.
// Reutilizado pela tela inicial (executivo) e pelas páginas por área.
import 'server-only'
import { db, fmtNum } from '@/lib/data'
import { hojeSP } from '@/domain/kanban'
import { statusTarefa } from '@/domain/crm'
import { intervaloMesAtual, pct, somar, contarPor, type Kpi } from '@/domain/dashboard'

const reais = (v: number) => `R$ ${fmtNum(v, 0)}`
const m2 = (v: number) => `${fmtNum(v, 0)} m²`

// ── COMERCIAL ────────────────────────────────────────────────────────────────
export interface DashComercial {
  kpis: Kpi[]
  funil: { etapa: string; n: number; valor: number }[]
  vendidosMes: number
  perdidosMes: number
  conversao: number
  tarefas: { atrasadas: number; hoje: number }
}

const ETAPAS_ORDEM = ['LEAD', 'ATENDIMENTO', 'ORCAMENTO', 'NEGOCIACAO', 'VENDIDO', 'PERDIDO']
const ROTULO_ETAPA: Record<string, string> = {
  LEAD: 'Lead', ATENDIMENTO: 'Em atendimento', ORCAMENTO: 'Orçamento', NEGOCIACAO: 'Negociação', VENDIDO: 'Vendido', PERDIDO: 'Perdido',
}

export async function dashboardComercial(): Promise<DashComercial> {
  const hoje = hojeSP()
  const mes = intervaloMesAtual(hoje)

  const [{ data: negs }, { data: tars }] = await Promise.all([
    db().from('toledo_negocios').select('etapa, valor_estimado, ganho_em, perdido_em').limit(2000),
    db().from('toledo_atividades_crm').select('data_tarefa').eq('tipo', 'TAREFA').eq('concluida', false).limit(2000),
  ])
  const negocios = negs ?? []

  const abertas = negocios.filter((n) => n.etapa !== 'VENDIDO' && n.etapa !== 'PERDIDO')
  const funil = ETAPAS_ORDEM.filter((e) => e !== 'PERDIDO').map((etapa) => {
    const da = negocios.filter((n) => n.etapa === etapa)
    return { etapa: ROTULO_ETAPA[etapa] ?? etapa, n: da.length, valor: somar(da, (x) => x.valor_estimado) }
  })
  const noMes = (iso: string | null) => iso != null && iso.slice(0, 10) >= mes.inicio && iso.slice(0, 10) < mes.proximo
  const vendidosMes = negocios.filter((n) => n.etapa === 'VENDIDO' && noMes(n.ganho_em)).length
  const perdidosMes = negocios.filter((n) => n.etapa === 'PERDIDO' && noMes(n.perdido_em)).length
  const conversao = pct(vendidosMes, vendidosMes + perdidosMes)

  let atrasadas = 0
  let hojeT = 0
  for (const t of tars ?? []) {
    const s = statusTarefa(t.data_tarefa, hoje)
    if (s === 'ATRASADA') atrasadas++
    else if (s === 'HOJE') hojeT++
  }

  const valorFunil = somar(abertas, (x) => x.valor_estimado)
  const kpis: Kpi[] = [
    { titulo: 'Leads abertos', valor: String(abertas.length), sub: 'no funil', tom: 'azul' },
    { titulo: 'Valor no funil', valor: reais(valorFunil), sub: 'em negociação', tom: 'cinza' },
    { titulo: 'Vendidos', valor: String(vendidosMes), sub: mes.rotulo, tom: 'verde' },
    { titulo: 'Tarefas atrasadas', valor: String(atrasadas), sub: `${hojeT} para hoje`, tom: atrasadas > 0 ? 'vermelho' : 'cinza' },
  ]
  return { kpis, funil, vendidosMes, perdidosMes, conversao, tarefas: { atrasadas, hoje: hojeT } }
}

// ── PRODUÇÃO (PCP) ───────────────────────────────────────────────────────────
export interface DashProducao {
  kpis: Kpi[]
  ops: { pendente: number; em_producao: number; finalizado: number }
  producaoMesM2: number
  maquinas: { operando: number; fora: number; lista: { nome: string; status: string; motivo: string | null }[] }
  mesRotulo: string
}

export async function dashboardProducao(): Promise<DashProducao> {
  const mes = intervaloMesAtual(hojeSP())
  const [{ data: ops }, { data: maqs }, { data: opItens }] = await Promise.all([
    db().from('toledo_ordens_producao').select('status').limit(3000),
    db().from('toledo_maquinas').select('nome, status_operacional, status_motivo').eq('ativo', true).limit(200),
    db().from('toledo_op_itens').select('op:op_id(status, finalizado_ts), item:item_id(area_m2)').limit(4000),
  ])
  const porStatus = contarPor(ops ?? [], (o) => o.status)

  // m² finalizados no mês (OP FINALIZADO + finalizado_ts no mês).
  let producaoMesM2 = 0
  for (const oi of (opItens ?? []) as unknown as { op: { status: string; finalizado_ts: string | null } | null; item: { area_m2: number | string | null } | null }[]) {
    const op = oi.op
    if (!op || op.status !== 'FINALIZADO' || !op.finalizado_ts) continue
    const d = op.finalizado_ts.slice(0, 10)
    if (d >= mes.inicio && d < mes.proximo) producaoMesM2 += Number(oi.item?.area_m2 ?? 0)
  }
  producaoMesM2 = Math.round(producaoMesM2 * 100) / 100

  const maquinas = (maqs ?? []) as { nome: string; status_operacional: string; status_motivo: string | null }[]
  const fora = maquinas.filter((m) => m.status_operacional !== 'OPERANDO')

  const kpis: Kpi[] = [
    { titulo: 'Em produção', valor: String(porStatus.EM_PRODUCAO ?? 0), sub: 'OPs rodando', tom: 'laranja' },
    { titulo: 'Na fila', valor: String(porStatus.PENDENTE ?? 0), sub: 'OPs pendentes', tom: 'cinza' },
    { titulo: 'Produzido', valor: m2(producaoMesM2), sub: mes.rotulo, tom: 'verde' },
    { titulo: 'Máquinas fora', valor: String(fora.length), sub: `de ${maquinas.length}`, tom: fora.length > 0 ? 'vermelho' : 'verde' },
  ]
  return {
    kpis,
    ops: { pendente: porStatus.PENDENTE ?? 0, em_producao: porStatus.EM_PRODUCAO ?? 0, finalizado: porStatus.FINALIZADO ?? 0 },
    producaoMesM2,
    maquinas: { operando: maquinas.length - fora.length, fora: fora.length, lista: fora.map((m) => ({ nome: m.nome, status: m.status_operacional, motivo: m.status_motivo })) },
    mesRotulo: mes.rotulo,
  }
}

// ── FINANCEIRO (PEDIDOS) ─────────────────────────────────────────────────────
export interface DashFinanceiro {
  kpis: Kpi[]
  pagamento: { pendente: number; parcial: number; pago: number }
  valorEmAberto: number
  faturadoMes: number
  prioritarios: number
  mesRotulo: string
}

export async function dashboardFinanceiro(): Promise<DashFinanceiro> {
  const mes = intervaloMesAtual(hojeSP())
  const { data } = await db().from('toledo_pedidos').select('status_pagamento, valor_total, prioridade, criado_em').limit(5000)
  const pedidos = (data ?? []) as { status_pagamento: string; valor_total: number | string | null; prioridade: boolean; criado_em: string }[]

  const porPag = contarPor(pedidos, (p) => p.status_pagamento)
  const valorEmAberto = somar(pedidos.filter((p) => p.status_pagamento !== 'PAGO'), (p) => p.valor_total)
  const noMes = (iso: string) => iso.slice(0, 10) >= mes.inicio && iso.slice(0, 10) < mes.proximo
  const faturadoMes = somar(pedidos.filter((p) => p.status_pagamento === 'PAGO' && noMes(p.criado_em)), (p) => p.valor_total)
  const prioritarios = pedidos.filter((p) => p.prioridade && p.status_pagamento !== 'PAGO').length

  const kpis: Kpi[] = [
    { titulo: 'Sem pagamento', valor: String(porPag.PENDENTE ?? 0), sub: 'pedidos pendentes', tom: (porPag.PENDENTE ?? 0) > 0 ? 'vermelho' : 'cinza' },
    { titulo: 'A receber', valor: reais(valorEmAberto), sub: 'em aberto', tom: 'laranja' },
    { titulo: 'Faturado', valor: reais(faturadoMes), sub: mes.rotulo, tom: 'verde' },
    { titulo: 'Prioritários', valor: String(prioritarios), sub: 'aguardando', tom: prioritarios > 0 ? 'amarelo' : 'cinza' },
  ]
  return {
    kpis,
    pagamento: { pendente: porPag.PENDENTE ?? 0, parcial: porPag.PARCIAL ?? 0, pago: porPag.PAGO ?? 0 },
    valorEmAberto,
    faturadoMes,
    prioritarios,
    mesRotulo: mes.rotulo,
  }
}

// ── ESTOQUE MP ───────────────────────────────────────────────────────────────
export interface DashEstoque {
  kpis: Kpi[]
  total: number
  baixos: { nome: string; categoria: string; estoque: number; minimo: number }[]
  valorEstoque: number
  porCategoria: Record<string, number>
}

export async function dashboardEstoque(): Promise<DashEstoque> {
  const { data } = await db()
    .from('toledo_materiais')
    .select('nome, categoria, estoque_atual, min_kg, custo_medio, custo_referencia')
    .eq('ativo', true)
    .limit(2000)
  const mats = (data ?? []) as { nome: string; categoria: string; estoque_atual: number | string | null; min_kg: number | string | null; custo_medio: number | string | null; custo_referencia: number | string | null }[]

  const baixos = mats
    .filter((m) => m.min_kg != null && Number(m.estoque_atual) < Number(m.min_kg))
    .map((m) => ({ nome: m.nome, categoria: m.categoria, estoque: Number(m.estoque_atual), minimo: Number(m.min_kg) }))
  const valorEstoque = somar(mats, (m) => Number(m.estoque_atual ?? 0) * Number(m.custo_medio ?? m.custo_referencia ?? 0))
  const porCategoria = contarPor(mats, (m) => m.categoria)

  const kpis: Kpi[] = [
    { titulo: 'Materiais', valor: String(mats.length), sub: 'ativos', tom: 'cinza' },
    { titulo: 'Abaixo do mínimo', valor: String(baixos.length), sub: 'repor', tom: baixos.length > 0 ? 'vermelho' : 'verde' },
    { titulo: 'Valor em estoque', valor: reais(valorEstoque), sub: 'custo estimado', tom: 'azul' },
  ]
  return { kpis, total: mats.length, baixos, valorEstoque, porCategoria }
}
