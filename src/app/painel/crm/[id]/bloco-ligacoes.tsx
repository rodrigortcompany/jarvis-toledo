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
import { useDiscador } from '@/components/discador'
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
  contato = null,
  compacto = false,
  destaque = false,
}: {
  negocioId: string | null
  clienteId: string | null
  telefone: string | null
  ramal: string | null
  /** Nome de quem está sendo chamado — a barra da ligação mostra em toda tela. */
  contato?: string | null
  /** Só o ícone — para caber ao lado de um número numa lista de dados. */
  compacto?: boolean
  /** Do tamanho dos outros botões do cabeçalho (Imprimir, PDF). */
  destaque?: boolean
}) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [msg, setMsg] = useState<MensagemAviso | null>(null)
  // O ESTADO DO DISCADOR VIVE NO BOTÃO (Rodrigo, 07/08/2026: "precisa ficar
  // junto com botão de cima"). Antes era uma caixinha no canto da tela, e o
  // estado do telefone só importa no instante em que se vai telefonar.
  const discador = useDiscador()
  const emChamada = discador?.emChamada ?? false
  const conectando = discador?.situacao === 'CONECTANDO'
  const discadorPronto = discador?.situacao === 'PRONTO' || emChamada
  const habilitado = podeLigar(telefone, ramal) && discadorPronto && !emChamada

  const motivo = emChamada
    ? 'Você está em ligação'
    : conectando
      ? 'Conectando o discador…'
      : !discadorPronto
        ? 'Discador fora do ar — recarregue a página'
        : podeLigar(telefone, ramal)
          ? 'Ligar pelo seu ramal — a central chama você primeiro'
          : !String(ramal ?? '').trim()
            ? 'Seu ramal não está cadastrado — peça ao Kaique'
            : 'Telefone sem DDD válido para discagem'

  function ligar() {
    // Avisa a barra ANTES de discar: ela aparece assim que a central chama, e
    // sem isto mostraria "Em ligação" sem dizer com quem.
    discador?.definirDestino({ nome: contato, telefone, negocioId })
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

  // EM LIGAÇÃO O BOTÃO VIRA DESLIGAR. É a única ação que faz sentido ali, e
  // procurá-la em outro canto da tela com o cliente na linha é o pior momento
  // possível para caçar botão.
  if (emChamada) {
    return (
      <button
        type="button"
        onClick={() => discador?.desligar()}
        title="Encerrar a ligação"
        className={
          compacto
            ? 'ml-2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-red-600 align-middle text-white shadow-sm transition hover:bg-red-700'
            : destaque
              ? 'inline-flex items-center gap-2 rounded-lg bg-red-600 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-red-700'
              : 'inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-red-700'
        }
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className={compacto ? 'h-3.5 w-3.5' : 'h-4 w-4'}>
          <path d="M3 9a16 16 0 0 1 18 0v3.5l-4-1V9a11 11 0 0 0-10 0v2.5l-4 1z" />
        </svg>
        {!compacto && 'Desligar'}
      </button>
    )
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
        {!compacto && (pendente ? 'Chamando…' : conectando ? 'Conectando…' : 'Ligar')}
      </button>
    </>
  )
}

/**
 * Cartão de ligações — hoje só o BOTÃO.
 *
 * ⚠️ O HISTÓRICO SAIU DAQUI (Rodrigo, 07/08/2026: "precisa ficar nesse estilo o
 * histórico"). Ele passou para a timeline do negócio, junto com as atividades:
 * duas listas separadas obrigavam a pessoa a montar a ordem na cabeça — "liguei
 * antes ou depois de mandar o orçamento?". Com um fio só, a conversa com o
 * cliente se lê de cima para baixo.
 */
export function BlocoLigacoes({
  negocioId,
  clienteId,
  telefone,
  ramal,
}: {
  negocioId: string | null
  clienteId: string | null
  telefone: string | null
  ramal: string | null
}) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">Ligações</h2>
          <p className="mt-0.5 text-xs text-gray-400">O histórico aparece no Histórico do negócio, mais abaixo.</p>
        </div>
        <BotaoLigar negocioId={negocioId} clienteId={clienteId} telefone={telefone} ramal={ramal} />
      </div>
    </Card>
  )
}
