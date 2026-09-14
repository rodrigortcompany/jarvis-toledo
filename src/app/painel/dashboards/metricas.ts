// Núcleo de dados dos DASHBOARDS (server-only). Cada função agrega uma área e
// devolve KPIs prontos + detalhes p/ a página da área e p/ os gráficos (SVG).
// As métricas de PERÍODO (vendas, faturamento, produção) respeitam o filtro
// `range`; as de estado atual (fila, estoque, máquinas) são ponto-no-tempo.
import 'server-only'
import { db, fmtNum } from '@/lib/data'
import { hojeSP } from '@/domain/kanban'
import { ETAPAS as ETAPAS_CRM, statusTarefa } from '@/domain/crm'
import { intervaloPeriodo, dentroDoIntervalo, pct, somar, contarPor, type Intervalo, type Kpi } from '@/domain/dashboard'
import { avancoFunil, type AvancoFunil } from '@/domain/funil-avanco'
import { linhasOuFalha, type Leitura } from '@/domain/leitura'
import {
  ETAPAS_DO_DASHBOARD_COMERCIAL,
  agregarFunil,
  type EtapaConfiguradaFunil,
  type LinhaNegocioFunil,
} from '@/domain/funil-agregado'
import {
  carteiraAReceber,
  recebidoNoPeriodo,
  totalAReceber,
  type PagamentoDoPedido,
  type PedidoFinanceiro,
  type RecebivelPrevisto,
} from '@/domain/financeiro-agregado'
import { materiaisAbaixoDoMinimo, type LinhaMaterial } from '@/domain/estoque-agregado'
import {
  agregarProducao,
  type LinhaMaquina,
  type LinhaOp,
  type LinhaOpItem,
  type LinhasProducao,
} from '@/domain/producao-agregada'

const reais = (v: number) => `R$ ${fmtNum(v, 0)}`
const m2 = (v: number) => `${fmtNum(v, 0)} m²`
const periodoPadrao = () => intervaloPeriodo('30d', hojeSP())

/** Um ponto de gráfico (barras/rosca). */
export interface PontoGrafico {
  rotulo: string
  valor: number
  tom?: 'cinza' | 'verde' | 'vermelho' | 'laranja' | 'amarelo' | 'azul' | 'roxo' | 'ouro'
}

// ── COMERCIAL ────────────────────────────────────────────────────────────────
export interface DashComercial {
  kpis: Kpi[]
  funil: { etapa: string; n: number; valor: number }[]
  graficoFunil: PontoGrafico[]
  vendidos: number
  perdidos: number
  conversao: number
  tarefas: { atrasadas: number; hoje: number }
  periodoRotulo: string
}

// Etapas, rótulos e cores vêm do CRM (domain/crm.ts) — o dashboard não pode ter
// opinião própria sobre o funil. Antes esta lista era uma cópia, e cópia de
// enum é onde etapa nova some do gráfico sem ninguém perceber.
const TOM_ETAPA: Record<string, PontoGrafico['tom']> = Object.fromEntries(ETAPAS_CRM.map((e) => [e.rotulo, e.v]))

/**
 * A consulta de negócios do funil mora num lugar só: o dashboard comercial
 * recorta por vendedora, a parede lê o time inteiro.
 */
function consultaNegocios(vendedorIds: string[]) {
  let q = db().from('toledo_negocios').select('id, etapa, valor_estimado, ganho_em, perdido_em').limit(3000)
  if (vendedorIds.length > 0) q = q.in('vendedor_id', vendedorIds)
  return q
}

/**
 * @param vendedorIds Recorta o painel na carteira de UM OU MAIS vendedoras
 *   (seleção múltipla — Rodrigo, 11/08/2026). Lista vazia ou `null` = time
 *   inteiro, que é o padrão (só a gestão escolhe recortar — ver
 *   dashboards/comercial/page.tsx). Um único id dá o mesmo resultado de antes.
 */
export async function dashboardComercial(range?: Intervalo, vendedorIds?: string[] | null): Promise<DashComercial> {
  const r = range ?? periodoPadrao()
  const hoje = hojeSP()
  // Filtra ids vazios/duplicados de saída — `.in()` com lista vazia devolveria
  // ZERO linhas (não "todas"), então o vazio precisa cair no ramo sem filtro.
  const ids = [...new Set((vendedorIds ?? []).filter(Boolean))]

  const [{ data: negs }, { data: tars }] = await Promise.all([
    consultaNegocios(ids),
    // Tarefa não tem vendedor próprio: ela é da vendedora DO NEGÓCIO. Por isso
    // vem o negocio_id e o recorte acontece logo abaixo, contra a carteira.
    db()
      .from('toledo_atividades_crm')
      .select('data_tarefa, negocio_id')
      .eq('tipo', 'TAREFA')
      .eq('concluida', false)
      .limit(3000),
  ])
  const negocios = negs ?? []

  const abertas = negocios.filter((n) => n.etapa !== 'VENDIDO' && n.etapa !== 'PERDIDO')
  // A conta de "quantos e quanto por etapa" é a mesma do bloco de funil do
  // dashboard comercial e da parede da fábrica (domain/funil-agregado).
  const funil = agregarFunil(negocios, ETAPAS_DO_DASHBOARD_COMERCIAL)
  // ⚠️ Filtrar pelo VALOR da etapa, nunca pelo rótulo. Este filtro dizia
  // `!== 'Vendido'` e parou de casar no dia em que o rótulo virou 'Ganho' —
  // aí a barra de ganhos (que não tem corte de período, é de todos os tempos)
  // entrou no gráfico e achatou o pipeline aberto até virar fiapo. Rótulo é
  // texto de tela e muda; o valor é contrato.
  const graficoFunil: PontoGrafico[] = funil
    .filter((f) => f.valor_etapa !== 'VENDIDO')
    .map((f) => ({ rotulo: f.etapa, valor: f.n, tom: TOM_ETAPA[f.etapa] ?? 'cinza' }))

  const vendidos = negocios.filter((n) => n.etapa === 'VENDIDO' && dentroDoIntervalo(n.ganho_em, r)).length
  const perdidos = negocios.filter((n) => n.etapa === 'PERDIDO' && dentroDoIntervalo(n.perdido_em, r)).length
  const conversao = pct(vendidos, vendidos + perdidos)

  let atrasadas = 0
  let hojeT = 0
  // Tarefa não tem vendedor_id próprio — o recorte dela vem de já estar (ou
  // não) na `negocios` filtrada acima, então segue o `ids` automaticamente,
  // com 1 vendedora ou com várias.
  const idsDaCarteira = ids.length > 0 ? new Set(negocios.map((n) => n.id as string)) : null
  for (const t of tars ?? []) {
    if (idsDaCarteira && !idsDaCarteira.has(t.negocio_id as string)) continue
    const s = statusTarefa(t.data_tarefa, hoje)
    if (s === 'ATRASADA') atrasadas++
    else if (s === 'HOJE') hojeT++
  }

  const valorFunil = somar(abertas, (x) => x.valor_estimado)
  const kpis: Kpi[] = [
    { titulo: 'Leads abertos', valor: String(abertas.length), sub: 'no funil (agora)', tom: 'azul' },
    { titulo: 'Valor no funil', valor: reais(valorFunil), sub: 'em negociação', tom: 'cinza' },
    { titulo: 'Vendidos', valor: String(vendidos), sub: r.rotulo, tom: 'verde' },
    { titulo: 'Conversão', valor: `${fmtNum(conversao, 1)}%`, sub: `${vendidos} ganhos / ${perdidos} perdidos`, tom: conversao >= 50 ? 'verde' : 'amarelo' },
  ]
  return { kpis, funil, graficoFunil, vendidos, perdidos, conversao, tarefas: { atrasadas, hoje: hojeT }, periodoRotulo: r.rotulo }
}

/** Negócios do time inteiro e as etapas configuradas — o que a parede precisa para o funil. */
export interface LinhasFunil {
  negocios: LinhaNegocioFunil[]
  etapas: EtapaConfiguradaFunil[]
}

export type LeiturasFunil = [Leitura<LinhaNegocioFunil>, Leitura<EtapaConfiguradaFunil>]

async function consultarFunil(): Promise<LeiturasFunil> {
  const [negocios, etapas] = await Promise.all([
    consultaNegocios([]),
    db().from('toledo_etapas_funil').select('chave, rotulo, ordem, ativo, sistema').order('ordem'),
  ])
  return [negocios as Leitura<LinhaNegocioFunil>, etapas as Leitura<EtapaConfiguradaFunil>]
}

/**
 * Leitura do funil que LANÇA quando qualquer consulta volta com erro — para a
 * parede.
 *
 * 🔴 A das etapas é a que mais importa: lida como lista vazia, ela faria o
 * funil cair nas etapas do código (`funilAberto`) e mostrar colunas que a
 * equipe desligou, com nomes que ela trocou — sem erro nenhum.
 */
export async function lerLinhasFunil(consultar: () => Promise<LeiturasFunil> = consultarFunil): Promise<LinhasFunil> {
  const [negocios, etapas] = await consultar()
  return {
    negocios: linhasOuFalha(negocios, 'os negócios do funil'),
    etapas: linhasOuFalha(etapas, 'as etapas do funil'),
  }
}

// ── PRODUÇÃO (PCP) ───────────────────────────────────────────────────────────
export interface DashProducao {
  kpis: Kpi[]
  ops: { pendente: number; em_producao: number; finalizado: number }
  graficoOps: PontoGrafico[]
  producaoM2: number
  maquinas: { operando: number; fora: number; lista: { nome: string; status: string; motivo: string | null }[] }
  periodoRotulo: string
}

/** As três consultas da produção, na ordem de `LinhasProducao`: ordens, máquinas, itens das ordens. */
export type LeiturasProducao = [Leitura<LinhaOp>, Leitura<LinhaMaquina>, Leitura<LinhaOpItem>]

/** As consultas moram num lugar só; o que muda entre as duas leituras abaixo é o que se faz com o erro. */
async function consultarProducao(): Promise<LeiturasProducao> {
  const [ops, maqs, opItens] = await Promise.all([
    db().from('toledo_ordens_producao').select('status').limit(3000),
    db().from('toledo_maquinas').select('nome, status_operacional, status_motivo').eq('ativo', true).limit(200),
    db().from('toledo_op_itens').select('op:op_id(status, finalizado_ts), item:item_id(area_m2)').limit(4000),
  ])
  return [
    ops as Leitura<LinhaOp>,
    maqs as Leitura<LinhaMaquina>,
    // O PostgREST tipa o embed `op:op_id(...)` como lista; na prática é um objeto.
    opItens as unknown as Leitura<LinhaOpItem>,
  ]
}

/**
 * Leitura da produção que LANÇA quando qualquer consulta volta com erro — para
 * quem não pode exibir zero no lugar de "não li" (a parede da fábrica).
 *
 * `consultar` é injetável só para teste: é assim que se prova, sem banco, que
 * uma falha não vira número.
 */
export async function lerLinhasProducao(consultar: () => Promise<LeiturasProducao> = consultarProducao): Promise<LinhasProducao> {
  const [ops, maquinas, opItens] = await consultar()
  return {
    ops: linhasOuFalha(ops, 'as ordens de produção'),
    maquinas: linhasOuFalha(maquinas, 'as máquinas'),
    opItens: linhasOuFalha(opItens, 'os itens das ordens'),
  }
}

export async function dashboardProducao(range?: Intervalo): Promise<DashProducao> {
  const r = range ?? periodoPadrao()
  const [ops, maqs, opItens] = await consultarProducao()
  // ⚠️ Comportamento de sempre das telas logadas (home e dashboard de
  // produção): consulta com erro entra como lista vazia. Mantido de propósito
  // — lá há alguém olhando que recarrega. A parede usa `lerLinhasProducao`.
  const { ops: contagem, producaoM2, maquinas } = agregarProducao(
    { ops: ops.data ?? [], maquinas: maqs.data ?? [], opItens: opItens.data ?? [] },
    r,
  )

  const graficoOps: PontoGrafico[] = [
    { rotulo: 'Na fila', valor: contagem.pendente, tom: 'cinza' },
    { rotulo: 'Em produção', valor: contagem.em_producao, tom: 'laranja' },
    { rotulo: 'Finalizadas', valor: contagem.finalizado, tom: 'verde' },
  ]
  const totalMaquinas = maquinas.operando + maquinas.fora
  const kpis: Kpi[] = [
    { titulo: 'Em produção', valor: String(contagem.em_producao), sub: 'OPs rodando (agora)', tom: 'laranja' },
    { titulo: 'Na fila', valor: String(contagem.pendente), sub: 'OPs pendentes', tom: 'cinza' },
    { titulo: 'Produzido', valor: m2(producaoM2), sub: r.rotulo, tom: 'verde' },
    { titulo: 'Máquinas fora', valor: String(maquinas.fora), sub: `de ${totalMaquinas}`, tom: maquinas.fora > 0 ? 'vermelho' : 'verde' },
  ]
  return {
    kpis,
    ops: contagem,
    graficoOps,
    producaoM2,
    maquinas,
    periodoRotulo: r.rotulo,
  }
}

// ── FINANCEIRO (PEDIDOS) ─────────────────────────────────────────────────────
export interface DashFinanceiro {
  kpis: Kpi[]
  pagamento: { pendente: number; parcial: number; pago: number }
  graficoPagamento: PontoGrafico[]
  valorEmAberto: number
  faturado: number
  prioritarios: number
  periodoRotulo: string
}

// As consultas moram num lugar só; o dashboard lê pedidos e pagamentos, a
// parede lê também as parcelas (o vencido depende delas).
// KPI financeiro conta PEDIDO, não orçamento (ver financeiro/page.tsx).
const consultaPedidosLiberados = () =>
  db().from('toledo_pedidos').select('id, status_pagamento, valor_total, prioridade, previsao_entrega').not('liberado_em', 'is', null).limit(5000)
const consultaPagamentosDePedidos = () => db().from('toledo_pedido_pagamentos').select('pedido_id, valor, data').limit(20000)
const consultaRecebiveis = () => db().from('toledo_fin_recebiveis').select('pedido_id, vencimento_previsto, status').limit(20000)

export async function dashboardFinanceiro(range?: Intervalo): Promise<DashFinanceiro> {
  const r = range ?? periodoPadrao()
  const [{ data: pedData }, { data: pagData }] = await Promise.all([consultaPedidosLiberados(), consultaPagamentosDePedidos()])
  const pedidos = (pedData ?? []) as (PedidoFinanceiro & { prioridade: boolean })[]
  const pagamentos = (pagData ?? []) as PagamentoDoPedido[]

  const porPag = contarPor(pedidos, (p) => p.status_pagamento)
  // Saldo pelo ledger real, e recebido pela DATA DE CAIXA — a mesma conta do
  // cockpit, do contas a receber e da parede (domain/financeiro-agregado).
  // Sem parcelas: o vencimento não entra em nenhum número deste dashboard.
  const valorEmAberto = totalAReceber(carteiraAReceber(pedidos, pagamentos, []))
  const faturado = recebidoNoPeriodo(pagamentos, r)
  const prioritarios = pedidos.filter((p) => p.prioridade && p.status_pagamento !== 'PAGO').length

  const graficoPagamento: PontoGrafico[] = [
    { rotulo: 'Pendente', valor: porPag.PENDENTE ?? 0, tom: 'vermelho' },
    { rotulo: 'Parcial', valor: porPag.PARCIAL ?? 0, tom: 'amarelo' },
    { rotulo: 'Pago', valor: porPag.PAGO ?? 0, tom: 'verde' },
  ]
  const kpis: Kpi[] = [
    { titulo: 'Sem pagamento', valor: String(porPag.PENDENTE ?? 0), sub: 'pedidos pendentes', tom: (porPag.PENDENTE ?? 0) > 0 ? 'vermelho' : 'cinza' },
    { titulo: 'A receber', valor: reais(valorEmAberto), sub: 'saldo real em aberto', tom: 'laranja' },
    { titulo: 'Recebido', valor: reais(faturado), sub: `${r.rotulo} · caixa`, tom: 'verde' },
    { titulo: 'Prioritários', valor: String(prioritarios), sub: 'aguardando', tom: prioritarios > 0 ? 'amarelo' : 'cinza' },
  ]
  return { kpis, pagamento: { pendente: porPag.PENDENTE ?? 0, parcial: porPag.PARCIAL ?? 0, pago: porPag.PAGO ?? 0 }, graficoPagamento, valorEmAberto, faturado, prioritarios, periodoRotulo: r.rotulo }
}

export interface LinhasFinanceiro {
  pedidos: PedidoFinanceiro[]
  pagamentos: PagamentoDoPedido[]
  recebiveis: RecebivelPrevisto[]
}

export type LeiturasFinanceiro = [Leitura<PedidoFinanceiro>, Leitura<PagamentoDoPedido>, Leitura<RecebivelPrevisto>]

async function consultarFinanceiro(): Promise<LeiturasFinanceiro> {
  const [pedidos, pagamentos, recebiveis] = await Promise.all([consultaPedidosLiberados(), consultaPagamentosDePedidos(), consultaRecebiveis()])
  return [pedidos as Leitura<PedidoFinanceiro>, pagamentos as Leitura<PagamentoDoPedido>, recebiveis as Leitura<RecebivelPrevisto>]
}

/**
 * Leitura do financeiro que LANÇA quando qualquer consulta volta com erro — para
 * a parede.
 *
 * 🔴 Parcelas lidas como lista vazia não zeram nada: fazem cada pedido vencer na
 * previsão de entrega, e o "vencido" muda de valor calado. Pagamentos lidos como
 * vazio inflam o "a receber" até o valor total da carteira.
 */
export async function lerLinhasFinanceiro(consultar: () => Promise<LeiturasFinanceiro> = consultarFinanceiro): Promise<LinhasFinanceiro> {
  const [pedidos, pagamentos, recebiveis] = await consultar()
  return {
    pedidos: linhasOuFalha(pedidos, 'os pedidos liberados'),
    pagamentos: linhasOuFalha(pagamentos, 'os pagamentos dos pedidos'),
    recebiveis: linhasOuFalha(recebiveis, 'as parcelas a receber'),
  }
}

// ── ESTOQUE MP (ponto-no-tempo, sem filtro de período) ───────────────────────
export interface DashEstoque {
  kpis: Kpi[]
  total: number
  baixos: { nome: string; categoria: string; estoque: number; minimo: number }[]
  valorEstoque: number
  porCategoria: Record<string, number>
  graficoCategoria: PontoGrafico[]
}

const TOM_CATEGORIA: Record<string, PontoGrafico['tom']> = { BOBINA: 'azul', ISOLANTE: 'laranja', COLA: 'roxo', FILME: 'amarelo', OUTRO: 'cinza' }

type LinhaMaterialComCusto = LinhaMaterial & { custo_medio: number | string | null; custo_referencia: number | string | null }

/** A consulta de materiais mora num lugar só: o dashboard e a parede leem a mesma lista. */
async function consultarMateriais(): Promise<Leitura<LinhaMaterialComCusto>> {
  const leitura = await db()
    .from('toledo_materiais')
    .select('nome, categoria, unidade, estoque_atual, min_kg, custo_medio, custo_referencia')
    .eq('ativo', true)
    .limit(2000)
  return leitura as Leitura<LinhaMaterialComCusto>
}

/**
 * Leitura dos materiais que LANÇA no erro — para a parede.
 *
 * 🔴 Lida como lista vazia, ela vira "Tudo acima do mínimo" em VERDE: a
 * afirmação de que ninguém precisa comprar bobina, num dia em que o banco só
 * não respondeu.
 */
export async function lerLinhasEstoque(consultar: () => Promise<Leitura<LinhaMaterial>> = consultarMateriais): Promise<LinhaMaterial[]> {
  return linhasOuFalha(await consultar(), 'os materiais do estoque')
}

export async function dashboardEstoque(): Promise<DashEstoque> {
  const { data } = await consultarMateriais()
  const mats = data ?? []

  // Mesma conta da parede da fábrica (domain/estoque-agregado).
  const baixos = materiaisAbaixoDoMinimo(mats)
  const valorEstoque = somar(mats, (m) => Number(m.estoque_atual ?? 0) * Number(m.custo_medio ?? m.custo_referencia ?? 0))
  const porCategoria = contarPor(mats, (m) => m.categoria)
  const graficoCategoria: PontoGrafico[] = Object.entries(porCategoria)
    .sort((a, b) => b[1] - a[1])
    .map(([cat, n]) => ({ rotulo: cat, valor: n, tom: TOM_CATEGORIA[cat] ?? 'cinza' }))

  const kpis: Kpi[] = [
    { titulo: 'Materiais', valor: String(mats.length), sub: 'ativos', tom: 'cinza' },
    { titulo: 'Abaixo do mínimo', valor: String(baixos.length), sub: 'repor', tom: baixos.length > 0 ? 'vermelho' : 'verde' },
    { titulo: 'Valor em estoque', valor: reais(valorEstoque), sub: 'custo estimado', tom: 'azul' },
  ]
  return { kpis, total: mats.length, baixos, valorEstoque, porCategoria, graficoCategoria }
}

/**
 * RELATÓRIO DE AVANÇO DO FUNIL — a safra que ENTROU no período.
 *
 * Diferente de `dashboardComercial`, que fotografa onde a carteira está agora.
 * Aqui o recorte é por `criado_em`: pega quem entrou na janela e pergunta até
 * onde cada um foi. É o "de cada 100 leads, quantos fecham" que o Kaique lê.
 *
 * O histórico vem de `toledo_eventos_status` — sem ele, quem PERDEU não teria
 * como dizer em que etapa a venda morreu (a etapa atual só diz "PERDIDO").
 */
export async function avancoFunilComercial(range?: Intervalo, vendedorIds?: string[] | null): Promise<AvancoFunil> {
  const r = range ?? periodoPadrao()
  // `criado_em` é timestamp; o fim do intervalo é um dia, então compara com o
  // dia seguinte pra não perder quem entrou no último dia depois das 00:00.
  const fimExclusivo = `${r.fim}T23:59:59.999-03:00`
  // Mesma regra de dashboardComercial: vazio precisa cair no ramo sem filtro,
  // porque `.in()` com lista vazia devolveria ZERO linhas, não "todas".
  const ids = [...new Set((vendedorIds ?? []).filter(Boolean))]

  let q = db()
    .from('toledo_negocios')
    .select('id, etapa')
    .gte('criado_em', `${r.inicio}T00:00:00-03:00`)
    .lte('criado_em', fimExclusivo)
    .limit(5000)
  if (ids.length > 0) q = q.in('vendedor_id', ids)

  const { data: negs } = await q

  const negocios = (negs ?? []) as { id: string; etapa: string }[]
  if (negocios.length === 0) return avancoFunil([], [])

  const { data: evs } = await db()
    .from('toledo_eventos_status')
    .select('entidade_id, para')
    .eq('entidade', 'negocio')
    .in('entidade_id', negocios.map((n) => n.id))
    .limit(20000)

  return avancoFunil(negocios, (evs ?? []) as { entidade_id: string; para: string }[])
}
