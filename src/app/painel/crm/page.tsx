// CRM Comercial (Fase 2, PLANO Parte 2) — Funil de vendas estilo Pipedrive.
// Server Component: guarda de acesso (guardCRM), busca os negócios no escopo da
// vendedora (escopoVendedor) ou de todas (gestão, com filtros por vendedora e
// funil), agrupa com src/domain/crm.ts (puro, testado) e entrega ao board client.
// KPIs no topo retratam o funil e o resultado do mês. Nada de mutação aqui —
// tudo passa pelas server actions de ./actions.ts (exigirPapel no topo).

import Link from 'next/link'
import { db, fmtNum } from '@/lib/data'
import { Btn, Card, Input, Kpi, PageHeader, Select } from '@/components/ui'
import {
  agruparFunil,
  situacaoLiberacao,
  filtrarPorLiberacao,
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
import { RascunhoLuis } from './rascunho-luis'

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
    liberacao: 'N_A', // preenchido depois, com a liberação do pedido vinculado
  }
}

const FUNIS_VALIDOS = new Set(TIPOS_FUNIL.map((t) => t.valor))

/** Normaliza texto para busca tolerante a acentos/caixa. */
function semAcento(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
}

export default async function CrmPage({
  searchParams,
}: {
  searchParams: Promise<{ vendedor?: string; funil?: string; busca?: string; origem?: string; valorMin?: string; liberacao?: string }>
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
  // telefones vêm junto: a busca casa por nome OU celular (mapa mental 1.1).
  let qClientes = db().from('toledo_clientes').select('id, nome, telefones').order('nome')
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

  // Escopo já travado na query (filtroVendedor) — a busca/origem/valor abaixo só
  // ESTREITA o que já está no escopo; jamais afrouxa (anti-IDOR preservado).
  const cardsEscopo = ((rBoard.data ?? []) as unknown as NegocioBoardRow[]).map(paraCard)

  // Produto no card (destaque pedido pelo Rodrigo): 1 query sobre os negócios do
  // escopo → resumo curto ("Telha Trapézio 40 +1"). Só estreita o já carregado.
  const idsBoard = cardsEscopo.map((c) => c.id)
  if (idsBoard.length > 0) {
    const { data: prods } = await db()
      .from('toledo_negocio_produtos')
      .select('negocio_id, descricao, produto:produto_id(nome)')
      .in('negocio_id', idsBoard)
      .order('created_at')
    const porNegocio = new Map<string, string[]>()
    for (const p of (prods ?? []) as unknown as { negocio_id: string; descricao: string | null; produto: { nome: string } | null }[]) {
      const nome = p.produto?.nome ?? p.descricao
      if (!nome) continue
      const lista = porNegocio.get(p.negocio_id) ?? []
      lista.push(nome)
      porNegocio.set(p.negocio_id, lista)
    }
    for (const c of cardsEscopo) {
      const lista = porNegocio.get(c.id)
      if (lista?.length) c.produtoResumo = lista.length === 1 ? lista[0] : `${lista[0]} +${lista.length - 1}`
    }
  }

  // LIBERAÇÃO FINANCEIRA (mapa mental 1.2): o card VENDIDO fica AMARELO com a tag
  // "Aguardando liberação" até o financeiro confirmar o recebimento, e VERDE depois.
  // Só estreita o escopo já carregado — nenhuma vendedora enxerga pedido alheio.
  const pedidoIdPorNegocio = new Map<string, string>()
  for (const r of (rBoard.data ?? []) as unknown as NegocioBoardRow[]) {
    if (r.pedido_id) pedidoIdPorNegocio.set(r.id, r.pedido_id)
  }
  if (pedidoIdPorNegocio.size > 0) {
    const { data: peds } = await db()
      .from('toledo_pedidos')
      .select('id, numero, liberado_em')
      .in('id', [...pedidoIdPorNegocio.values()])
    const porPedido = new Map(
      ((peds ?? []) as { id: string; numero: number; liberado_em: string | null }[]).map((p) => [p.id, p]),
    )
    for (const c of cardsEscopo) {
      const ped = porPedido.get(pedidoIdPorNegocio.get(c.id) ?? '')
      if (!ped) continue
      c.pedidoNumero = ped.numero
      c.liberacao = situacaoLiberacao({ etapa: c.etapa, temPedido: true, liberadoEm: ped.liberado_em })
    }
  }

  // Opções de origem: distintas dentro do escopo carregado (uma vendedora nunca
  // enxerga origens de carteira alheia — elas nem chegam no payload dela).
  const origensDisponiveis = Array.from(
    new Set(cardsEscopo.map((c) => c.origem).filter((o): o is string => !!o && o.trim() !== '')),
  ).sort((a, b) => a.localeCompare(b, 'pt-BR'))

  // Filtros leves aplicados em memória sobre o escopo (sem tocar nos KPIs, que
  // seguem refletindo o escopo inteiro — vendedor/funil).
  const busca = (sp.busca ?? '').trim()
  const buscaNorm = semAcento(busca)
  const filtroOrigem = sp.origem && origensDisponiveis.includes(sp.origem) ? sp.origem : null
  const valorMinNum = sp.valorMin != null && sp.valorMin.trim() !== '' ? Number(sp.valorMin) : NaN
  const filtroValorMin = Number.isFinite(valorMinNum) && valorMinNum > 0 ? valorMinNum : null

  const cardsFiltrados = cardsEscopo.filter((c) => {
    if (buscaNorm && !semAcento(`${c.cliente} ${c.telefone ?? ''}`).includes(buscaNorm)) return false
    if (filtroOrigem && c.origem !== filtroOrigem) return false
    if (filtroValorMin != null && (c.valorEstimado ?? 0) < filtroValorMin) return false
    return true
  })
  // Filtro da tag de liberação (mapa mental 1.2): "o vendedor quer ver os que
  // estão aguardando liberação pra cobrar o financeiro pra liberar logo".
  const filtroLiberacao = sp.liberacao === 'AGUARDANDO' || sp.liberacao === 'LIBERADO' ? sp.liberacao : null
  const colunas = agruparFunil(filtrarPorLiberacao(cardsFiltrados, filtroLiberacao), hoje)

  const vendedoras: VendedoraRow[] = ((rVendedoras.data ?? []) as unknown as VendedoraRow[]).map((v) => ({
    user_id: v.user_id,
    nome: v.nome,
    papel: v.papel,
    ativo: v.ativo,
  }))
  const clientes = ((rClientes.data ?? []) as unknown as { id: string; nome: string; telefones: string[] | null }[]).map(
    (c) => ({ id: c.id, nome: c.nome, telefones: c.telefones ?? [] }),
  )

  // KPIs — ativos = tudo que está no board menos os já vendidos.
  const ativos = cardsEscopo.filter((c) => c.etapa !== 'VENDIDO')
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
          <>
            <Link
              href="/painel/crm/produtos"
              className="inline-flex items-center rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
            >
              Produtos
            </Link>
            <Link
              href="/painel/crm/tarefas"
              className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
            >
              Tarefas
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
          </>
        }
      />

      {/* KPIs do funil (não mudam com a busca; refletem o escopo atual) */}
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi titulo="Leads abertos" valor={String(leadsAbertos)} v="azul" />
        <Kpi titulo="Valor no funil" valor={`R$ ${fmtNum(valorFunil)}`} v="ouro" />
        <Kpi titulo="Vendidos no mês" valor={String(vendidosMes)} v="verde" />
        <Kpi titulo="Perdidos no mês" valor={String(perdidosMes)} v="vermelho" />
      </div>

      {/* Rascunho vindo do Luís (mapa: a IA preenche, a pessoa confirma) */}
      <RascunhoLuis />

      {/* Busca + filtros. A busca por texto/origem/valor é pra todos; o filtro por
          vendedora só aparece pra gestão (escopoVendedor === null) — a vendedora
          fica travada na própria carteira (anti-IDOR). Tudo via GET (searchParams). */}
      <Card className="mb-6 p-4">
        <form method="get" action="/painel/crm" className="flex flex-wrap items-end gap-2">
          <label className="block grow">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-400">Buscar</span>
            <Input
              name="busca"
              defaultValue={sp.busca ?? ''}
              placeholder="Cliente, contato ou telefone…"
              className="min-w-52"
              autoComplete="off"
            />
          </label>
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
          {origensDisponiveis.length > 0 && (
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-400">Origem</span>
              <Select name="origem" defaultValue={filtroOrigem ?? ''} className="w-44">
                <option value="">Todas as origens</option>
                {origensDisponiveis.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </Select>
            </label>
          )}
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-400">Valor mínimo</span>
            <Input
              name="valorMin"
              type="number"
              min={0}
              step={100}
              inputMode="numeric"
              defaultValue={sp.valorMin ?? ''}
              placeholder="R$ 0"
              className="w-32"
            />
          </label>
          {/* Filtro da tag de liberação (mapa mental 1.2) — o vendedor usa para
              cobrar o financeiro dos que estão travados. */}
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-400">Liberação</span>
            <Select name="liberacao" defaultValue={filtroLiberacao ?? ''} className="w-44">
              <option value="">Todas</option>
              <option value="AGUARDANDO">⏳ Aguardando liberação</option>
              <option value="LIBERADO">✓ Liberado</option>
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

      <FunilBoard colunas={colunas} vendedoras={vendedoras} clientes={clientes} podeGerir={gestao} />
    </div>
  )
}
