// Agenda "Para hoje" do CRM (PLANO 2.1 — o follow-up mínimo). Server Component:
// busca as TAREFAS em aberto dos negócios no escopo, agrupa em ATRASADAS / HOJE /
// PRÓXIMAS (7 dias) com statusTarefa(hojeSP()) e entrega ao operador de vendas.
// Vendedora vê só a própria carteira (escopoVendedor); gestão vê todas e filtra
// por ?vendedor=. A conclusão de cada item vai pela server action alternarTarefa.

import Link from 'next/link'
import { db } from '@/lib/data'
import { Badge, Btn, Card, Kpi, PageHeader, Select, Vazio, cls } from '@/components/ui'
import { escopoVendedor, guardCRM, podeGerirFunil } from '@/app/painel/crm/shared'
import { nomeNegocio, rotuloEtapa, statusTarefa, textoDiasParado, dataCurta } from '@/domain/crm'
import { diffDias, hojeSP } from '@/domain/kanban'
import { normalizarData } from '@/domain/entrega'
import { AcoesTarefa } from '@/app/painel/crm/tarefas/botao-concluir'

// ── Linha do PostgREST (join no negócio + cliente + vendedora) ───────────────

interface TarefaRow {
  id: string
  negocio_id: string
  texto: string | null
  data_tarefa: string | null
  concluida: boolean
  ts: string
  negocio: {
    id: string
    contato_nome: string | null
    vendedor_id: string | null
    etapa: string
    cliente: { nome: string | null } | null
    vendedor: { nome: string | null } | null
  } | null
}

/** Janela das "próximas" — padrão 7 dias, ajustável pelo filtro (mapa mental 1.5). */
const JANELA_PADRAO = 7
const JANELAS = [7, 15, 30, 60] as const

// ── Ícones mínimos (inline SVG, sem lib — padrão do board PCP) ───────────────

function Icone({ d, className }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={cls('inline-block h-4 w-4 shrink-0', className)}>
      <path d={d} />
    </svg>
  )
}

const ICONE = {
  alerta: 'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  relogio: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  calendario: 'M8 2v4M16 2v4M3 9h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  pessoa: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  check: 'M20 6 9 17l-5-5',
} as const

// ── Page ─────────────────────────────────────────────────────────────────────

export default async function TarefasPage({
  searchParams,
}: {
  searchParams: Promise<{ vendedor?: string; dias?: string; de?: string; ate?: string }>
}) {
  const { perfil } = await guardCRM()
  const sp = await searchParams
  const gestao = podeGerirFunil(perfil)
  // Vendedora fica presa à própria carteira; gestão escolhe via ?vendedor=.
  const escopo = escopoVendedor(perfil)
  const filtroVendedor = escopo ?? (sp.vendedor?.trim() || null)
  const hoje = hojeSP()

  // FILTRO DE DATA (mapa mental 1.5: "Tarefas → Adicionar filtro de DATA, etc").
  // Kaique, na call: "é legal colocar data também de filtro, pra não ficar muito".
  // `dias` alarga/estreita a janela das próximas; `de`/`ate` recortam um período.
  const diasNum = Number(sp.dias)
  const janela = JANELAS.includes(diasNum as (typeof JANELAS)[number]) ? diasNum : JANELA_PADRAO
  const de = normalizarData(sp.de)
  const ate = normalizarData(sp.ate)

  let query = db()
    .from('toledo_atividades_crm')
    .select(
      `id, negocio_id, texto, data_tarefa, concluida, ts,
       negocio:negocio_id!inner(id, contato_nome, vendedor_id, etapa,
         cliente:cliente_id(nome),
         vendedor:vendedor_id(nome))`,
    )
    .eq('tipo', 'TAREFA')
    .eq('concluida', false)
  if (filtroVendedor) query = query.eq('negocio.vendedor_id', filtroVendedor)
  if (de) query = query.gte('data_tarefa', de)
  if (ate) query = query.lte('data_tarefa', ate)

  const { data, error } = await query.order('data_tarefa', { ascending: true })
  if (error) throw new Error(`Erro ao carregar tarefas: ${error.message}`)

  const tarefas = (data ?? []) as unknown as TarefaRow[]

  const atrasadas: TarefaRow[] = []
  const deHoje: TarefaRow[] = []
  const proximas: TarefaRow[] = []
  for (const t of tarefas) {
    const s = statusTarefa(t.data_tarefa, hoje)
    if (s === 'ATRASADA') atrasadas.push(t)
    else if (s === 'HOJE') deHoje.push(t)
    else if (s === 'FUTURA' && diffDias(hoje, t.data_tarefa!.slice(0, 10)) <= janela) proximas.push(t)
  }

  // Vendedoras para o filtro da gestão (vendedora não vê o seletor).
  let vendedoras: { user_id: string; nome: string }[] = []
  if (gestao) {
    const { data: vs } = await db()
      .from('toledo_profiles')
      .select('user_id, nome')
      .eq('papel', 'vendedor')
      .order('nome')
    vendedoras = (vs ?? []) as { user_id: string; nome: string }[]
  }

  // O que a vendedora tem PARA FAZER agora — as agendadas à frente não contam,
  // porque a lista delas não aparece mais nesta tela.
  const paraFazer = atrasadas.length + deHoje.length
  const proximaData = proximas
    .map((t) => t.data_tarefa!.slice(0, 10))
    .sort()[0] ?? null

  return (
    <div>
      <PageHeader
        titulo="Agenda de tarefas"
        sub="Seu follow-up do dia: ligações, retornos e visitas combinadas"
        acoes={
          <Link
            href="/painel/crm"
            className="inline-block rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
          >
            Ver funil
          </Link>
        }
      />

      {/* KPIs — a fila do dia num relance */}
      <div className="mb-6 grid grid-cols-3 gap-4">
        <Kpi titulo="Atrasadas" valor={String(atrasadas.length)} sub="passaram do prazo" v="vermelho" />
        <Kpi titulo="Para hoje" valor={String(deHoje.length)} sub="vencem hoje" v="amarelo" />
        {/* Só o NÚMERO das agendadas à frente — a lista delas sai de propósito
            (ver o bloco das seções, abaixo). */}
        <Kpi titulo="Agendadas" valor={String(proximas.length)} sub={`próximos ${janela} dias`} v="azul" />
      </div>

      {/* Filtros: DATA para todos; vendedora só para a gestão. */}
      <Card className="mb-6 p-4">
        <form method="get" action="/painel/crm/tarefas" className="flex flex-wrap items-end gap-2">
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-500">Janela</span>
            <Select name="dias" defaultValue={String(janela)} className="w-40">
              {JANELAS.map((d) => (
                <option key={d} value={d}>
                  Próximos {d} dias
                </option>
              ))}
            </Select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-500">De</span>
            <input
              type="date"
              name="de"
              defaultValue={de ?? ''}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-verde focus:outline-none focus:ring-1 focus:ring-verde"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-500">Até</span>
            <input
              type="date"
              name="ate"
              defaultValue={ate ?? ''}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-verde focus:outline-none focus:ring-1 focus:ring-verde"
            />
          </label>
          {gestao && (
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-500">Vendedora</span>
              <Select name="vendedor" defaultValue={sp.vendedor ?? ''} className="w-56">
                <option value="">Todas as vendedoras</option>
                {vendedoras.map((v) => (
                  <option key={v.user_id} value={v.user_id}>
                    {v.nome}
                  </option>
                ))}
              </Select>
            </label>
          )}
          <Btn variante="secundario">Filtrar</Btn>
          {(sp.vendedor || sp.dias || sp.de || sp.ate) && (
            <Link
              href="/painel/crm/tarefas"
              className="inline-block rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
            >
              Limpar
            </Link>
          )}
        </form>
      </Card>

      {paraFazer === 0 ? (
        <Card className="p-4">
          {/* "Tudo em dia" conta só o que é PARA HOJE. Antes contava também as
              agendadas à frente: com a lista delas fora da tela, a vendedora sem
              nada a fazer via dois blocos vazios em vez desta mensagem.
              E dizer QUANDO é a próxima responde a pergunta seguinte sem
              devolver a lista. */}
          <Vazio
            msg={
              proximas.length === 0
                ? 'Nenhuma tarefa em aberto por aqui. Tudo em dia! 👏'
                : `Nada para hoje. Tudo em dia! 👏 A próxima é ${dataCurta(proximaData)}.`
            }
          />
        </Card>
      ) : (
        <div className="space-y-6">
          <Secao
            titulo="Atrasadas"
            icone={ICONE.alerta}
            cor="vermelho"
            tarefas={atrasadas}
            hoje={hoje}
            gestao={gestao}
            vazio="Nenhuma tarefa atrasada."
          />
          <Secao
            titulo="Para hoje"
            icone={ICONE.relogio}
            cor="amarelo"
            tarefas={deHoje}
            hoje={hoje}
            gestao={gestao}
            vazio="Nada marcado para hoje."
          />
          {/* 🔴 NÃO EXISTE LISTA DE "PRÓXIMAS". Rodrigo, 13/08/2026: "só aparece
              a PRÓXIMA tarefa".

              Cada negócio tem UMA tarefa aberta por vez (cadência por
              realização, migration 055): concluiu, nasce a seguinte. Listar as
              dos próximos dias devolveria à tela justamente a pilha que a régua
              veio acabar — e a vendedora que abre a agenda para saber o que
              fazer AGORA passaria a rolar por trabalho que ainda não é dela
              hoje.

              O número continua no KPI acima: saber que existem N agendadas é
              informação; listar as N é a fila de volta. */}
        </div>
      )}
    </div>
  )
}

// ── Seção (Atrasadas / Hoje / Próximas) ──────────────────────────────────────

const CABECALHO: Record<'vermelho' | 'amarelo' | 'azul', string> = {
  vermelho: 'text-red-700',
  amarelo: 'text-amber-600',
  azul: 'text-blue-700',
}

function Secao({
  titulo,
  icone,
  cor,
  tarefas,
  hoje,
  gestao,
  vazio,
}: {
  titulo: string
  icone: string
  cor: 'vermelho' | 'amarelo' | 'azul'
  tarefas: TarefaRow[]
  hoje: string
  gestao: boolean
  vazio: string
}) {
  return (
    <section>
      <div className="mb-2 flex items-center gap-2">
        <span className={cls('flex items-center gap-1.5 text-sm font-bold uppercase tracking-wide', CABECALHO[cor])}>
          <Icone d={icone} />
          {titulo}
        </span>
        <Badge v={cor}>{tarefas.length}</Badge>
      </div>
      {tarefas.length === 0 ? (
        <Card className="p-4">
          <p className="text-sm text-gray-400">{vazio}</p>
        </Card>
      ) : (
        <Card className="divide-y divide-gray-100">
          {tarefas.map((t) => (
            <LinhaTarefa key={t.id} tarefa={t} cor={cor} hoje={hoje} gestao={gestao} />
          ))}
        </Card>
      )}
    </section>
  )
}

// ── Linha de tarefa ──────────────────────────────────────────────────────────

const ACENTO: Record<'vermelho' | 'amarelo' | 'azul', string> = {
  vermelho: 'border-l-red-500',
  amarelo: 'border-l-amber-400',
  azul: 'border-l-blue-400',
}

function LinhaTarefa({
  tarefa,
  cor,
  hoje,
  gestao,
}: {
  tarefa: TarefaRow
  cor: 'vermelho' | 'amarelo' | 'azul'
  hoje: string
  gestao: boolean
}) {
  const neg = tarefa.negocio
  const nome = nomeNegocio({ cliente: neg?.cliente?.nome ?? null, contatoNome: neg?.contato_nome ?? null })
  const d = tarefa.data_tarefa ? tarefa.data_tarefa.slice(0, 10) : null

  // Rótulo da data conforme a seção.
  let quando = d ? dataCurta(d) : 'sem data'
  if (cor === 'vermelho' && d) {
    quando = `venceu ${textoDiasParado(diffDias(d, hoje))}` // "há N dias"
  } else if (cor === 'amarelo') {
    quando = 'hoje'
  }

  return (
    <div className={cls('flex items-start justify-between gap-4 border-l-4 p-4', ACENTO[cor])}>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-grafite">{tarefa.texto || 'Tarefa sem descrição'}</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
          <Link
            href={`/painel/crm/${tarefa.negocio_id}`}
            className="inline-flex items-center gap-1.5 font-semibold text-verde-escuro hover:underline"
          >
            <Icone d={ICONE.pessoa} className="h-3.5 w-3.5 text-verde" />
            <span className="truncate">{nome}</span>
          </Link>
          {neg?.etapa && <Badge v="cinza">{rotuloEtapa(neg.etapa)}</Badge>}
          <span className="inline-flex items-center gap-1.5">
            <Icone d={ICONE.calendario} className="h-3.5 w-3.5" />
            {quando}
          </span>
          {gestao && neg?.vendedor?.nome && (
            <span className="inline-flex items-center gap-1.5">
              <Icone d={ICONE.check} className="h-3.5 w-3.5 text-gray-400" />
              {neg.vendedor.nome}
            </span>
          )}
        </div>
      </div>
      <AcoesTarefa atividadeId={tarefa.id} dataTarefa={tarefa.data_tarefa} />
    </div>
  )
}
