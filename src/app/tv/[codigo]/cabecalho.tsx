'use client'

// O CABEÇALHO DA PAREDE — logo, aviso de dado velho, trilha da rotação, data e
// relógio. É cromo: diz onde e quando, sem competir com o número.
//
// Mora fora de `parede.tsx` porque a tela de "não abriu" (`nao-encontrado-tv.tsx`)
// usa o MESMO cabeçalho: com logo e relógio, a TV parada nessa tela ainda diz
// que está viva e de quem é — antes era uma frase solta num fundo preto.

import { useEffect, useState, type ReactNode } from 'react'
import { MEDIDA, dataPorExtensoSP, horaSP } from '@/app/tv/[codigo]/paineis'

/** O relógio mostra minutos; 30s é o bastante para ele nunca ficar um minuto inteiro atrasado. */
export const RELOGIO_MS = 30_000

/** Altura da etiqueta de 44px com borda — o cabeçalho a reserva sempre, para não pular quando ela aparece. */
const PADDING_ETIQUETA = 'clamp(4px, 0.7vh, 12px)'
const ALTURA_ETIQUETA = `calc(${MEDIDA.alarme} + 2 * ${PADDING_ETIQUETA} + 4px)`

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

/**
 * Etiqueta de estado do dado, no lugar onde antes ficava "Lido às".
 *
 * 🔴 44px, BRANCA, com borda: o aviso de atraso era texto de 17px que só mudava
 * de cor (para ouro) — invisível a 6 m e, pior, com a cor do resultado do mês.
 * Branco no fundo: 18,46:1. A borda (`--tv-suave`, 9,35:1) é traço, não texto.
 */
export function EtiquetaDoDado({ children }: { children: ReactNode }) {
  return (
    <p
      className="shrink-0 whitespace-nowrap rounded-md border-2 font-extrabold uppercase leading-none"
      style={{ fontSize: MEDIDA.alarme, color: 'var(--tv-texto)', borderColor: 'var(--tv-suave)', padding: `${PADDING_ETIQUETA} 0.45em` }}
    >
      {children}
    </p>
  )
}

export function CabecalhoTv({
  empresa,
  agora,
  aviso,
  trilha,
  rotacao,
}: {
  empresa: string
  agora: Date | null
  /** Etiqueta de dado atrasado — ausente quando o dado é fresco. */
  aviso?: ReactNode
  /** Onde a parede está no ciclo (pontos e "2/6"). */
  trilha?: ReactNode
  /** Quanto da tela atual já passou, de 0 a 1; `animar` liga a transição (desligada na volta ao zero). */
  rotacao?: { fracao: number; animar: boolean }
}) {
  return (
    <header className="tv-cabecalho relative shrink-0" style={{ paddingBottom: MEDIDA.espaco }}>
      <div className="flex items-center justify-between" style={{ minHeight: ALTURA_ETIQUETA, gap: MEDIDA.respiro }}>
        <div className="flex min-w-0 items-center" style={{ gap: MEDIDA.respiro }}>
          {/* A logo branca é a mesma que a sidebar escura usa: a do login é
              verde-escura e some sobre o grafite. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/toledo-logo-branca.png" alt={empresa} className="block shrink-0" style={{ height: 'clamp(28px, 5.4vh, 96px)', width: 'auto' }} />
          {aviso}
        </div>
        <div className="flex shrink-0 items-center" style={{ gap: MEDIDA.respiro }}>
          {trilha}
          {/* Data e hora na MESMA linha: o relógio de 48px deixa de ser o maior
              texto do cabeçalho (o título do painel, 68px, é quem diz em que tela
              se está), e a linha única devolve altura para os painéis. */}
          <p className="flex items-baseline leading-none" style={{ gap: '0.8em' }}>
            <span className="font-bold uppercase tracking-[0.2em]" style={{ fontSize: MEDIDA.cromo, color: 'var(--tv-suave)', minWidth: '1em' }}>
              {agora ? dataPorExtensoSP(agora) : ''}
            </span>
            <span className="font-extrabold" style={{ fontSize: MEDIDA.relogio, color: 'var(--tv-texto)' }}>
              {agora ? horaSP(agora) : '--:--'}
            </span>
          </p>
        </div>
      </div>

      {/* A BORDA INFERIOR DO CABEÇALHO É A BARRA DA ROTAÇÃO.
          🔴 Era uma barra verde grossa no rodapé — idêntica à barra da META, e
          quem passava lia "progresso do mês" no que era só "falta pouco para
          virar a tela". Agora é cromo: 3px, `--tv-fraco` sobre o fio.
          🔴 Anima `transform: scaleX`, não `width` (achado `layout-transition`
          do detector: animar largura refaz o layout a cada quadro, numa TV de
          processador fraco). É a ÚNICA animação contínua da parede, parada para
          quem pede menos movimento. */}
      <div aria-hidden className="absolute inset-x-0 bottom-0 overflow-hidden" style={{ height: '3px', background: 'var(--tv-fio)' }}>
        {rotacao && (
          <div
            className={`h-full w-full origin-left ${rotacao.animar ? 'transition-transform duration-1000 ease-linear motion-reduce:transition-none' : ''}`}
            style={{ transform: `scaleX(${Math.min(1, Math.max(0, rotacao.fracao))})`, background: 'var(--tv-fraco)' }}
          />
        )}
      </div>
    </header>
  )
}
