'use client'

// Board do Funil comercial (Client Component — precisa de quick-add, mover etapa,
// mini-form de perda e toasts). Toda mutação vai pelas server actions de
// ./actions.ts (exigirPapel + auditar no topo). Estilo espelha pcp/board.tsx.
//
// Regras do movimento (src/domain/crm):
//  ← / → andam pelas colunas ativas do funil.
//  Ao AVANÇAR para VENDIDO não mexemos no negócio aqui: mandamos pra criação do
//  pedido (/painel/pedidos/novo?negocio=<id>) — é lá que a venda é confirmada
//  (duplo check) e o pedido_id é amarrado, caindo no PCP.
//  Ao PERDER, abrimos o mini-form com MOTIVOS_PERDA + obs e chamamos moverEtapa.

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Badge, Btn, Card, Input, Label, Select, Textarea, Vazio, cls } from '@/components/ui'
import {
  COLUNAS_FUNIL,
  MOTIVOS_PERDA,
  TIPOS_FUNIL,
  diasParado,
  temperatura,
  textoDiasParado,
  type CardNegocio,
  type ColunaFunil,
  type EtapaFunil,
  type MotivoPerda,
} from '@/domain/crm'
import { BOARD, TEMP_ESTILO } from './estilos'
import type { VendedoraRow } from './shared'
import { criarNegocio, moverEtapa } from './actions'
import type { NovoNegocioPayload } from './tipos'

interface ClienteOpcao {
  id: string
  nome: string
}

interface Props {
  colunas: ColunaFunil[]
  vendedoras: VendedoraRow[]
  clientes: ClienteOpcao[]
  podeGerir: boolean
}

type Aviso = { ok: boolean; texto: string }

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

/** Data de hoje no fuso da fábrica, no client (só p/ calcular o esfriamento). */
function hojeLocalSP(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function proximaEtapa(etapa: EtapaFunil): EtapaFunil | null {
  const i = COLUNAS_FUNIL.indexOf(etapa)
  return i >= 0 && i < COLUNAS_FUNIL.length - 1 ? COLUNAS_FUNIL[i + 1] : null
}
function etapaAnterior(etapa: EtapaFunil): EtapaFunil | null {
  const i = COLUNAS_FUNIL.indexOf(etapa)
  return i > 0 ? COLUNAS_FUNIL[i - 1] : null
}

// ── Board ───────────────────────────────────────────────────────────────────

export function FunilBoard({ colunas, vendedoras, clientes, podeGerir }: Props) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const [novo, setNovo] = useState(false)
  const [perdendo, setPerdendo] = useState<CardNegocio | null>(null)
  const hoje = hojeLocalSP()

  function avisar(ok: boolean, texto: string) {
    setAviso({ ok, texto })
  }

  function avancar(card: CardNegocio) {
    const para = proximaEtapa(card.etapa)
    if (!para) return
    // VENDIDO é confirmado na criação do pedido (duplo check), não aqui.
    if (para === 'VENDIDO') {
      router.push(`/painel/pedidos/novo?negocio=${card.id}`)
      return
    }
    iniciar(async () => {
      const r = await moverEtapa({ negocio_id: card.id, para })
      avisar(r.ok, r.msg)
    })
  }

  function voltar(card: CardNegocio) {
    const para = etapaAnterior(card.etapa)
    if (!para) return
    iniciar(async () => {
      const r = await moverEtapa({ negocio_id: card.id, para })
      avisar(r.ok, r.msg)
    })
  }

  function perder(motivo: MotivoPerda, obs: string) {
    const card = perdendo
    if (!card) return
    setPerdendo(null)
    iniciar(async () => {
      const r = await moverEtapa({
        negocio_id: card.id,
        para: 'PERDIDO',
        motivo_perda: motivo,
        motivo_perda_obs: obs.trim() || null,
      })
      avisar(r.ok, r.msg)
    })
  }

  function criar(payload: NovoNegocioPayload) {
    iniciar(async () => {
      const r = await criarNegocio(payload)
      if (r.ok) {
        setNovo(false)
        avisar(true, 'Lead criado no funil.')
      } else {
        avisar(false, r.erro)
      }
    })
  }

  return (
    <div>
      {aviso && (
        <div
          className={cls(
            'mb-4 flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm',
            aviso.ok ? 'border-verde/40 bg-verde-claro text-verde-escuro' : 'border-red-300 bg-red-50 text-red-800',
          )}
        >
          <span>{aviso.texto}</span>
          <button
            type="button"
            onClick={() => setAviso(null)}
            className="font-bold opacity-60 hover:opacity-100"
            aria-label="Fechar mensagem"
          >
            ✕
          </button>
        </div>
      )}

      {/* Toolbar */}
      <div className="mb-4 flex items-center justify-between gap-3">
        <Btn type="button" variante="primario" onClick={() => setNovo(true)} disabled={pendente}>
          + Novo lead
        </Btn>
        <span className="hidden text-xs text-gray-400 sm:inline">
          Arraste o lead pelas etapas com ← e →. Ao ganhar, gere o pedido.
        </span>
      </div>

      {/* Colunas do funil (scroll horizontal, estilo Pipedrive) */}
      <div className="flex gap-4 overflow-x-auto pb-3">
        {colunas.map((col) => (
          <ColunaFunilBoard
            key={col.etapa}
            coluna={col}
            hoje={hoje}
            pendente={pendente}
            onAvancar={avancar}
            onVoltar={voltar}
            onPerder={setPerdendo}
          />
        ))}
      </div>

      {novo && (
        <ModalNovoLead
          vendedoras={vendedoras}
          clientes={clientes}
          podeGerir={podeGerir}
          pendente={pendente}
          onFechar={() => setNovo(false)}
          onCriar={criar}
        />
      )}

      {perdendo && (
        <ModalPerda card={perdendo} pendente={pendente} onFechar={() => setPerdendo(null)} onConfirmar={perder} />
      )}
    </div>
  )
}

// ── Coluna ──────────────────────────────────────────────────────────────────

function ColunaFunilBoard({
  coluna,
  hoje,
  pendente,
  onAvancar,
  onVoltar,
  onPerder,
}: {
  coluna: ColunaFunil
  hoje: string
  pendente: boolean
  onAvancar: (c: CardNegocio) => void
  onVoltar: (c: CardNegocio) => void
  onPerder: (c: CardNegocio) => void
}) {
  return (
    <div className={BOARD.coluna}>
      <div className={BOARD.header}>
        <div className={BOARD.headerAcento} />
        <div className={BOARD.headerConteudo}>
          <div className="flex items-center justify-between gap-2">
            <span className={BOARD.headerTitulo}>{coluna.rotulo}</span>
            <Badge v={coluna.cor}>{coluna.n}</Badge>
          </div>
          <div className={BOARD.headerValor}>{BRL.format(coluna.valor)}</div>
        </div>
      </div>

      {coluna.n === 0 ? (
        <Card>
          <Vazio msg="Sem negócios aqui" />
        </Card>
      ) : (
        <div className="space-y-2.5">
          {coluna.cards.map((card) => (
            <CardFunil
              key={card.id}
              card={card}
              hoje={hoje}
              pendente={pendente}
              onAvancar={onAvancar}
              onVoltar={onVoltar}
              onPerder={onPerder}
            />
          ))}
        </div>
      )}
    </div>
  )
}

// ── Card ────────────────────────────────────────────────────────────────────

function CardFunil({
  card,
  hoje,
  pendente,
  onAvancar,
  onVoltar,
  onPerder,
}: {
  card: CardNegocio
  hoje: string
  pendente: boolean
  onAvancar: (c: CardNegocio) => void
  onVoltar: (c: CardNegocio) => void
  onPerder: (c: CardNegocio) => void
}) {
  const temp = temperatura(card.atualizadoISO, hoje, card.etapa)
  const estilo = temp ? TEMP_ESTILO[temp] : null
  const prox = proximaEtapa(card.etapa)
  const ant = etapaAnterior(card.etapa)
  const frio = temp === 'FRIO'
  const vendido = card.etapa === 'VENDIDO'

  return (
    <div
      className={cls(
        'rounded-lg border bg-white p-3 shadow-sm transition',
        vendido ? 'border-verde/40 ring-1 ring-verde/20' : frio ? 'border-red-200' : 'border-gray-200',
      )}
    >
      {/* Nome (link para o detalhe) + valor */}
      <div className="flex items-start justify-between gap-2">
        <Link
          href={`/painel/crm/${card.id}`}
          className="min-w-0 truncate text-sm font-bold text-grafite hover:text-verde-escuro hover:underline"
        >
          {card.cliente}
        </Link>
        {card.valorEstimado != null ? (
          <span className="shrink-0 text-sm font-bold text-verde-escuro tnum">{BRL.format(card.valorEstimado)}</span>
        ) : (
          <span className="shrink-0 text-[11px] font-medium text-gray-400">sem orçamento</span>
        )}
      </div>

      {/* Cidade + vendedor */}
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-gray-500">
        {card.cidade && <span>{card.cidade}</span>}
        {card.cidade && card.vendedor && <span className="text-gray-300">·</span>}
        {card.vendedor && <span>{card.vendedor}</span>}
      </div>

      {/* Temperatura (esfriamento) + origem */}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {estilo && (
          <span className={cls('inline-flex items-center gap-1 text-[11px] font-bold', estilo.classe)}>
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-current" />
            {estilo.rotulo} · {textoDiasParado(diasParado(card.atualizadoISO, hoje))}
          </span>
        )}
        {card.origem && (
          <span className="inline-flex items-center rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-gray-500">
            {card.origem}
          </span>
        )}
      </div>

      {/* Ações: ← voltar · avançar/ganhar · perder */}
      <div className="mt-2.5 flex items-center gap-1.5">
        <BotaoMini onClick={() => onVoltar(card)} disabled={!ant || pendente} titulo="Voltar etapa" className="text-gray-500 hover:bg-gray-100">
          ←
        </BotaoMini>

        {prox === 'VENDIDO' ? (
          <BotaoMini
            onClick={() => onAvancar(card)}
            disabled={pendente}
            titulo="Marcar venda e gerar o pedido"
            className="bg-verde text-white hover:bg-verde-escuro"
          >
            Ganhar venda
          </BotaoMini>
        ) : prox ? (
          <BotaoMini onClick={() => onAvancar(card)} disabled={pendente} titulo="Avançar etapa" className="bg-grafite text-white hover:bg-grafite-800">
            Avançar →
          </BotaoMini>
        ) : null}

        {!vendido && (
          <BotaoMini onClick={() => onPerder(card)} disabled={pendente} titulo="Marcar como perdido" className="ml-auto text-red-600 hover:bg-red-50">
            Perder
          </BotaoMini>
        )}
      </div>
    </div>
  )
}

function BotaoMini({
  children,
  onClick,
  disabled,
  className,
  titulo,
}: {
  children: React.ReactNode
  onClick: () => void
  disabled?: boolean
  className: string
  titulo?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={titulo}
      className={cls('inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-bold transition disabled:opacity-40', className)}
    >
      {children}
    </button>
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

function ModalNovoLead({
  vendedoras,
  clientes,
  podeGerir,
  pendente,
  onFechar,
  onCriar,
}: {
  vendedoras: VendedoraRow[]
  clientes: ClienteOpcao[]
  podeGerir: boolean
  pendente: boolean
  onFechar: () => void
  onCriar: (p: NovoNegocioPayload) => void
}) {
  const [modo, setModo] = useState<'contato' | 'cliente'>('contato')
  const [nome, setNome] = useState('')
  const [telefone, setTelefone] = useState('')
  const [clienteId, setClienteId] = useState('')
  const [tipoFunil, setTipoFunil] = useState<(typeof TIPOS_FUNIL)[number]['valor']>('NOVO')
  const [origem, setOrigem] = useState('')
  const [cidade, setCidade] = useState('')
  const [vendedorId, setVendedorId] = useState('')

  const invalido = modo === 'contato' ? nome.trim() === '' : clienteId === ''

  function enviar() {
    if (invalido) return
    const cliente: NovoNegocioPayload['cliente'] =
      modo === 'cliente' && clienteId
        ? { id: clienteId }
        : { contato: { nome: nome.trim(), telefone: telefone.trim() || null } }
    onCriar({
      cliente,
      vendedor_id: podeGerir ? vendedorId || null : null,
      tipo_funil: tipoFunil,
      origem: origem.trim() || null,
      cidade: cidade.trim() || null,
    })
  }

  return (
    <Modal onFechar={onFechar}>
      <h3 className="text-base font-bold text-grafite">Novo lead</h3>
      <p className="mt-1 text-sm text-gray-500">Entra na coluna Lead. Leva 10 segundos.</p>

      {/* Alterna contato avulso x cliente já cadastrado */}
      <div className="mt-4 inline-flex rounded-lg border border-gray-300 p-0.5 text-sm">
        <button
          type="button"
          onClick={() => setModo('contato')}
          className={cls('rounded-md px-3 py-1 font-semibold transition', modo === 'contato' ? 'bg-verde text-white' : 'text-gray-600 hover:bg-gray-50')}
        >
          Contato novo
        </button>
        <button
          type="button"
          onClick={() => setModo('cliente')}
          className={cls('rounded-md px-3 py-1 font-semibold transition', modo === 'cliente' ? 'bg-verde text-white' : 'text-gray-600 hover:bg-gray-50')}
        >
          Cliente existente
        </button>
      </div>

      {modo === 'contato' ? (
        <div className="mt-3 space-y-3">
          <label className="block">
            <Label>Nome do contato</Label>
            <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="ex.: João da Silva" autoFocus />
          </label>
          <label className="block">
            <Label>Telefone (opcional)</Label>
            <Input value={telefone} onChange={(e) => setTelefone(e.target.value)} placeholder="(19) 9 9999-9999" inputMode="tel" />
          </label>
        </div>
      ) : (
        <label className="mt-3 block">
          <Label>Cliente</Label>
          <Select value={clienteId} onChange={(e) => setClienteId(e.target.value)}>
            <option value="">Escolha o cliente…</option>
            {clientes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </Select>
        </label>
      )}

      <div className="mt-3 grid grid-cols-2 gap-3">
        <label className="block">
          <Label>Funil</Label>
          <Select value={tipoFunil} onChange={(e) => setTipoFunil(e.target.value as typeof tipoFunil)}>
            {TIPOS_FUNIL.map((t) => (
              <option key={t.valor} value={t.valor}>
                {t.rotulo}
              </option>
            ))}
          </Select>
        </label>
        <label className="block">
          <Label>Cidade (opcional)</Label>
          <Input value={cidade} onChange={(e) => setCidade(e.target.value)} placeholder="ex.: Itapira" />
        </label>
      </div>

      <label className="mt-3 block">
        <Label>Origem (opcional)</Label>
        <Input value={origem} onChange={(e) => setOrigem(e.target.value)} placeholder="ex.: Indicação, WhatsApp, feira" />
      </label>

      {podeGerir && (
        <label className="mt-3 block">
          <Label>Vendedora (opcional)</Label>
          <Select value={vendedorId} onChange={(e) => setVendedorId(e.target.value)}>
            <option value="">Atribuir a mim</option>
            {vendedoras.map((v) => (
              <option key={v.user_id} value={v.user_id}>
                {v.nome}
              </option>
            ))}
          </Select>
        </label>
      )}

      <div className="mt-5 flex justify-end gap-2">
        <Btn type="button" variante="fantasma" onClick={onFechar}>
          Cancelar
        </Btn>
        <Btn type="button" variante="primario" disabled={pendente || invalido} onClick={enviar}>
          Criar lead
        </Btn>
      </div>
    </Modal>
  )
}

function ModalPerda({
  card,
  pendente,
  onFechar,
  onConfirmar,
}: {
  card: CardNegocio
  pendente: boolean
  onFechar: () => void
  onConfirmar: (motivo: MotivoPerda, obs: string) => void
}) {
  const [motivo, setMotivo] = useState<MotivoPerda>(MOTIVOS_PERDA[0].valor)
  const [obs, setObs] = useState('')
  const faltaObs = motivo === 'OUTRO' && obs.trim() === ''

  return (
    <Modal onFechar={onFechar}>
      <h3 className="text-base font-bold text-grafite">Marcar como perdido</h3>
      <p className="mt-1 text-sm text-gray-500">
        <span className="font-semibold text-gray-700">{card.cliente}</span> sai do funil. O motivo fica no histórico.
      </p>
      <label className="mt-4 block">
        <Label>Motivo da perda</Label>
        <Select value={motivo} onChange={(e) => setMotivo(e.target.value as MotivoPerda)}>
          {MOTIVOS_PERDA.map((m) => (
            <option key={m.valor} value={m.valor}>
              {m.rotulo}
            </option>
          ))}
        </Select>
      </label>
      <label className="mt-3 block">
        <Label>Observação {motivo === 'OUTRO' ? '(obrigatória)' : '(opcional)'}</Label>
        <Textarea value={obs} onChange={(e) => setObs(e.target.value)} placeholder="O que aconteceu?" />
      </label>
      <div className="mt-5 flex justify-end gap-2">
        <Btn type="button" variante="fantasma" onClick={onFechar}>
          Voltar
        </Btn>
        <Btn type="button" variante="perigo" disabled={pendente || faltaObs} onClick={() => onConfirmar(motivo, obs)}>
          Confirmar perda
        </Btn>
      </div>
    </Modal>
  )
}
