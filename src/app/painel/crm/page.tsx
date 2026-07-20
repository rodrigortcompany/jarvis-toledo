// CRM Comercial (Fase 2, PLANO Parte 2) — Funil de vendas estilo Pipedrive.
// Server Component: guarda de acesso (guardCRM), busca os negócios no escopo da
// vendedora (escopoVendedor) ou de todas (gestão, com filtros por vendedora e
// funil), agrupa com src/domain/crm.ts (puro, testado) e entrega ao board client.
// KPIs no topo retratam o funil e o resultado do mês. Nada de mutação aqui —
// tudo passa pelas server actions de ./actions.ts (exigirPapel no topo).

import Link from 'next/link'
import { db, fmtNum } from '@/lib/data'
import { Btn, Card, Kpi, PageHeader, Select } from '@/components/ui'
import {
  agruparFunil,
  contarTarefasAbertas,
  nomeNegocio,
  COLUNAS_FUNIL,
  TIPOS_FUNIL,
  type CardNegocio,
  type EtapaFunil,
} from '@/domain/crm'
import { hojeSP } from '@/domain/kanban'
import { guardCRM, escopoVendedor, podeGerirFunil, type VendedoraRow } from './shared'
import { FunilBoard } from './board'

// ── Linhas do PostgREST (embeds por FK) ─────────────────────────────────────

interface NegocioBoardRow {
  id: string
  etapa: string
  contato_nome: string | null
  contato_telefone: string | null
  cidade: string | null
  origem: string | null
  valor_estimado: number | string | null
  atualizado_em: string
  pedido_id: string | null
  cliente: { nome: string; telefones: string[] | null } | null
  vendedor: { nome: string } | null
}

interface TarefaRow {
  data_tarefa: string | null
  concluida: boolean
}

function paraCard(r: NegocioBoardRow): CardNegocio {
  const telCliente = Array.isArray(r.cliente?.telefones) ? r.cliente!.telefones[0] : null
  return {
    id: r.id,
    etapa: r.etapa as EtapaFunil,
    cliente: nomeNegocio({ cliente: r.cliente?.nome ?? null, contatoNome: r.contato_nome }),
    telefone: telCliente ?? r.contato_telefone ?? null,
    cidade: r.cidade,
    vendedor: r.vendedor?.nome ?? null,
    origem: r.origem,
    valorEstimado: r.valor_estimado != null ? Number(r.valor_estimado) : null,
    atualizadoISO: r.atualizado_em,
    temPedido: Boolean(r.pedido_id),
  }
}

const FUNIS_VALIDOS = new Set(TIPOS_FUNIL.map((t) => t.valor))

export default async function CrmPage({
  searchParams,
}: {
  searchParams: Promise<{ vendedor?: string; funil?: string }>
}) {
  const { perfil } = await guardCRM()
  const gestao = podeGerirFunil(perfil)
  const sp = await searchParams
  const hoje = hojeSP()

  // Escopo: vendedora vê só a carteira dela; gestão vê tudo e pode fixar filtro.
  const escopoFixo = escopoVendedor(perfil) // id da vendedora, ou null (gestão)
  const filtroVendedor = escopoFixo ?? (gestao && sp.vendedor ? sp.vendedor : null)
  const filtroFunil = sp.funil && FUNIS_VALIDOS.has(sp.funil as (typeof TIPOS_FUNIL)[number]['valor']) ? sp.funil : null

  // Início do mês no fuso da fábrica (para os KPIs de resultado).
  const mesInicioISO = `${hoje.slice(0, 8)}01T00:00:00-03:00`

  // ── Board (negócios nas colunas ativas do funil) ──
  let qBoard = db()
    .from('toledo_negocios')
    .select(
      `id, etapa, contato_nome, contato_telefone, cidade, origem, valor_estimado, atualizado_em, pedido_id,
       cliente:cliente_id(nome, telefones),
       vendedor:vendedor_id(nome)`,
    )
    .in('etapa', COLUNAS_FUNIL)
    .order('atualizado_em', { ascending: false })
  if (filtroVendedor) qBoard = qBoard.eq('vendedor_id', filtroVendedor)
  if (filtroFunil) qBoard = qBoard.eq('tipo_funil', filtroFunil)

  // ── Resultado do mês (contagens leves) ──
  let qVendidos = db()
    .from('toledo_negocios')
    .select('id', { count: 'exact', head: true })
    .eq('etapa', 'VENDIDO')
    .gte('ganho_em', mesInicioISO)
  let qPerdidos = db()
    .from('toledo_negocios')
    .select('id', { count: 'exact', head: true })
    .eq('etapa', 'PERDIDO')
    .gte('perdido_em', mesInicioISO)
  if (filtroVendedor) {
    qVendidos = qVendidos.eq('vendedor_id', filtroVendedor)
    qPerdidos = qPerdidos.eq('vendedor_id', filtroVendedor)
  }
  if (filtroFunil) {
    qVendidos = qVendidos.eq('tipo_funil', filtroFunil)
    qPerdidos = qPerdidos.eq('tipo_funil', filtroFunil)
  }

  // ── Fila de tarefas do dia (no escopo da vendedora) ──
  let qTarefas = db()
    .from('toledo_atividades_crm')
    .select('data_tarefa, concluida, negocio:negocio_id!inner(vendedor_id)')
    .eq('tipo', 'TAREFA')
    .eq('concluida', false)
  if (filtroVendedor) qTarefas = qTarefas.eq('negocio.vendedor_id', filtroVendedor)

  // ── Vendedoras: SÓ a gestão recebe a lista (filtro + atribuição no quick-add).
  // A vendedora não leva nomes/UUIDs dos colegas no payload do Client Component. ──
  const qVendedoras = gestao
    ? db().from('toledo_profiles').select('user_id, nome, papel, ativo').in('papel', ['vendedor', 'admin']).eq('ativo', true).order('nome')
    : Promise.resolve({ data: [] as VendedoraRow[], error: null })

  // ── Clientes (picker do quick-add "cliente existente"): gestão vê todos; a
  // vendedora só a própria carteira (vendedor_dono_id) — sem expor a base inteira. ──
  let qClientes = db().from('toledo_clientes').select('id, nome').order('nome')
  if (!gestao) qClientes = qClientes.eq('vendedor_dono_id', perfil.user_id)

  const [rBoard, rVendidos, rPerdidos, rTarefas, rVendedoras, rClientes] = await Promise.all([
    qBoard,
    qVendidos,
    qPerdidos,
    qTarefas,
    qVendedoras,
    qClientes,
  ])
  if (rBoard.error) throw new Error(`Erro ao carregar o funil: ${rBoard.error.message}`)

  const cards = ((rBoard.data ?? []) as unknown as NegocioBoardRow[]).map(paraCard)
  const colunas = agruparFunil(cards, hoje)

  const vendedoras: VendedoraRow[] = ((rVendedoras.data ?? []) as unknown as VendedoraRow[]).map((v) => ({
    user_id: v.user_id,
    nome: v.nome,
    papel: v.papel,
    ativo: v.ativo,
  }))
  const clientes = ((rClientes.data ?? []) as unknown as { id: string; nome: string }[]).map((c) => ({
    id: c.id,
    nome: c.nome,
  }))

  // KPIs — ativos = tudo que está no board menos os já vendidos.
  const ativos = cards.filter((c) => c.etapa !== 'VENDIDO')
  const leadsAbertos = ativos.length
  const valorFunil = ativos.reduce((s, c) => s + (c.valorEstimado ?? 0), 0)
  const vendidosMes = rVendidos.count ?? 0
  const perdidosMes = rPerdidos.count ?? 0

  const fila = contarTarefasAbertas((rTarefas.data ?? []) as unknown as TarefaRow[], hoje)
  const totalTarefas = fila.hoje + fila.atrasadas

  return (
    <div>
      <PageHeader
        titulo="Funil de Vendas"
        sub={gestao ? 'CRM comercial — todas as vendedoras' : 'CRM comercial — minha carteira'}
        acoes={
          <Link
            href="/painel/crm/tarefas"
            className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
          >
            Tarefas do dia
            {fila.hoje > 0 && (
              <span className="inline-flex items-center rounded bg-verde-claro px-1.5 py-0.5 text-[11px] font-bold text-verde-escuro tnum">
                {fila.hoje} hoje
              </span>
            )}
            {fila.atrasadas > 0 && (
              <span className="inline-flex items-center rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-bold text-red-700 tnum">
                {fila.atrasadas} atrasada{fila.atrasadas === 1 ? '' : 's'}
              </span>
            )}
            {totalTarefas === 0 && <span className="text-[11px] font-bold text-gray-400">em dia</span>}
          </Link>
        }
      />

      {/* KPIs do funil (não mudam com a busca; refletem o escopo atual) */}
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi titulo="Leads abertos" valor={String(leadsAbertos)} v="azul" />
        <Kpi titulo="Valor no funil" valor={`R$ ${fmtNum(valorFunil)}`} v="ouro" />
        <Kpi titulo="Vendidos no mês" valor={String(vendidosMes)} v="verde" />
        <Kpi titulo="Perdidos no mês" valor={String(perdidosMes)} v="vermelho" />
      </div>

      {/* Filtros de gestão (por vendedora) + funil (novo x recorrência) */}
      {(gestao || filtroFunil) && (
        <Card className="mb-6 p-4">
          <form method="get" action="/painel/crm" className="flex flex-wrap items-end gap-2">
            {gestao && (
              <label className="block">
                <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-400">Vendedora</span>
                <Select name="vendedor" defaultValue={sp.vendedor ?? ''} className="w-52">
                  <option value="">Todas as vendedoras</option>
                  {vendedoras.map((v) => (
                    <option key={v.user_id} value={v.user_id}>
                      {v.nome}
                    </option>
                  ))}
                </Select>
              </label>
            )}
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-400">Funil</span>
              <Select name="funil" defaultValue={sp.funil ?? ''} className="w-48">
                <option value="">Os dois funis</option>
                {TIPOS_FUNIL.map((t) => (
                  <option key={t.valor} value={t.valor}>
                    {t.rotulo}
                  </option>
                ))}
              </Select>
            </label>
            <Btn variante="secundario">Filtrar</Btn>
            <Link
              href="/painel/crm"
              className="inline-block rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
            >
              Limpar
            </Link>
          </form>
        </Card>
      )}

      <FunilBoard colunas={colunas} vendedoras={vendedoras} clientes={clientes} podeGerir={gestao} />
    </div>
  )
}
