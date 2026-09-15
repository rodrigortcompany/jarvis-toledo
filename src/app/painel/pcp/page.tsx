// Kanban de Produção (PCP) — spec-kanban.md. Server Component: busca OPs via db(),
// agrupa com src/domain/kanban.ts (puro, testado) e entrega ao board client.
// KPIs retratam o TODO (não mudam com filtro — comportamento do original, §8.2).

import { redirect } from 'next/navigation'
import Link from 'next/link'
import { db, exigirTelaDaRota, fmtNum, fmtData } from '@/lib/data'
import { Btn, Card, Input, Kpi, PageHeader, Select } from '@/components/ui'
import {
  agruparKanban,
  calcularKpis,
  filtrarCards,
  hojeSP,
  janelaFinalizados,
  type CardOP,
  type ItemCard,
  type RegraDestaque,
  type StatusMaquina,
  type TipoProduto, pedidosSemProducao } from '@/domain/kanban'
import type { StatusOP } from '@/domain/status'
import { BoardKanban, type MaquinaKanban, type VeiculoKanban } from '@/app/painel/pcp/board'

// ── Linhas do PostgREST (joins aninhados) ───────────────────────────────────

interface ItemRow {
  id: string
  cor: string | null
  isolante_espessura_mm: number | string | null
  pintura_face: string | null
  pintura_cor: string | null
  com_filme: boolean
  area_m2: number | string
  produto: { nome: string; tipo: string; regras_destaque: unknown } | null
  medidas: { quantidade: number }[]
  unidade: string | null
  quantidade_un: number | null
}

interface OpRow {
  id: string
  pedido_id: string
  status: StatusOP
  /** Ordem desta OP dentro do pedido (10076/1). Ver domain/parte-do-pedido. */
  parte: number | null
  partes_total: number | null
  entrada_ts: string | null
  finalizado_ts: string | null
  maquina_id: string | null
  pedido: {
    numero: number
    prioridade: boolean
    previsao_producao: string | null
    data_maxima_entrega: string | null
    data_prevista_pcp: string | null
    retirada_cliente: boolean | null
    veiculo_previsto_id: string | null
    veiculo: { identificacao: string } | null
    cliente: { nome: string } | null
  } | null
  op_itens: { item: ItemRow | null }[]
}

interface MaquinaRow {
  id: string
  nome: string
  tipos_produto: string[] | null
  status_operacional: string | null
  status_motivo: string | null
}

const TIPOS_FILTRO: { valor: TipoProduto; rotulo: string }[] = [
  { valor: 'TRAPEZIO_100', rotulo: 'Trapézio 100' },
  { valor: 'TRAPEZIO_25', rotulo: 'Trapézio 25' },
  { valor: 'TRAPEZIO_40', rotulo: 'Trapézio 40' },
  { valor: 'SANDUICHE', rotulo: 'Sanduíche' },
  { valor: 'FORRO', rotulo: 'Forro' },
  { valor: 'CUMIEIRA', rotulo: 'Cumieira' },
  { valor: 'OUTRO', rotulo: 'Outro' },
]

function paraItemCard(r: ItemRow | null): ItemCard {
  const regras = Array.isArray(r?.produto?.regras_destaque) ? (r!.produto!.regras_destaque as RegraDestaque[]) : []
  return {
    produtoNome: r?.produto?.nome ?? 'SEM PRODUTO',
    produtoTipo: (r?.produto?.tipo ?? 'OUTRO') as TipoProduto,
    cor: r?.cor ?? null,
    isolanteEspessuraMm: r?.isolante_espessura_mm != null ? Number(r.isolante_espessura_mm) : null,
    pinturaFace: r?.pintura_face ?? null,
    pinturaCor: r?.pintura_cor ?? null,
    comFilme: Boolean(r?.com_filme),
    areaM2: Number(r?.area_m2 ?? 0),
    telhas: (r?.medidas ?? []).reduce((acc, m) => acc + Number(m.quantidade), 0),
    pecas: r?.unidade === 'UN' ? Number(r.quantidade_un ?? 0) : null,
    regrasDestaque: regras,
  }
}

function paraCard(r: OpRow): CardOP {
  return {
    id: r.id,
    pedidoId: r.pedido_id,
    numero: Number(r.pedido?.numero ?? 0),
    parte: r.parte ?? null,
    partesTotal: r.partes_total ?? null,
    cliente: r.pedido?.cliente?.nome ?? 'Sem cliente',
    status: r.status,
    prioridade: Boolean(r.pedido?.prioridade),
    previsao: r.pedido?.previsao_producao ?? null,
    dataMaximaEntrega: r.pedido?.data_maxima_entrega ?? null,
    dataPrevistaPcp: r.pedido?.data_prevista_pcp ?? null,
    veiculoPrevistoId: r.pedido?.veiculo_previsto_id ?? null,
    veiculoPrevistoNome: r.pedido?.veiculo?.identificacao ?? null,
    retiradaCliente: Boolean(r.pedido?.retirada_cliente),
    entradaTs: r.entrada_ts,
    finalizadoTs: r.finalizado_ts,
    maquinaId: r.maquina_id,
    itens: r.op_itens.map((oi) => paraItemCard(oi.item)),
  }
}

/** Soma dias a uma data 'yyyy-mm-dd' (UTC puro — sem aritmética de Date local). */
function addDiasISO(iso: string, dias: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + dias)).toISOString().slice(0, 10)
}

export default async function PcpPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; data?: string; tipo?: string }>
}) {
  // try/catch obrigatório: sem ele o AcessoNegado sobe como erro e a pessoa vê
  // uma PÁGINA EM BRANCO em vez de "sem acesso" (achado testando com a vendedora).
  let perfilCtx
  try {
    perfilCtx = await exigirTelaDaRota('pcp', 'producao')
  } catch {
    redirect('/sem-acesso')
  }
  const { perfil } = perfilCtx
  const podeGerenciar = perfil.papel !== 'producao' // producao só move status (spec §1)
  const sp = await searchParams
  const hoje = hojeSP()

  const [rOps, rMaquinas, rVeiculos, rLiberados] = await Promise.all([
    db()
      .from('toledo_ordens_producao')
      .select(
        `id, pedido_id, status, entrada_ts, finalizado_ts, maquina_id,
         pedido:toledo_pedidos(numero, prioridade, previsao_producao, data_maxima_entrega, data_prevista_pcp,
           retirada_cliente, veiculo_previsto_id, veiculo:veiculo_previsto_id(identificacao),
           cliente:toledo_clientes(nome)),
         parte, partes_total,
         op_itens:toledo_op_itens(item:toledo_itens_pedido(id, cor, isolante_espessura_mm, pintura_face, pintura_cor, com_filme, area_m2, unidade, quantidade_un,
           produto:toledo_produtos(nome, tipo, regras_destaque),
           medidas:toledo_medidas(quantidade)))`,
      )
      .in('status', ['PENDENTE', 'EM_PRODUCAO', 'FINALIZADO']),
    db()
      .from('toledo_maquinas')
      .select('id, nome, tipos_produto, status_operacional, status_motivo')
      .eq('ativo', true)
      .order('nome'),
    // Frota para a programação do PCP (mapa mental 5.4: "qual caminhão vai carregar").
    db().from('toledo_veiculos').select('id, identificacao, placa').eq('ativo', true).order('identificacao'),
    // 🔴 OS PEDIDOS QUE O FINANCEIRO LIBEROU E A FÁBRICA NÃO RECEBEU.
    // O Kanban lê ordens de produção — pedido sem OP é invisível por
    // construção. Em 13/08 o 10043 foi liberado e ninguém viu (ver
    // `pedidosSemProducao`).
    db()
      .from('toledo_pedidos')
      .select('id, numero, liberado_em, producao_gerada_em, sem_producao, cliente:toledo_clientes(nome)')
      .not('liberado_em', 'is', null)
      .limit(500),
  ])
  if (rOps.error) throw new Error(`Erro ao carregar ordens de produção: ${rOps.error.message}`)
  if (rMaquinas.error) throw new Error(`Erro ao carregar máquinas: ${rMaquinas.error.message}`)

  const cards = ((rOps.data ?? []) as unknown as OpRow[]).map(paraCard)

  // Quais liberados já têm OP — o cruzamento que expõe o buraco.
  const comOp = new Set(((rOps.data ?? []) as unknown as OpRow[]).map((o) => o.pedido_id))
  const travados = pedidosSemProducao(
    ((rLiberados.data ?? []) as unknown as {
      id: string
      numero: number
      liberado_em: string | null
      producao_gerada_em: string | null
      sem_producao: boolean | null
      cliente: { nome: string } | null
      // Pedido só de parafuso não PRECISA de OP — não é buraco (15/09/2026).
    }[]).map((p) => ({ ...p, temOp: comOp.has(p.id) || p.sem_producao === true })),
  ).map((p) => {
    const row = p as typeof p & { cliente?: { nome: string } | null }
    return { ...p, cliente: row.cliente?.nome ?? '—' }
  })
  const maquinas: MaquinaKanban[] = ((rMaquinas.data ?? []) as unknown as MaquinaRow[]).map((m) => ({
    id: m.id,
    nome: m.nome,
    tipos: m.tipos_produto ?? [],
    statusOperacional: (m.status_operacional ?? 'OPERANDO') as StatusMaquina,
    statusMotivo: m.status_motivo,
  }))

  const veiculos: VeiculoKanban[] = ((rVeiculos.data ?? []) as { id: string; identificacao: string; placa: string | null }[]).map(
    (v) => ({ id: v.id, nome: v.placa ? `${v.identificacao} (${v.placa})` : v.identificacao }),
  )

  // FINALIZADO só aparece no board por 7 dias (spec §3.2); KPIs não têm janela.
  const visiveis = janelaFinalizados(cards, Date.now())
  const kpis = calcularKpis(cards, hoje)
  const filtrados = filtrarCards(visiveis, { q: sp.q, data: sp.data, tipo: sp.tipo })
  const colunas = agruparKanban(filtrados, hoje)

  const semanaDe = addDiasISO(hoje, -6)
  const mesDe = `${hoje.slice(0, 8)}01`
  const anoDe = `${hoje.slice(0, 5)}01-01`

  return (
    <div>
      <PageHeader
        titulo="Produção"
        sub="Kanban do PCP"
        acoes={
          <Link
            href="/painel/pedidos"
            className="inline-block rounded-lg bg-orange-500 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-orange-600"
          >
            + Adicionar Pedido (PDF)
          </Link>
        }
      />

      {/* 🔴 LIBERADO E SEM ORDEM DE PRODUÇÃO.
          O Kanban abaixo lê ordens de produção — pedido sem OP não aparece em
          coluna nenhuma. Em 13/08/2026 o pedido 10043 foi liberado pelo
          financeiro e ficou invisível: o comercial achava que tinha mandado
          produzir, a fábrica não sabia que existia. Quando a corrente arrebenta,
          ela arrebenta aqui, à vista. */}
      {travados.length > 0 && (
        <Card className="mb-6 border-l-4 border-l-red-500 p-4">
          <h2 className="text-sm font-bold uppercase tracking-wide text-red-700">
            {travados.length} pedido(s) liberado(s) sem ordem de produção
          </h2>
          <p className="mt-1 text-sm text-gray-600">
            O financeiro liberou e a ordem não nasceu — normalmente porque o produto está sem receita cadastrada.
            Estes pedidos <b>não aparecem no Kanban abaixo</b> e ninguém está produzindo.
          </p>
          <ul className="mt-3 space-y-1.5">
            {travados.map((p) => (
              <li key={p.id} className="flex flex-wrap items-baseline gap-2 text-sm">
                <Link href={`/painel/pedidos/${p.id}`} className="font-semibold text-red-700 hover:underline">
                  Nº {p.numero}
                </Link>
                <span className="text-gray-600">{p.cliente}</span>
                <span className="text-xs text-gray-400">liberado {fmtData(p.liberado_em, true)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* KPIs — cruzam colunas; não mudam com filtro (spec §8.1) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <Kpi titulo="Pendentes" valor={String(kpis.pendentes.n)} sub={`${fmtNum(kpis.pendentes.m2)} m²`} />
        <Kpi titulo="Em produção" valor={String(kpis.emProducao.n)} sub={`${fmtNum(kpis.emProducao.m2)} m²`} v="azul" />
        <Kpi titulo="Atrasados" valor={String(kpis.atrasados.n)} sub={`${fmtNum(kpis.atrasados.m2)} m²`} v="vermelho" />
        <Kpi titulo="Para hoje" valor={String(kpis.paraHoje.n)} sub={`${fmtNum(kpis.paraHoje.m2)} m²`} v="amarelo" />
      </div>

      {/* Filtros por querystring (spec §8.2) */}
      <Card className="p-4 mb-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <form method="get" action="/painel/pcp" className="flex flex-wrap items-end gap-2">
            <Input
              name="q"
              defaultValue={sp.q ?? ''}
              placeholder="Buscar nº pedido ou cliente"
              className="w-56"
            />
            <Input type="date" name="data" defaultValue={sp.data ?? ''} className="w-40" />
            <Select name="tipo" defaultValue={sp.tipo ?? ''} className="w-44">
              <option value="">Todos os tipos</option>
              {TIPOS_FILTRO.map((t) => (
                <option key={t.valor} value={t.valor}>
                  {t.rotulo}
                </option>
              ))}
            </Select>
            <Btn variante="secundario">Filtrar</Btn>
            <Link
              href="/painel/pcp"
              className="inline-block rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
            >
              Limpar
            </Link>
          </form>
          <div className="flex items-center gap-2">
            <span
              title="Fase 3 — módulo Logística"
              className="inline-block cursor-not-allowed rounded-lg bg-purple-600/50 px-3.5 py-2 text-sm font-semibold text-white"
            >
              Entregas
            </span>
            <Link
              href="/painel/relatorios"
              className="inline-block rounded-lg bg-green-600 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-green-700"
            >
              Dashboard KPI
            </Link>
          </div>
        </div>
      </Card>

      <BoardKanban colunas={colunas} maquinas={maquinas} veiculos={veiculos} podeGerenciar={podeGerenciar} />

      {/* Rodapé "Relatórios de Produção" (paridade print 029b; F1 = link p/ Dashboard KPI) */}
      <Card className="p-4 mt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold uppercase tracking-wide text-gray-500 mr-2">
              Relatórios de Produção
            </span>
            {(
              [
                ['Dia', hoje],
                ['Semana', semanaDe],
                ['Mês', mesDe],
                ['Ano', anoDe],
              ] as const
            ).map(([rotulo, de]) => (
              <Link
                key={rotulo}
                href={`/painel/relatorios?de=${de}&ate=${hoje}`}
                className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
              >
                {rotulo}
              </Link>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <span
              title="Exportação na spec do Dashboard KPI (IDEIAS_FUTURAS)"
              className="inline-block cursor-not-allowed rounded-lg bg-green-600/50 px-3 py-1.5 text-sm font-semibold text-white"
            >
              Exportar Excel
            </span>
            <span
              title="Exportação na spec do Dashboard KPI (IDEIAS_FUTURAS)"
              className="inline-block cursor-not-allowed rounded-lg bg-red-600/50 px-3 py-1.5 text-sm font-semibold text-white"
            >
              Exportar PDF
            </span>
          </div>
        </div>
      </Card>
    </div>
  )
}
