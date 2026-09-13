'use client'

// AS PEÇAS COMUNS DOS PAINÉIS DA PAREDE — régua de tamanhos, formatos, cartão,
// moldura e o aviso de "não consegui ler". Cada painel mora no seu arquivo ao
// lado; `index.ts` é a porta de entrada.
//
// 🔴 NÃO USA `src/components/ui.tsx`. Aqueles componentes são do painel claro
// (fundo #f2f4f3, texto de 11 a 14px). Reusar aqui daria texto de 11px numa TV
// do outro lado do galpão.
//
// 🔴 `import type` do pacote, nunca import de valor: `payload.ts` é server-only
// e arrastá-lo para o client explode o build.
//
// CORES: só os tokens `--tv-*` de `layout.tsx`, com o contraste MEDIDO lá
// (texto 16,76:1 · suave 8,80:1 · verde 8,99:1 · ouro 12,31:1 · perigo 7,38:1,
// todos sobre o cartão, que é a superfície mais clara). `--tv-fraco` (4,41:1)
// nunca é cor de texto.

import type { CSSProperties, ReactNode } from 'react'
import { PAINEIS_TV, type ChavePainelTv } from '@/domain/painel-tv'

/** De quanto em quanto tempo a parede lê de novo. Aparece escrito na tela de "não consegui ler". */
export const MINUTOS_ENTRE_LEITURAS = 3

/**
 * A régua de tamanhos da parede. Tudo em `clamp(piso, min(Xvh, Yvw), teto)`: a
 * TV pode ser 16:9, 16:10 ou estar rodando o navegador numa resolução estranha,
 * e o `min` entre altura e largura impede que a medida folgada estoure a outra.
 *
 * O piso é 14px em tudo que se lê (regra dos 11px do DESIGN.md, promovida a 14
 * para quem está longe).
 */
/** As medidas que podem precisar encolher para um número não ser cortado (`tamanhoQueCabe`). */
export const ESCALA = {
  principal: { piso: 40, vh: 19, vw: 10, teto: 300 },
  cartao: { piso: 32, vh: 12, vw: 5.6, teto: 200 },
  linha: { piso: 20, vh: 5.2, vw: 3, teto: 90 },
  apoio: { piso: 18, vh: 3, vw: 2.1, teto: 48 },
} as const satisfies Record<string, Escala>

export const MEDIDA = {
  /** Rótulo em caixa alta com tracking largo — o do plano, literal. */
  rotulo: 'clamp(14px, min(1.6vh, 1.2vw), 22px)',
  /** Número de um cartão que divide a linha com outros — o do plano, literal. */
  destaque: 'clamp(28px, min(8.4vh, 4.9vw), 150px)',
  /**
   * O número que é o assunto da tela inteira. Existe porque a parede mostra UM
   * painel por vez: o `destaque` (90px em 1080p) foi medido para seis blocos
   * dividindo a tela; sozinho num cartão de 1.800px ele fica perdido.
   */
  principal: clampDe(ESCALA.principal),
  /**
   * Número de um cartão que divide a linha com mais dois (produção). O
   * `destaque` deixava metade do cartão vazio em 1080p; este cabe "123.457 m²"
   * num terço da tela sem cortar (medido no navegador, 13/09/2026).
   */
  cartao: clampDe(ESCALA.cartao),
  /**
   * Número de uma LINHA de lista, onde até seis linhas dividem a altura de um
   * cartão (funil, estoque). O `destaque` (90px em 1080p) não cabe seis vezes
   * na altura útil com o respiro entre elas; este dá ~56px, lido de longe.
   */
  linha: clampDe(ESCALA.linha),
  /** Hora do cabeçalho — é o que diz, de longe, que a tela está viva. */
  relogio: 'clamp(28px, min(6.4vh, 4.6vw), 110px)',
  /** Nome do painel no topo esquerdo. */
  titulo: 'clamp(22px, min(4.2vh, 3vw), 72px)',
  /** Texto de apoio que precisa ser LIDO: meta, frase, nome da máquina. */
  apoio: clampDe(ESCALA.apoio),
  espaco: 'clamp(10px, 1.6vh, 26px)',
  respiro: 'clamp(14px, 2.6vh, 44px)',
} as const

const FUSO = 'America/Sao_Paulo'

/** Uma medida da régua em números, para poder ser encolhida (ver `tamanhoQueCabe`). */
export interface Escala {
  piso: number
  vh: number
  vw: number
  teto: number
}

const PISO_LEGIVEL = 14

function clampDe(e: Escala): string {
  return `clamp(${e.piso}px, min(${e.vh}vh, ${e.vw}vw), ${e.teto}px)`
}

/**
 * O tamanho de um NÚMERO que não pode ser cortado: até `folga` caracteres usa a
 * escala cheia; passando disso, encolhe na proporção do comprimento.
 *
 * 🔴 NÚMERO NUNCA É CORTADO. Com `truncate` ou `overflow-hidden`, "R$ 1.234.5…"
 * a 6 metros é "um milhão e pouco" ou "mil e pouco", dependendo de onde corta —
 * um valor cortado se lê como OUTRO valor (`DESIGN.md`, Metric). Encolher por
 * comprimento em vez de medir o DOM: funciona no primeiro render do servidor e
 * em navegador de TV velho, sem container query nem `ResizeObserver`.
 *
 * O piso nunca desce de 14px (a régua da parede).
 */
export function tamanhoQueCabe(escala: Escala, texto: string, folga: number): string {
  const k = Math.min(1, folga / Math.max(1, texto.length))
  if (k === 1) return clampDe(escala)
  const r = (n: number) => Math.round(n * k * 100) / 100
  return clampDe({ piso: Math.max(PISO_LEGIVEL, r(escala.piso)), vh: r(escala.vh), vw: r(escala.vw), teto: Math.max(PISO_LEGIVEL, r(escala.teto)) })
}

export const moeda = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
export const inteiro = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 0 })
export const percentual = (n: number) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`

function rotuloDoPainel(chave: ChavePainelTv): string {
  return PAINEIS_TV.find((p) => p.chave === chave)?.rotulo ?? chave
}

// ─── Peças ──────────────────────────────────────────────────────────────────

export function Rotulo({ children, cor = 'var(--tv-suave)' }: { children: ReactNode; cor?: string }) {
  return (
    <p className="shrink-0 font-bold uppercase leading-tight tracking-[0.25em]" style={{ fontSize: MEDIDA.rotulo, color: cor }}>
      {children}
    </p>
  )
}

/**
 * Cartão da parede: fio de 1px e um fio de luz verde no topo.
 *
 * 🔴 BORDA FINA OU SOMBRA LARGA, NUNCA AS DUAS (`DESIGN.md:284`) — aqui é a
 * borda. E o `min-h-0`: item de flex/grid nasce com `min-height:auto` e se recusa
 * a encolher abaixo do conteúdo; sem ele o número grande empurra o rodapé da
 * parede para fora da tela.
 */
export function Cartao({ children, className = '', style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  return (
    <div
      className={`relative flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border ${className}`}
      style={{ borderColor: 'var(--tv-fio)', background: 'var(--tv-card)', padding: MEDIDA.respiro, gap: MEDIDA.espaco, ...style }}
    >
      {/* Fio de luz: marca o cartão sem pintar fundo colorido, que comeria o
          contraste do número. */}
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 h-px"
        style={{ background: 'linear-gradient(90deg, var(--tv-verde), transparent 70%)' }}
      />
      {children}
    </div>
  )
}

/** Moldura comum de todo painel: o nome dele no topo esquerdo e a área útil embaixo. */
export function MolduraPainel({ chave, children }: { chave: ChavePainelTv; children: ReactNode }) {
  return (
    <section className="flex h-full min-h-0 flex-col" style={{ gap: MEDIDA.espaco }}>
      <h2
        className="shrink-0 font-extrabold uppercase leading-none tracking-[0.06em]"
        style={{ fontSize: MEDIDA.titulo, color: 'var(--tv-texto)' }}
      >
        {rotuloDoPainel(chave)}
      </h2>
      <div className="min-h-0 flex-1">{children}</div>
    </section>
  )
}

/**
 * Painel ligado cujo pacote não chegou. Diz que NÃO LEU — nunca desenha zero.
 * Zero é afirmação ("não vendemos nada"), e a fábrica decide em cima dela.
 */
export function SemLeitura({ chave }: { chave: ChavePainelTv }) {
  return (
    <MolduraPainel chave={chave}>
      <Cartao className="h-full items-start justify-center">
        <p className="font-extrabold leading-tight" style={{ fontSize: MEDIDA.destaque, color: 'var(--tv-texto)' }}>
          Não consegui ler este painel agora.
        </p>
        <p className="font-medium leading-snug" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-suave)' }}>
          A parede tenta de novo a cada {MINUTOS_ENTRE_LEITURAS} minutos.
        </p>
      </Cartao>
    </MolduraPainel>
  )
}

/** Um número grande com rótulo em cima e apoio embaixo — o cartão de terço de tela. */
export function Numero({
  rotulo,
  valor,
  unidade,
  apoio,
  cor = 'var(--tv-texto)',
}: {
  rotulo: string
  valor: string
  unidade?: string
  apoio: string
  cor?: string
}) {
  return (
    <Cartao>
      <Rotulo>{rotulo}</Rotulo>
      <div className="flex min-h-0 flex-1 flex-col justify-center" style={{ gap: 'clamp(4px, 0.8vh, 12px)' }}>
        <p className="whitespace-nowrap font-extrabold leading-none tracking-[-0.02em]" style={{ fontSize: MEDIDA.cartao, color: cor }}>
          {valor}
          {unidade && (
            <span className="font-bold tracking-normal" style={{ fontSize: MEDIDA.apoio, marginLeft: '0.3em' }}>
              {unidade}
            </span>
          )}
        </p>
        <p className="font-medium leading-snug" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-suave)' }}>
          {apoio}
        </p>
      </div>
    </Cartao>
  )
}

/** Horário `HH:MM` em São Paulo — a TV pode estar com o fuso errado de fábrica. */
export function horaSP(data: Date): string {
  return data.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: FUSO })
}

/** "sábado, 13 de setembro" em São Paulo. */
export function dataPorExtensoSP(data: Date): string {
  return data.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: FUSO })
}
