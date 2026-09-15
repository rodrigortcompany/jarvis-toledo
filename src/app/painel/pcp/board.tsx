'use client'

// Board do Kanban PCP (Client Component — precisa de seleção, modais e refresh).
// Toda mutação vai pelas server actions de ./actions.ts (exigirPapel no topo).
// Visual: spec-kanban.md §3–§7 e §9 (hex dos prints do TELHAS PRIME).

import { useEffect, useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Badge, Btn, Card, Label, Select, Textarea, Vazio, cls } from '@/components/ui'
import {
  MOTIVOS_CANCELAMENTO,
  STATUS_MAQUINA_LABEL,
  badgeDoCard,
  categoriaDoTipo,
  dataCurta,
  fmtDataHoraSP,
  fmtM2Puro,
  formatarTotalizador,
  m2DoCard,
  maquinaPrecisaAviso,
  maquinasOrdenadas,
  tagsDoItem,
  textoBadgeAtraso,
  type CardOP,
  type Coluna,
  type GrupoAtraso,
  type GrupoData,
  type GrupoTipo,
  type ItemCard,
  type StatusMaquina,
} from '@/domain/kanban'
import type { StatusOP } from '@/domain/status'
import { avaliarPrazo, dataPorExtenso } from '@/domain/entrega'
import { temMaisDeUmaParte, textoParte } from '@/domain/parte-do-pedido'
import { Aviso } from '@/components/aviso'
import {
  alternarPrioridade,
  atribuirMaquina,
  cancelarOP,
  moverEmMassaOP,
  moverStatusOP,
  programarEIniciarProducao,
  type RespostaAcao,
} from '@/app/painel/pcp/actions'

export interface VeiculoKanban {
  id: string
  nome: string
}

export interface MaquinaKanban {
  id: string
  nome: string
  tipos: string[]
  statusOperacional: StatusMaquina
  statusMotivo: string | null
}

interface Props {
  colunas: Coluna[]
  maquinas: MaquinaKanban[]
  veiculos: VeiculoKanban[]
  podeGerenciar: boolean
}

// ── Ícones mínimos (inline SVG, sem lib) ────────────────────────────────────

function Icone({ d, className }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={cls('inline-block h-3.5 w-3.5 shrink-0', className)}>
      <path d={d} />
    </svg>
  )
}

const ICONE = {
  cifrao: 'M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6',
  calendario: 'M8 2v4M16 2v4M3 9h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  pessoa: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  relogio: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  alerta: 'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  chama: 'M12 22c4.4 0 7-2.8 7-6.5 0-3-2-5-3.5-6.5C14 7.5 13 5.5 13 2c-3 2-5 5-5 8-1-.8-1.8-2-2-3.5C4.6 8.5 4 10.7 4 13c0 5 3.6 9 8 9z',
  caixa: 'M21 8v8a2 2 0 0 1-1 1.7l-7 4a2 2 0 0 1-2 0l-7-4A2 2 0 0 1 3 16V8a2 2 0 0 1 1-1.7l7-4a2 2 0 0 1 2 0l7 4A2 2 0 0 1 21 8zM3.3 7 12 12l8.7-5M12 22V12',
  regua: 'M3 15 15 3l6 6L9 21l-6-6zM8 12l1.5 1.5M11 9l1.5 1.5M14 6l1.5 1.5',
  espessura: 'M3 6h18M3 12h18M3 18h18',
  play: 'M6 4l14 8-14 8V4z',
  pausa: 'M8 5v14M16 5v14',
  check: 'M20 6 9 17l-5-5',
  fechar: 'M18 6 6 18M6 6l12 12',
} as const

// ── Board ───────────────────────────────────────────────────────────────────

export function BoardKanban({ colunas, maquinas, veiculos, podeGerenciar }: Props) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [msg, setMsg] = useState<RespostaAcao | null>(null)
  const [selecao, setSelecao] = useState<ReadonlySet<string>>(new Set())
  const [cancelando, setCancelando] = useState<CardOP | null>(null)
  const [overrideMaquina, setOverrideMaquina] = useState<{ card: CardOP; maquina: MaquinaKanban } | null>(null)
  // Programação obrigatória antes de produzir (mapa mental 5.4).
  const [programando, setProgramando] = useState<CardOP | null>(null)

  const todosCards = useMemo(() => {
    const mapa = new Map<string, CardOP>()
    for (const col of colunas) {
      for (const g of col.atrasados) for (const c of g.cards) mapa.set(c.id, c)
      for (const g of col.datas) for (const t of g.tipos) for (const c of t.cards) mapa.set(c.id, c)
    }
    return mapa
  }, [colunas])

  // Refresh automático 30 s (Fase 1 — SEM SSE); pausa com modal/seleção/ação em voo.
  const pausado = pendente || cancelando !== null || overrideMaquina !== null || programando !== null || selecao.size > 0
  useEffect(() => {
    if (pausado) return
    const t = setInterval(() => {
      if (!document.hidden) router.refresh()
    }, 30_000)
    return () => clearInterval(t)
  }, [pausado, router])

  function rodar(fn: () => Promise<RespostaAcao>) {
    iniciar(async () => {
      const r = await fn()
      setMsg(r)
    })
  }

  /**
   * Mover card. Ir para EM_PRODUCAO exige programação (data prevista + caminhão,
   * ou retirada pelo cliente) — mapa mental 5.4. Se faltar, abre o modal em vez
   * de mandar uma chamada que o servidor recusaria.
   */
  function moverCard(id: string, para: StatusOP) {
    if (para === 'EM_PRODUCAO') {
      const card = todosCards.get(id)
      const programado = card?.dataPrevistaPcp && (card.veiculoPrevistoId || card.retiradaCliente)
      if (card && !programado) {
        setProgramando(card)
        return
      }
    }
    rodar(() => moverStatusOP(id, para))
  }

  function alternarSelecao(id: string) {
    setSelecao((s) => {
      const nova = new Set(s)
      if (nova.has(id)) nova.delete(id)
      else nova.add(id)
      return nova
    })
  }

  function selecionarGrupo(cards: CardOP[]) {
    setSelecao((s) => {
      const nova = new Set(s)
      const todosJa = cards.every((c) => nova.has(c.id))
      for (const c of cards) {
        if (todosJa) nova.delete(c.id)
        else nova.add(c.id)
      }
      return nova
    })
  }

  function moverMassa(para: StatusOP) {
    const ids = [...selecao]
    rodar(async () => {
      const r = await moverEmMassaOP(ids, para)
      if (r.ok) setSelecao(new Set())
      return r
    })
  }

  function escolherMaquina(card: CardOP, maquinaId: string) {
    const maquina = maquinas.find((m) => m.id === maquinaId)
    if (maquina && maquinaPrecisaAviso(maquina.statusOperacional)) {
      setOverrideMaquina({ card, maquina }) // ADENDO A1: alerta, não bloqueio absoluto
      return
    }
    rodar(() => atribuirMaquina(card.id, maquinaId))
  }

  const m2Selecionados = [...selecao].reduce((acc, id) => {
    const c = todosCards.get(id)
    return acc + (c ? m2DoCard(c) : 0)
  }, 0)

  return (
    <div>
      {/* Pop-up flutuante: a faixa empurrava as colunas do board pra baixo. */}
      <Aviso msg={msg ? { ok: msg.ok, texto: msg.msg } : null} aoFechar={() => setMsg(null)} />

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
        {colunas.map((col) => (
          <ColunaBoard
            key={col.status}
            coluna={col}
            maquinas={maquinas}
            podeGerenciar={podeGerenciar}
            pendente={pendente}
            selecao={selecao}
            onSelecionar={alternarSelecao}
            onSelecionarGrupo={selecionarGrupo}
            onMover={moverCard}
            onPrioridade={(id) => rodar(() => alternarPrioridade(id))}
            onCancelar={setCancelando}
            onMaquina={escolherMaquina}
          />
        ))}
      </div>

      {/* Barra de ação em massa (spec §7.2) */}
      {selecao.size > 0 && (
        <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 flex-wrap items-center gap-3 rounded-xl bg-slate-900 px-4 py-3 text-sm text-white shadow-2xl">
          <span className="font-semibold whitespace-nowrap">
            {selecao.size} {selecao.size === 1 ? 'pedido' : 'pedidos'} · {fmtM2Puro(m2Selecionados)} m² selecionados
          </span>
          <button
            type="button"
            disabled={pendente}
            onClick={() => moverMassa('EM_PRODUCAO')}
            className="rounded-lg bg-blue-500 px-3 py-1.5 font-semibold transition hover:bg-blue-600 disabled:opacity-50"
          >
            Produção
          </button>
          <button
            type="button"
            disabled={pendente}
            onClick={() => moverMassa('FINALIZADO')}
            className="rounded-lg bg-green-500 px-3 py-1.5 font-semibold transition hover:bg-green-600 disabled:opacity-50"
          >
            Finalizado
          </button>
          <button
            type="button"
            onClick={() => setSelecao(new Set())}
            className="rounded-lg border border-slate-600 px-3 py-1.5 font-semibold text-slate-300 transition hover:bg-slate-800"
          >
            Limpar
          </button>
        </div>
      )}

      {cancelando && (
        <ModalCancelar
          card={cancelando}
          pendente={pendente}
          onFechar={() => setCancelando(null)}
          onConfirmar={(motivo, detalhe) => {
            const id = cancelando.id
            setCancelando(null)
            rodar(() => cancelarOP(id, motivo, detalhe))
          }}
        />
      )}

      {programando && (
        <ModalProgramacao
          card={programando}
          veiculos={veiculos}
          pendente={pendente}
          onFechar={() => setProgramando(null)}
          onConfirmar={(dados) => {
            const pedidoId = programando.pedidoId
            setProgramando(null)
            rodar(() => programarEIniciarProducao({ pedidoId, ...dados }))
          }}
        />
      )}

      {overrideMaquina && (
        <ModalOverrideMaquina
          card={overrideMaquina.card}
          maquina={overrideMaquina.maquina}
          pendente={pendente}
          onFechar={() => setOverrideMaquina(null)}
          onConfirmar={(motivo) => {
            const { card, maquina } = overrideMaquina
            setOverrideMaquina(null)
            rodar(() => atribuirMaquina(card.id, maquina.id, motivo))
          }}
        />
      )}
    </div>
  )
}

// ── Coluna ──────────────────────────────────────────────────────────────────

interface AcoesCard {
  maquinas: MaquinaKanban[]
  podeGerenciar: boolean
  pendente: boolean
  selecao: ReadonlySet<string>
  onSelecionar: (id: string) => void
  onMover: (id: string, para: StatusOP) => void
  onPrioridade: (id: string) => void
  onCancelar: (card: CardOP) => void
  onMaquina: (card: CardOP, maquinaId: string) => void
}

function ColunaBoard({
  coluna,
  onSelecionarGrupo,
  ...acoes
}: AcoesCard & { coluna: Coluna; onSelecionarGrupo: (cards: CardOP[]) => void }) {
  return (
    <div className="min-w-0">
      <div className="mb-3 flex items-center justify-between rounded-xl bg-slate-800 px-4 py-2.5 text-white">
        <span className="text-sm font-bold uppercase tracking-wide">{coluna.titulo}</span>
        <span className="rounded-md bg-slate-600 px-2 py-0.5 text-xs font-bold">{coluna.nCards}</span>
      </div>

      {coluna.nCards === 0 ? (
        <Card>
          <Vazio msg="Nenhum pedido nesta etapa" />
        </Card>
      ) : (
        <div className="space-y-3">
          {coluna.atrasados.map((g) => (
            <GrupoAtrasoBoard key={g.categoria} grupo={g} onSelecionarGrupo={onSelecionarGrupo} {...acoes} />
          ))}
          {coluna.datas.map((g) => (
            <GrupoDataBoard key={g.data ?? 'sem-data'} grupo={g} onSelecionarGrupo={onSelecionarGrupo} {...acoes} />
          ))}
        </div>
      )}
    </div>
  )
}

function GrupoAtrasoBoard({
  grupo,
  onSelecionarGrupo,
  ...acoes
}: AcoesCard & { grupo: GrupoAtraso; onSelecionarGrupo: (cards: CardOP[]) => void }) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2 rounded-lg bg-slate-600 px-3 py-2 text-white">
        <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide">
          <Icone d={ICONE.alerta} className="text-violet-300" />
          {grupo.categoria}
        </span>
        <span className="flex items-center gap-2">
          <span className="rounded-md bg-slate-500 px-2 py-0.5 text-[11px] font-bold whitespace-nowrap">
            {formatarTotalizador(grupo.totais)}
          </span>
          <BotaoSelecionarGrupo onClick={() => onSelecionarGrupo(grupo.cards)} />
        </span>
      </div>
      <div className="space-y-2">
        {grupo.cards.map((c) => (
          <CardBoard key={c.id} card={c} {...acoes} />
        ))}
      </div>
    </div>
  )
}

function GrupoDataBoard({
  grupo,
  onSelecionarGrupo,
  ...acoes
}: AcoesCard & { grupo: GrupoData; onSelecionarGrupo: (cards: CardOP[]) => void }) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2 rounded-lg bg-slate-700 px-3 py-2 text-white">
        <span className="flex items-center gap-1.5 text-sm font-bold">
          <Icone d={ICONE.calendario} />
          {grupo.data ? dataCurta(grupo.data) : 'SEM DATA'}
        </span>
        <span className="rounded-md bg-slate-500 px-2 py-0.5 text-[11px] font-bold whitespace-nowrap">
          {fmtM2Puro(grupo.m2)} m²
        </span>
      </div>
      <div className="space-y-2">
        {grupo.tipos.map((t) => (
          <GrupoTipoBoard key={t.nome} grupo={t} onSelecionarGrupo={onSelecionarGrupo} {...acoes} />
        ))}
      </div>
    </div>
  )
}

function GrupoTipoBoard({
  grupo,
  onSelecionarGrupo,
  ...acoes
}: AcoesCard & { grupo: GrupoTipo; onSelecionarGrupo: (cards: CardOP[]) => void }) {
  return (
    <div>
      <div
        className="mb-1.5 flex items-center justify-between gap-2 rounded-md border-l-4 bg-slate-100 px-2.5 py-1.5"
        style={{ borderLeftColor: grupo.cor }}
      >
        <span className="min-w-0 truncate text-[11px] font-bold uppercase tracking-wide text-slate-900">{grupo.nome}</span>
        <span className="flex shrink-0 items-center gap-2">
          <span className="text-[11px] font-bold text-slate-500 whitespace-nowrap">{formatarTotalizador(grupo.totais)}</span>
          <BotaoSelecionarGrupo onClick={() => onSelecionarGrupo(grupo.cards)} escuro />
        </span>
      </div>
      <div className="space-y-2">
        {grupo.cards.map((c) => (
          <CardBoard key={c.id} card={c} {...acoes} />
        ))}
      </div>
    </div>
  )
}

function BotaoSelecionarGrupo({ onClick, escuro }: { onClick: () => void; escuro?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title="Selecionar/desmarcar todos os pedidos do grupo (ação em massa)"
      className={cls(
        'rounded px-1.5 py-0.5 text-[10px] font-bold uppercase transition',
        escuro ? 'text-slate-500 hover:bg-slate-200' : 'text-slate-300 hover:bg-slate-500',
      )}
    >
      Selecionar
    </button>
  )
}

// ── Card ────────────────────────────────────────────────────────────────────

function CardBoard({ card, maquinas, podeGerenciar, pendente, selecao, onSelecionar, onMover, onPrioridade, onCancelar, onMaquina }: AcoesCard & { card: CardOP }) {
  // O agrupamento (atrasados no topo) já veio classificado do server; aqui o
  // badge é recalculado só para exibição — mesma função pura, mesmo fuso SP.
  const badge = badgeDoCard(card.previsao, card.status, hojeLocalSP())
  const ehHoje = badge === 'HOJE'
  const atrasado = badge !== null && badge !== 'HOJE'
  const categoria = categoriaDoTipo(card.itens[0]?.produtoTipo ?? 'OUTRO')
  const tiposDoCard = [...new Set(card.itens.map((i) => i.produtoTipo))]
  const maquinaAtual = card.maquinaId ? maquinas.find((m) => m.id === card.maquinaId) : undefined
  const selecionado = selecao.has(card.id)

  return (
    <div
      className={cls(
        'rounded-lg border bg-white p-3 shadow-sm transition',
        ehHoje && 'border-l-4 border-l-amber-500 bg-yellow-50',
        atrasado && 'border-red-300 ring-1 ring-red-200',
        !ehHoje && !atrasado && 'border-slate-200',
        card.prioridade && !ehHoje && 'border-l-4 border-l-orange-500',
        selecionado && 'ring-2 ring-blue-400',
      )}
    >
      {/* Título + pills + badge */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <input
            type="checkbox"
            checked={selecionado}
            onChange={() => onSelecionar(card.id)}
            className="h-3.5 w-3.5 accent-blue-600"
            aria-label={`Selecionar pedido ${card.numero}`}
          />
          <Link
            href={`/pdf-producao/${card.pedidoId}?from=pcp`}
            target="_blank"
            title="Abrir a folha de produção (impresso, sem valores)"
            className="text-sm font-bold text-slate-800 whitespace-nowrap hover:text-verde-escuro hover:underline"
          >
            Pedido {card.numero}
          </Link>
          {/* 🔴 VERMELHO, E ELE OBEDECE À REGRA DA CASA.
              O DESIGN.md reserva o vermelho para PERIGO e ERRO — nunca para
              enfeite. Aqui é perigo de verdade: pedido partido carregado pela
              metade vira entrega incompleta, segunda viagem por conta da fábrica
              e cliente sem telha na obra. Não é "atenção", é risco com custo.
              Pedido de parte única não mostra nada, então o vermelho continua
              raro — é o que mantém a força dele (Rodrigo, 19/08/2026: "deixa
              vermelhinho mostrando que tem mais pedidos").
              "1 de 2" e não "10076/1": a barra dizia QUAL lote é e escondia
              QUANTOS existem, e é o total que faz a pessoa continuar procurando. */}
          {temMaisDeUmaParte({ numeroPedido: card.numero, parte: card.parte, partesTotal: card.partesTotal }) && (
            <Badge v="vermelho" className="whitespace-nowrap ring-1 ring-inset ring-red-300">
              {textoParte({ numeroPedido: card.numero, parte: card.parte, partesTotal: card.partesTotal })}
            </Badge>
          )}
          <Badge v="cinza">{categoria}</Badge>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
          {card.prioridade && (
            <span className="inline-flex items-center gap-1 rounded bg-orange-500 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
              <Icone d={ICONE.chama} className="h-3 w-3" />
              Prioridade
            </span>
          )}
          {ehHoje && (
            <span className="inline-flex items-center gap-1 rounded bg-yellow-300 px-1.5 py-0.5 text-[10px] font-bold uppercase text-yellow-900">
              <Icone d={ICONE.relogio} className="h-3 w-3" />
              Hoje
            </span>
          )}
          {atrasado && typeof badge === 'object' && badge !== null && (
            <span className="inline-flex items-center gap-1 rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
              <Icone d={ICONE.alerta} className="h-3 w-3" />
              {textoBadgeAtraso(badge.diasAtras)}
            </span>
          )}
        </div>
      </div>

      {/* Cliente */}
      <p className="mt-1.5 flex items-center gap-1.5 text-sm text-gray-600">
        <Icone d={ICONE.pessoa} className="text-purple-500" />
        <span className="truncate">{card.cliente}</span>
      </p>

      {/* Itens: barra do produto + tags + métricas */}
      <div className="mt-2 space-y-2">
        {card.itens.map((item, i) => (
          <ItemBoard key={i} item={item} />
        ))}
      </div>

      {/* ENTREGA PROGRAMADA (mapa mental 5.3/5.4): a data real e o caminhão que a
          Celeste definiu. Quem lê o card sabe quando sai e em que veículo. */}
      {(card.dataPrevistaPcp || card.dataMaximaEntrega) && (
        <div className="mt-2 rounded-md bg-slate-50 px-2 py-1.5">
          {card.dataPrevistaPcp ? (
            <p className="text-[11px] font-bold text-slate-700">
              🚚 Entrega {dataPorExtenso(card.dataPrevistaPcp)}
              {card.retiradaCliente ? (
                <span className="ml-1 font-semibold text-slate-500">· retirada pelo cliente</span>
              ) : (
                card.veiculoPrevistoNome && <span className="ml-1 font-semibold text-slate-500">· {card.veiculoPrevistoNome}</span>
              )}
            </p>
          ) : (
            <p className="text-[11px] font-semibold text-amber-700">🚚 Sem data programada</p>
          )}
          {card.dataMaximaEntrega && (
            <p className="text-[10px] text-gray-500">
              Prometido ao cliente: {dataPorExtenso(card.dataMaximaEntrega)}
              {(() => {
                const p = avaliarPrazo({ data_maxima: card.dataMaximaEntrega, data_prevista: card.dataPrevistaPcp ?? null })
                return p.situacao === 'ESTOURA' ? <span className="ml-1 font-bold text-red-600">⚠️ atrasa {p.atraso_dias}d</span> : null
              })()}
            </p>
          )}
        </div>
      )}

      {/* Carimbos */}
      {card.entradaTs && (
        <p className="mt-2 text-[11px] text-gray-500">Produção: {fmtDataHoraSP(card.entradaTs)}</p>
      )}
      {card.status === 'FINALIZADO' && card.finalizadoTs && (
        <p className="text-[11px] text-gray-500">Finalizado: {fmtDataHoraSP(card.finalizadoTs)}</p>
      )}

      {/* Máquina (PLANO 3.2 + ADENDO A1: status ao lado do nome) */}
      {podeGerenciar ? (
        <label className="mt-2 block">
          <span className="text-[10px] font-bold uppercase tracking-wide text-gray-400">Máquina</span>
          <select
            value={card.maquinaId ?? ''}
            disabled={pendente}
            onChange={(e) => onMaquina(card, e.target.value)}
            className="mt-0.5 w-full rounded-md border border-gray-300 bg-white px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-verde disabled:bg-gray-50"
          >
            <option value="">Sem máquina</option>
            {maquinasOrdenadas(maquinas, tiposDoCard).map((m) => (
              <option key={m.id} value={m.id}>
                {m.nome}
                {maquinaPrecisaAviso(m.statusOperacional) ? ` — ${STATUS_MAQUINA_LABEL[m.statusOperacional]}` : ''}
                {m.sugerida ? ' · sugerida' : ''}
              </option>
            ))}
          </select>
          {maquinaAtual && maquinaPrecisaAviso(maquinaAtual.statusOperacional) && (
            <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-amber-700">
              <Icone d={ICONE.alerta} className="h-3 w-3" />
              Máquina {STATUS_MAQUINA_LABEL[maquinaAtual.statusOperacional]}
              {maquinaAtual.statusMotivo ? ` (${maquinaAtual.statusMotivo})` : ''}
            </span>
          )}
        </label>
      ) : (
        maquinaAtual && (
          <p className="mt-2 text-[11px] text-gray-500">
            Máquina: <span className="font-semibold text-gray-700">{maquinaAtual.nome}</span>
            {maquinaPrecisaAviso(maquinaAtual.statusOperacional) && (
              <span className="ml-1 font-bold text-amber-700">({STATUS_MAQUINA_LABEL[maquinaAtual.statusOperacional]})</span>
            )}
          </p>
        )
      )}

      {/* Ações — 5 botões sempre visíveis (paridade §7.1); inválida = mensagem */}
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <BotaoCard onClick={() => onMover(card.id, 'PENDENTE')} disabled={pendente} className="bg-slate-100 text-slate-600 hover:bg-slate-200">
          <Icone d={ICONE.pausa} className="h-3 w-3" /> Aguardando
        </BotaoCard>
        <BotaoCard onClick={() => onMover(card.id, 'EM_PRODUCAO')} disabled={pendente} className="bg-blue-500 text-white hover:bg-blue-600">
          <Icone d={ICONE.play} className="h-3 w-3" /> Produção
        </BotaoCard>
        <BotaoCard onClick={() => onMover(card.id, 'FINALIZADO')} disabled={pendente} className="bg-green-500 text-white hover:bg-green-600">
          <Icone d={ICONE.check} className="h-3 w-3" /> Finalizado
        </BotaoCard>
        {podeGerenciar && (
          <>
            <BotaoCard onClick={() => onPrioridade(card.id)} disabled={pendente} className="text-orange-500 hover:bg-orange-50" titulo="Alternar prioridade">
              <Icone d={ICONE.chama} className="h-3 w-3" /> Prioridade
            </BotaoCard>
            <BotaoCard onClick={() => onCancelar(card)} disabled={pendente} className="text-red-600 hover:bg-red-50" titulo="Cancelar com motivo">
              <Icone d={ICONE.fechar} className="h-3 w-3" />
            </BotaoCard>
          </>
        )}
        <Link
          href={`/pdf-producao/${card.pedidoId}?from=pcp`}
          target="_blank"
          title="Abrir a folha de produção (impresso, SEM valores) em nova aba"
          className="ml-auto inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-100"
        >
          <Icone d={ICONE.caixa} className="h-3 w-3" /> Ver folha
        </Link>
        {/* FOLHA COM VALOR — Rodrigo (31/07): "aparecer somente quando
            finalizado em PCP Kanban, ao lado do Ver folha". Só depois de
            produzido porque é a folha de EXPEDIÇÃO (o que falta receber na
            porta do cliente); antes disso só serviria para vazar preço no chão
            de fábrica. `podeGerenciar` é false para o papel `producao`. */}
        {podeGerenciar && card.status === 'FINALIZADO' && (
          <Link
            href={`/pedido-valores/${card.pedidoId}`}
            target="_blank"
            title="Folha do pedido COM VALORES e condição de pagamento (expedição)"
            className="inline-flex items-center gap-1 rounded border border-verde/40 bg-verde-claro px-2 py-1 text-[11px] font-semibold text-verde-escuro transition hover:bg-verde-claro/70"
          >
            <Icone d={ICONE.cifrao} className="h-3 w-3" /> Folha c/ valor
          </Link>
        )}
      </div>
    </div>
  )
}

/** Data de hoje no fuso da fábrica, calculada no client (só p/ exibir badges). */
function hojeLocalSP(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}

function BotaoCard({
  children,
  onClick,
  disabled,
  className,
  titulo,
}: {
  children: React.ReactNode
  onClick: () => void
  disabled: boolean
  className: string
  titulo?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={titulo}
      className={cls('inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition disabled:opacity-50', className)}
    >
      {children}
    </button>
  )
}

function ItemBoard({ item }: { item: ItemCard }) {
  const tags = tagsDoItem(item)
  return (
    <div>
      <div className="rounded border-l-4 border-l-blue-500 bg-slate-100 px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-slate-800">
        {item.produtoNome}
      </div>
      {tags.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-1">
          {tags.map((t, i) => (
            <span key={i} className="rounded px-1.5 py-0.5 text-[10px] font-bold uppercase text-white" style={{ backgroundColor: t.cor }}>
              {t.texto}
            </span>
          ))}
        </div>
      )}
      {item.pecas != null ? (
        // PEÇA (cumieira): quantas peças — não há telha, m² nem EPS (15/09/2026).
        <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-gray-600">
          <span className="inline-flex items-center gap-1">
            <Icone d={ICONE.caixa} className="text-orange-500" /> {item.pecas} {item.pecas === 1 ? 'peça' : 'peças'}
          </span>
        </div>
      ) : (
      <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-gray-600">
        <span className="inline-flex items-center gap-1">
          <Icone d={ICONE.caixa} className="text-orange-500" /> {item.telhas}
        </span>
        <span className="inline-flex items-center gap-1">
          <Icone d={ICONE.regua} className="text-orange-500" /> {fmtM2Puro(item.areaM2)} m²
        </span>
        <span className="inline-flex items-center gap-1">
          <Icone d={ICONE.espessura} className="text-orange-500" /> {item.isolanteEspessuraMm ?? 0} mm
        </span>
      </div>
      )}
    </div>
  )
}

// ── Modais ──────────────────────────────────────────────────────────────────

function Modal({ children, onFechar }: { children: React.ReactNode; onFechar: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onFechar}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md">
        <Card className="p-5">{children}</Card>
      </div>
    </div>
  )
}

function ModalCancelar({
  card,
  pendente,
  onFechar,
  onConfirmar,
}: {
  card: CardOP
  pendente: boolean
  onFechar: () => void
  onConfirmar: (motivo: string, detalhe: string) => void
}) {
  const [motivo, setMotivo] = useState<string>(MOTIVOS_CANCELAMENTO[0])
  const [detalhe, setDetalhe] = useState('')
  const faltaDetalhe = motivo === 'OUTRO' && detalhe.trim() === ''
  return (
    <Modal onFechar={onFechar}>
      <h3 className="text-base font-bold text-slate-900">Cancelar Pedido {card.numero}</h3>
      <p className="mt-1 text-sm text-gray-500">
        O pedido sai do quadro e o motivo fica registrado no histórico (quem, quando, por quê).
      </p>
      <label className="mt-4 block">
        <Label>Motivo</Label>
        <Select value={motivo} onChange={(e) => setMotivo(e.target.value)}>
          {MOTIVOS_CANCELAMENTO.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </Select>
      </label>
      <label className="mt-3 block">
        <Label>Detalhe {motivo === 'OUTRO' ? '(obrigatório)' : '(opcional)'}</Label>
        <Textarea value={detalhe} onChange={(e) => setDetalhe(e.target.value)} placeholder="Escreva o que aconteceu…" />
      </label>
      <div className="mt-4 flex justify-end gap-2">
        <Btn type="button" variante="fantasma" onClick={onFechar}>
          Voltar
        </Btn>
        <Btn type="button" variante="primario" disabled={pendente || faltaDetalhe} onClick={() => onConfirmar(motivo, detalhe)}>
          Confirmar cancelamento
        </Btn>
      </div>
    </Modal>
  )
}

function ModalOverrideMaquina({
  card,
  maquina,
  pendente,
  onFechar,
  onConfirmar,
}: {
  card: CardOP
  maquina: MaquinaKanban
  pendente: boolean
  onFechar: () => void
  onConfirmar: (motivo: string) => void
}) {
  const [motivo, setMotivo] = useState('')
  return (
    <Modal onFechar={onFechar}>
      <h3 className="flex items-center gap-2 text-base font-bold text-amber-700">
        <Icone d={ICONE.alerta} /> Máquina fora de operação
      </h3>
      <p className="mt-2 text-sm text-gray-600">
        A máquina <span className="font-semibold">{maquina.nome}</span> está{' '}
        <span className="font-bold">{STATUS_MAQUINA_LABEL[maquina.statusOperacional]}</span>
        {maquina.statusMotivo ? ` (${maquina.statusMotivo})` : ''}. Dá pra atribuir mesmo assim ao Pedido {card.numero},
        mas o motivo fica registrado.
      </p>
      <label className="mt-4 block">
        <Label>Motivo do override (obrigatório)</Label>
        <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="ex.: máquina volta hoje à tarde, fila já organizada" />
      </label>
      <div className="mt-4 flex justify-end gap-2">
        <Btn type="button" variante="fantasma" onClick={onFechar}>
          Voltar
        </Btn>
        <button
          type="button"
          disabled={pendente || motivo.trim() === ''}
          onClick={() => onConfirmar(motivo.trim())}
          className="rounded-lg bg-amber-600 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-amber-700 disabled:opacity-50"
        >
          Atribuir mesmo assim
        </button>
      </div>
    </Modal>
  )
}

/**
 * PROGRAMAÇÃO DO PCP — mapa mental 5.4, literal:
 *   "Quando Passar do Status -> Pendente para EM Produção: quem é do PCP tem que
 *    colocar QUAL DATA PREVISTA DE ENTREGA, E QUAL CAMINHÃO VAI CARREGAR"
 *   "Opção de RETIRADA PELO CLIENTE (quando selecionar Caminhão)"
 *
 * É o gesto que a Celeste já faz no papel: "pedido 234 é o Vital, pedido 56 é o
 * Elton". A data lançada aqui é a REAL — vira o aviso ao cliente e volta para o
 * vendedor acompanhar.
 */
function ModalProgramacao({
  card,
  veiculos,
  pendente,
  onFechar,
  onConfirmar,
}: {
  card: CardOP
  veiculos: VeiculoKanban[]
  pendente: boolean
  onFechar: () => void
  onConfirmar: (dados: { data_prevista: string; veiculo_id: string | null; retirada_cliente: boolean }) => void
}) {
  const [data, setData] = useState(card.dataPrevistaPcp ?? '')
  const [veiculoId, setVeiculoId] = useState(card.veiculoPrevistoId ?? '')
  const [retirada, setRetirada] = useState(Boolean(card.retiradaCliente))

  const prazo = avaliarPrazo({ data_maxima: card.dataMaximaEntrega ?? null, data_prevista: data || null })
  const incompleto = !data || (!retirada && !veiculoId)

  return (
    <Modal onFechar={onFechar}>
      <h3 className="text-base font-bold text-slate-900">Programar Pedido {card.numero}</h3>
      <p className="mt-1 text-sm text-gray-500">
        O pedido só entra em produção com a data de entrega e o caminhão definidos.
      </p>

      {card.dataMaximaEntrega && (
        <p className="mt-3 rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-600">
          Prazo prometido ao cliente: <strong className="text-gray-900">{dataPorExtenso(card.dataMaximaEntrega)}</strong>
        </p>
      )}

      <label className="mt-4 block">
        <Label>Data prevista de entrega</Label>
        <input
          type="date"
          value={data}
          onChange={(e) => setData(e.target.value)}
          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-verde focus:outline-none focus:ring-1 focus:ring-verde"
        />
        {data && <p className="mt-1 text-xs text-gray-500">{dataPorExtenso(data)}</p>}
      </label>

      {prazo.situacao === 'ESTOURA' && (
        <p className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800">
          ⚠️ {prazo.aviso}
        </p>
      )}

      <label className="mt-3 flex items-center gap-2">
        <input
          type="checkbox"
          checked={retirada}
          onChange={(e) => setRetirada(e.target.checked)}
          className="h-4 w-4 rounded border-gray-300 text-verde focus:ring-verde"
        />
        <span className="text-sm font-semibold text-gray-700">Retirada pelo cliente (não precisa de caminhão)</span>
      </label>

      {!retirada && (
        <label className="mt-3 block">
          <Label>Caminhão que vai carregar</Label>
          <Select value={veiculoId} onChange={(e) => setVeiculoId(e.target.value)}>
            <option value="">Escolha o caminhão…</option>
            {veiculos.map((v) => (
              <option key={v.id} value={v.id}>
                {v.nome}
              </option>
            ))}
          </Select>
          {veiculos.length === 0 && (
            <p className="mt-1 text-xs text-amber-700">
              Nenhum veículo cadastrado — cadastre a frota em Logística › Frota, ou marque retirada pelo cliente.
            </p>
          )}
        </label>
      )}

      <div className="mt-5 flex justify-end gap-2">
        <Btn variante="secundario" onClick={onFechar} disabled={pendente}>
          Cancelar
        </Btn>
        <Btn
          disabled={pendente || incompleto}
          onClick={() =>
            onConfirmar({ data_prevista: data, veiculo_id: retirada ? null : veiculoId || null, retirada_cliente: retirada })
          }
        >
          Programar e produzir
        </Btn>
      </div>
    </Modal>
  )
}
