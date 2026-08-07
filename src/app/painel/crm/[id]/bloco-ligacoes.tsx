'use client'

// BOTÃO DE LIGAR + HISTÓRICO DAS CHAMADAS.
//
// Rodrigo (05/08/2026): "teria como incluir um ícone da API4COM? Precisamos
// integrar API4COM para ligações dentro do sistema, e ainda ficar registrado."
//
// ⚠️ A central toca PRIMEIRO no ramal de quem clicou; só quando ela atende é
// que disca para o cliente. Por isso o aviso fala em "atenda no seu ramal" —
// sem isso a pessoa clica, ouve o próprio telefone tocar e desliga achando que
// é engano, derrubando a ligação antes de existir.

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Card } from '@/components/ui'
import { Aviso, type MensagemAviso } from '@/components/aviso'
import { ligarParaLead } from '@/app/painel/crm/ligacoes'
import { duracaoPorExtenso, motivoDoFim, podeLigar, ROTULO_STATUS, type StatusLigacao } from '@/domain/ligacao'

export interface LigacaoView {
  id: string
  telefone: string
  status: StatusLigacao
  iniciada_em: string
  duracao_seg: number | null
  hangup_causa: string | null
  gravacao_url: string | null
  quem: string | null
}

const COR: Record<StatusLigacao, string> = {
  DISCANDO: 'bg-blue-50 text-blue-700',
  ATENDIDA: 'bg-green-50 text-green-700',
  ENCERRADA: 'bg-gray-100 text-gray-600',
  FALHOU: 'bg-amber-50 text-amber-700',
}

/**
 * A MARCA DA API4COM, não um fone genérico (Rodrigo, 07/08/2026: "ícone precisa
 * ter a logotipo").
 *
 * É o símbolo oficial recortado do logo do site deles. Diz de onde a ligação
 * sai — quem usa reconhece o serviço que está discando, e não fica no escuro
 * quando precisar falar com o suporte da central.
 *
 * ⚠️ `<img>` cru e não `next/image`: é um PNG de 13 KB já no tamanho certo em
 * `public/`. Passar pelo otimizador custaria uma requisição a mais por botão,
 * e há um botão por lead na tela.
 */
function IconeApi4com({ className }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/api4com-icone.png" alt="" aria-hidden className={className} />
  )
}

/**
 * BOTÃO DE LIGAR, sozinho — para ficar ONDE O TELEFONE ESTÁ.
 *
 * Rodrigo (06/08/2026): "cadê o botão de telefone (ícone API4COM)?" — ele
 * estava só no bloco de histórico, lá no fim da página, depois de pagamento e
 * nota fiscal. Ninguém rola a tela inteira para ligar: o lugar do botão é
 * colado no número, que é onde a mão vai.
 */
export function BotaoLigar({
  negocioId,
  clienteId,
  telefone,
  ramal,
  compacto = false,
  destaque = false,
}: {
  negocioId: string | null
  clienteId: string | null
  telefone: string | null
  ramal: string | null
  /** Só o ícone — para caber ao lado de um número numa lista de dados. */
  compacto?: boolean
  /** Do tamanho dos outros botões do cabeçalho (Imprimir, PDF). */
  destaque?: boolean
}) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [msg, setMsg] = useState<MensagemAviso | null>(null)
  const habilitado = podeLigar(telefone, ramal)

  const motivo = habilitado
    ? 'Ligar pelo seu ramal — a central chama você primeiro'
    : !String(ramal ?? '').trim()
      ? 'Seu ramal não está cadastrado — peça ao Kaique'
      : 'Telefone sem DDD válido para discagem'

  function ligar() {
    iniciar(async () => {
      const r = await ligarParaLead({ negocio_id: negocioId, cliente_id: clienteId, telefone: telefone ?? '' })
      if (r.ok) {
        setMsg({ ok: true, texto: 'Chamando… ATENDA NO SEU RAMAL: a central liga para você primeiro e depois conecta o cliente.' })
        router.refresh()
      } else {
        setMsg({ ok: false, texto: r.erro })
      }
    })
  }

  return (
    <>
      <Aviso msg={msg} aoFechar={() => setMsg(null)} />
      <button
        type="button"
        onClick={ligar}
        disabled={pendente || !habilitado}
        title={motivo}
        aria-label={habilitado ? 'Ligar para este contato' : motivo}
        // ⚠️ Fundo BRANCO, não o verde do sistema: a marca da API4COM é azul e
        // sumiria dentro do botão verde. Desabilitado vira cinza e sem cor —
        // a marca some junto, que é o certo: ali não há integração para usar.
        className={
          compacto
            ? 'ml-2 inline-flex h-7 w-7 items-center justify-center rounded-full border border-gray-200 bg-white align-middle shadow-sm transition hover:border-gray-300 hover:shadow disabled:cursor-not-allowed disabled:border-gray-100 disabled:bg-gray-50 disabled:opacity-40 disabled:grayscale'
            : destaque
              ? // Mesma altura dos irmãos do cabeçalho (Imprimir, PDF), senão a
                // linha de botões fica desalinhada.
                'inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 disabled:grayscale'
              : 'inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-bold text-gray-700 shadow-sm transition hover:border-gray-300 hover:shadow disabled:cursor-not-allowed disabled:opacity-40 disabled:grayscale'
        }
      >
        <IconeApi4com className={compacto ? 'h-4.5 w-4.5' : destaque ? 'h-5 w-5' : 'h-5 w-5'} />
        {!compacto && (pendente ? 'Chamando…' : 'Ligar')}
      </button>
    </>
  )
}

export function BlocoLigacoes({
  negocioId,
  clienteId,
  telefone,
  ramal,
  ligacoes,
}: {
  negocioId: string | null
  clienteId: string | null
  telefone: string | null
  /** Ramal de QUEM ESTÁ OLHANDO. Sem ramal, não há como a central tocar. */
  ramal: string | null
  ligacoes: LigacaoView[]
}) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [msg, setMsg] = useState<MensagemAviso | null>(null)
  const habilitado = podeLigar(telefone, ramal)

  function ligar() {
    iniciar(async () => {
      const r = await ligarParaLead({ negocio_id: negocioId, cliente_id: clienteId, telefone: telefone ?? '' })
      if (r.ok) {
        setMsg({ ok: true, texto: 'Chamando… ATENDA NO SEU RAMAL: a central liga para você primeiro e depois conecta o cliente.' })
        router.refresh()
      } else {
        setMsg({ ok: false, texto: r.erro })
      }
    })
  }

  return (
    <Card className="p-4">
      <Aviso msg={msg} aoFechar={() => setMsg(null)} />

      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">Ligações</h2>
        <button
          type="button"
          onClick={ligar}
          disabled={pendente || !habilitado}
          title={
            habilitado
              ? 'Liga pelo seu ramal e conecta o cliente'
              : !String(ramal ?? '').trim()
                ? 'Seu ramal não está cadastrado — peça ao Kaique'
                : 'Telefone do contato não serve para discagem'
          }
          className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-bold text-gray-700 shadow-sm transition hover:border-gray-300 hover:shadow disabled:cursor-not-allowed disabled:opacity-40 disabled:grayscale"
        >
          <IconeApi4com className="h-5 w-5" />
          {pendente ? 'Chamando…' : 'Ligar'}
        </button>
      </div>

      {!habilitado && (
        <p className="mb-3 text-xs text-gray-400">
          {!String(ramal ?? '').trim()
            ? 'Para ligar daqui, seu ramal precisa estar cadastrado em Cadências & Vendedoras.'
            : 'O telefone deste contato não tem DDD válido — corrija no cadastro para poder ligar.'}
        </p>
      )}

      {ligacoes.length === 0 ? (
        <p className="text-sm text-gray-400">Nenhuma ligação registrada ainda.</p>
      ) : (
        <ul className="divide-y divide-gray-100 text-sm">
          {ligacoes.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <span className={`mr-2 inline-flex rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${COR[l.status]}`}>
                  {ROTULO_STATUS[l.status]}
                </span>
                <span className="text-gray-700">{l.telefone}</span>
                {l.quem && <span className="text-gray-400"> · {l.quem}</span>}
                <div className="mt-0.5 text-xs text-gray-500">
                  {new Date(l.iniciada_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })}
                  {l.status !== 'DISCANDO' && ` · ${duracaoPorExtenso(l.duracao_seg)}`}
                  {l.hangup_causa && ` · ${motivoDoFim(l.hangup_causa, l.duracao_seg)}`}
                </div>
              </div>
              {l.gravacao_url && (
                <a
                  href={l.gravacao_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 text-xs font-semibold text-verde-escuro underline"
                >
                  Ouvir gravação
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
