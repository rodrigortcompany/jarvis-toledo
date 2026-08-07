'use client'

// LIGAÇÃO NA TIMELINE — no formato que a equipe já lê no Pipedrive.
//
// Rodrigo (07/08/2026): "precisa ficar nesse estilo o histórico: pode copiar".
//
// ⚠️ VALE COPIAR PORQUE A FRASE RESPONDE SOZINHA. "Ligação para (19) 99259-2798
// atendida às 10:00:29 e encerrada às 10:01:38" diz tudo numa linha — quem bate
// o olho já sabe se falaram, quando e por quanto tempo. Uma grade de colunas
// obrigaria a cruzar cabeçalho com valor a cada leitura.
//
// A gravação fica em faixa PRÓPRIA, amarela, embaixo: é a ação que se procura
// depois ("preciso ouvir o que foi combinado") e não pode disputar espaço com
// a frase.

import {
  duracaoRelogio,
  fraseDaLigacao,
  houveConversa,
  quandoFoi,
  type StatusLigacao,
} from '@/domain/ligacao'

export interface LigacaoTimeline {
  id: string
  telefone: string
  status: StatusLigacao
  iniciada_em: string
  atendida_em?: string | null
  encerrada_em?: string | null
  duracao_seg: number | null
  hangup_causa: string | null
  gravacao_url: string | null
  quem: string | null
}

function IconeFoneCirculo() {
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gray-200 bg-white">
      <svg viewBox="0 0 24 24" fill="none" stroke="#6b7280" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
        <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3-8.6A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8.1 9.6a16 16 0 0 0 6 6l1.1-1.1a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z" />
      </svg>
    </span>
  )
}

function Selo({ ok }: { ok: boolean }) {
  return ok ? (
    <svg viewBox="0 0 24 24" className="mr-1.5 inline-block h-4 w-4 align-[-2px]" aria-hidden>
      <circle cx="12" cy="12" r="10" fill="#16a34a" />
      <path d="M8 12.5l2.5 2.5L16 9.5" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" className="mr-1.5 inline-block h-4 w-4 align-[-2px]" aria-hidden>
      <circle cx="12" cy="12" r="10" fill="#d1d5db" />
      <path d="M12 7v6M12 16.5h.01" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  )
}

export function ItemLigacao({ l, hoje, contato }: { l: LigacaoTimeline; hoje: string; contato?: string | null }) {
  const falou = houveConversa(l.status, l.duracao_seg)
  const quando = quandoFoi(l.atendida_em ?? l.iniciada_em, hoje)

  return (
    <li className="flex gap-3">
      <div className="flex flex-col items-center">
        <IconeFoneCirculo />
        {/* A linha que costura a timeline — some no último item pelo `last:hidden`. */}
        <span className="mt-1 w-px flex-1 bg-gray-200 last:hidden" aria-hidden />
      </div>

      <div className="min-w-0 flex-1 pb-4">
        <div className="overflow-hidden rounded-lg border border-gray-200">
          <div className="bg-white px-4 py-3">
            <p className="text-sm font-bold leading-snug text-grafite">
              <Selo ok={falou} />
              {fraseDaLigacao(l)}
            </p>
            <p className="mt-1 text-xs text-gray-500">
              {quando}
              {l.quem && <> · {l.quem}</>}
              {contato && (
                <>
                  {' · '}
                  <svg viewBox="0 0 24 24" className="mr-0.5 inline-block h-3 w-3 align-[-1px]" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" />
                  </svg>
                  {contato}
                </>
              )}
            </p>
          </div>

          {/* Faixa da gravação — só quando existe áudio para ouvir. */}
          {l.gravacao_url && (
            <div className="border-t border-amber-100 bg-amber-50 px-4 py-2.5 text-sm text-gray-700">
              Para acessar a gravação desta ligação{' '}
              <a href={l.gravacao_url} target="_blank" rel="noopener noreferrer" className="font-semibold text-blue-600 underline">
                clique aqui
              </a>
              {' > duração: '}
              {duracaoRelogio(l.duracao_seg)}
            </div>
          )}
        </div>
      </div>
    </li>
  )
}
