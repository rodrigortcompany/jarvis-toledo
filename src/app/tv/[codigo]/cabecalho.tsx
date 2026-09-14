'use client'

// O CABEÇALHO E O RODAPÉ DA PAREDE — a moldura de sala de controle da parede do
// RastreIA (`apps/rastreia/src/app/agencia/tv/[codigo]/page.tsx`), em verde neon:
//
//   ● AO VIVO | TELA 1 DE 4 | LIDO 00:11                      SEGUNDA, 14 DE SETEMBRO
//   [logo] VISÃO GERAL                                                          00:11
//   ─────────────────────────────────────────────────────────────────────────────────
//   (painel)
//   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━  ▬ ▪ ▪ ▪  1/4
//
// Mora fora de `parede.tsx` porque a tela de "não abriu" (`nao-encontrado-tv.tsx`)
// usa o MESMO cabeçalho: com logo e relógio, a TV parada nessa tela ainda diz
// que está viva e de quem é.

import { useEffect, useState, type ReactNode } from 'react'
import { MEDIDA, dataPorExtensoSP, horaSP } from '@/app/tv/[codigo]/paineis'

/** O relógio mostra minutos; 30s é o bastante para ele nunca ficar um minuto inteiro atrasado. */
export const RELOGIO_MS = 30_000

/**
 * A hora de agora, ticando a cada 30s. `null` até montar: a hora do servidor e a
 * do navegador nunca batem, e renderizar a hora no servidor dá erro de hidratação.
 */
export function useAgora(): Date | null {
  const [agora, setAgora] = useState<Date | null>(null)
  useEffect(() => {
    const tique = () => setAgora(new Date())
    tique()
    const id = setInterval(tique, RELOGIO_MS)
    return () => clearInterval(id)
  }, [])
  return agora
}

type TomDoStatus = 'vivo' | 'atrasado' | 'fora'

const COR_DO_STATUS: Record<TomDoStatus, string> = {
  vivo: 'var(--tv-verde)',
  atrasado: 'var(--tv-ouro)',
  fora: 'var(--tv-perigo)',
}

/**
 * O ponto e a palavra que abrem a linha de status. "AO VIVO" pulsa em verde; o
 * atraso fica parado em dourado (pulsar chamaria atenção para o que é ressalva);
 * "SEM SINAL" em vermelho.
 */
export function PontoDeStatus({ tom, children }: { tom: TomDoStatus; children: ReactNode }) {
  const cor = COR_DO_STATUS[tom]
  return (
    <span className="flex shrink-0 items-center" style={{ gap: '0.55em' }}>
      <span
        aria-hidden
        className={`inline-block rounded-full ${tom === 'vivo' ? 'tv-pulso' : ''}`}
        style={{ width: '0.6em', height: '0.6em', background: cor, boxShadow: `0 0 10px ${cor}` }}
      />
      <span style={{ color: cor }}>{children}</span>
    </span>
  )
}

/**
 * Etiqueta de dado atrasado (entre 6 e 30 min sem leitura boa), no lugar do
 * "LIDO HH:MM": dourado, na linha de status.
 */
export function EtiquetaDoDado({ children }: { children: ReactNode }) {
  return <PontoDeStatus tom="atrasado">{children}</PontoDeStatus>
}

/** O `|` entre os itens da linha de status. */
function Risco() {
  return (
    <span aria-hidden style={{ color: 'var(--tv-fraco)' }}>
      |
    </span>
  )
}

export function CabecalhoTv({
  empresa,
  agora,
  titulo,
  status,
}: {
  empresa: string
  agora: Date | null
  /** O nome da tela no ar, em Bebas ao lado da logo. */
  titulo?: string
  /** Os itens da linha de status (o primeiro costuma ser um `PontoDeStatus`). */
  status?: ReactNode[]
}) {
  const itens = (status ?? []).filter(Boolean)
  return (
    <header className="tv-cabecalho flex shrink-0 items-end justify-between border-b" style={{ borderColor: 'var(--tv-fio)', paddingBottom: MEDIDA.espaco, gap: MEDIDA.respiro }}>
      <div className="min-w-0">
        {itens.length > 0 && (
          <div
            className="tv-mono flex flex-wrap items-center uppercase leading-none tracking-[0.28em]"
            style={{ fontSize: MEDIDA.cromo, color: 'var(--tv-suave)', gap: '0.9em', marginBottom: 'clamp(6px, 1.1vh, 18px)' }}
          >
            {itens.map((item, i) => (
              <span key={i} className="flex items-center" style={{ gap: '0.9em' }}>
                {i > 0 && <Risco />}
                {item}
              </span>
            ))}
          </div>
        )}
        <div className="flex min-w-0 items-center" style={{ gap: MEDIDA.respiro }}>
          {/* A logo branca é a mesma que a sidebar escura usa: a do login é
              verde-escura e some sobre o fundo. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/toledo-logo-branca.png" alt={empresa} className="block shrink-0" style={{ height: 'clamp(28px, 5.6vh, 100px)', width: 'auto' }} />
          {titulo && (
            <h1 className="tv-num min-w-0 whitespace-nowrap leading-none" style={{ fontSize: MEDIDA.titulo, color: 'var(--tv-texto)' }}>
              {titulo}
            </h1>
          )}
        </div>
      </div>
      <div className="shrink-0 text-right">
        <p className="tv-mono uppercase leading-none tracking-[0.25em]" style={{ fontSize: MEDIDA.cromo, color: 'var(--tv-suave)', minHeight: '1em' }}>
          {agora ? dataPorExtensoSP(agora) : ''}
        </p>
        <p className="tv-mono font-light leading-none" style={{ fontSize: MEDIDA.relogio, color: 'var(--tv-texto)', marginTop: 'clamp(4px, 0.8vh, 12px)' }}>
          {agora ? horaSP(agora) : '--:--'}
        </p>
      </div>
    </header>
  )
}

/**
 * O rodapé: a barra da rotação brilhando em verde e a trilha das telas, como na
 * parede do RastreIA.
 *
 * 🔴 Anima `transform: scaleX`, não `width` (achado `layout-transition` do
 * detector: animar largura refaz o layout a cada quadro, numa TV de processador
 * fraco). Parada para quem pede menos movimento.
 */
export function RodapeTv({ fracao, animar, posicao, total }: { fracao: number; animar: boolean; posicao: number; total: number }) {
  return (
    <footer className="flex shrink-0 items-center" style={{ gap: MEDIDA.respiro }}>
      <div aria-hidden className="relative min-w-0 flex-1" style={{ height: '3px', background: 'rgba(255, 255, 255, 0.07)' }}>
        <div
          className={`absolute inset-0 origin-left ${animar ? 'transition-transform duration-1000 ease-linear motion-reduce:transition-none' : ''}`}
          style={{ transform: `scaleX(${Math.min(1, Math.max(0, fracao))})`, background: 'var(--tv-verde)', boxShadow: '0 0 10px var(--tv-verde-brilho)' }}
        />
      </div>
      <ol aria-hidden className="flex shrink-0 items-center" style={{ gap: 'clamp(3px, 0.5vh, 8px)' }}>
        {Array.from({ length: total }, (_, i) => (
          <li
            key={i}
            style={{
              width: i === posicao ? 'clamp(14px, 2.2vh, 36px)' : 'clamp(5px, 0.8vh, 12px)',
              height: 'clamp(5px, 0.8vh, 12px)',
              background: i === posicao ? 'var(--tv-verde)' : 'var(--tv-fraco)',
              boxShadow: i === posicao ? '0 0 8px var(--tv-verde-brilho)' : 'none',
            }}
          />
        ))}
      </ol>
      <p className="tv-mono shrink-0 leading-none tracking-[0.25em]" style={{ fontSize: MEDIDA.cromo, color: 'var(--tv-suave)' }}>
        {posicao + 1}/{total}
      </p>
    </footer>
  )
}
