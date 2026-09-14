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

/** Uma medida da régua em números, para poder ser encolhida (ver `tamanhoQueCabe`). */
export interface Escala {
  piso: number
  vh: number
  vw: number
  teto: number
}

/** O piso de tudo que se lê na parede (a Regra dos 11px do DESIGN.md, promovida a 14 para quem está longe). */
const PISO_LEGIVEL = 14

function clampDe(e: Escala): string {
  return `clamp(${e.piso}px, min(${e.vh}vh, ${e.vw}vw), ${e.teto}px)`
}

/** As medidas que podem precisar encolher para não cortar o que mostram (`tamanhoQueCabe`). */
export const ESCALA = {
  principal: { piso: 40, vh: 19, vw: 10, teto: 300 },
  cartao: { piso: 32, vh: 12, vw: 5.6, teto: 200 },
  linha: { piso: 20, vh: 5.2, vw: 3, teto: 90 },
  apoio: { piso: 18, vh: 3, vw: 2.1, teto: 48 },
  alarme: { piso: 22, vh: 4.1, vw: 2.9, teto: 72 },
} as const satisfies Record<string, Escala>

/**
 * A régua de tamanhos da parede. Tudo em `clamp(piso, min(Xvh, Yvw), teto)`: a
 * TV pode ser 16:9, 16:10 ou estar rodando o navegador numa resolução estranha,
 * e o `min` entre altura e largura impede que a medida folgada estoure a outra.
 *
 * Os valores entre parênteses são os de 1920x1080, calculados.
 */
export const MEDIDA = {
  /**
   * Cromo que ninguém precisa ler de longe: a data do cabeçalho e o "2/6" da
   * rotação (17px). 🔴 NÃO é rótulo de cartão — a crítica de 13/09 mediu os
   * rótulos neste tamanho e eles somem a 6 metros.
   */
  cromo: 'clamp(14px, min(1.6vh, 1.2vw), 22px)',
  /**
   * Rótulo de cartão — o que diz o que o número é (43px). Peso 800, tracking
   * curto e cor de texto cheia: a 6 m, tracking de 0.25em em 17px virava
   * pontilhado, e o operador tinha de decorar a posição de cada número.
   */
  rotulo: 'clamp(24px, min(4vh, 2.8vw), 64px)',
  /** Número de um cartão que divide a linha com outros (91px). */
  destaque: 'clamp(28px, min(8.4vh, 4.9vw), 150px)',
  /**
   * O número que é o assunto da tela inteira (192px). Existe porque a parede
   * mostra UM painel por vez: o `destaque` foi medido para seis blocos
   * dividindo a tela; sozinho num cartão de 1.800px ele fica perdido.
   */
  principal: clampDe(ESCALA.principal),
  /**
   * Número de um cartão que divide a linha com mais dois (107px). O `destaque`
   * deixava metade do cartão vazio em 1080p; este cabe "123.457 m²" num terço
   * da tela sem cortar (medido no navegador, 13/09/2026).
   */
  cartao: clampDe(ESCALA.cartao),
  /**
   * Número de uma LINHA de lista (56px), onde até sete linhas dividem a altura
   * de um cartão (funil, estoque). É também o tamanho das frases de estado vazio
   * e do fato da meta: palavra nunca pesa mais que o número da mesma tela.
   */
  linha: clampDe(ESCALA.linha),
  /** Hora do cabeçalho (48px) — diz que a tela está viva, sem competir com o título. */
  relogio: 'clamp(24px, min(4.45vh, 2.6vw), 80px)',
  /** Nome do painel (68px) — é ele que diz, de longe, em que tela a parede está. */
  titulo: 'clamp(28px, min(6.3vh, 3.6vw), 120px)',
  /** Texto de apoio que precisa ser LIDO: meta, nome da máquina, unidade (32px). */
  apoio: clampDe(ESCALA.apoio),
  /** Faixa de alarme, faixa de dado parado e etiqueta de dado atrasado (44px). */
  alarme: clampDe(ESCALA.alarme),
  espaco: 'clamp(10px, 1.6vh, 26px)',
  respiro: 'clamp(14px, 2.6vh, 44px)',
  /**
   * Respiro de cima e de baixo da parede (54px). 🔴 ≥ 5vh: TV em modo "overscan"
   * corta até 5% de cada borda, e o relógio e a faixa de alarme moram justo nas
   * bordas.
   */
  margemVertical: 'clamp(14px, 5vh, 96px)',
} as const

/**
 * O tamanho de um NÚMERO (ou frase de alarme) que não pode ser cortado: até
 * `folga` caracteres usa a escala cheia; passando disso, encolhe na proporção do
 * comprimento.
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

const FUSO = 'America/Sao_Paulo'

export const moeda = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
export const inteiro = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 0 })
export const percentual = (n: number) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`

/**
 * Ouro só quando há resultado. 🔴 "0 m²" em ouro, a 6 metros, lia como
 * conquista — o ouro é selo (Regra do Ouro Raro, `DESIGN.md`), e selo de zero
 * não é selo de nada.
 */
export const corDoResultado = (valor: number) => (valor > 0 ? 'var(--tv-ouro)' : 'var(--tv-texto)')

function rotuloDoPainel(chave: ChavePainelTv): string {
  return PAINEIS_TV.find((p) => p.chave === chave)?.rotulo ?? chave
}

// ─── Peças ──────────────────────────────────────────────────────────────────

/** O que o número é. Frase em caixa normal: a 43px, caixa alta com tracking largo gritava mais que o número. */
export function Rotulo({ children }: { children: ReactNode }) {
  return (
    <p className="shrink-0 font-extrabold leading-[1.15] tracking-[0.04em]" style={{ fontSize: MEDIDA.rotulo, color: 'var(--tv-texto)' }}>
      {children}
    </p>
  )
}

/**
 * Frase de estado vazio ("Nada vencido", "Nenhuma prevista para hoje").
 *
 * 🔴 NO TAMANHO DE UMA LINHA DE LISTA (56px), nunca do número. Em 91px verde,
 * "Nenhuma máquina parada" era a coisa mais gritante da tela de produção — maior
 * que as ordens rodando. Verde para estado bom; `--tv-suave` para neutro.
 */
export function FraseDeEstado({ children, bom }: { children: ReactNode; bom: boolean }) {
  return (
    <p
      className="flex min-h-0 flex-1 items-center font-extrabold leading-tight"
      style={{ fontSize: MEDIDA.linha, color: bom ? 'var(--tv-verde)' : 'var(--tv-suave)' }}
    >
      {children}
    </p>
  )
}

/**
 * Cartão da parede: fio de 1px e um fio de luz verde no topo.
 *
 * 🔴 BORDA FINA OU SOMBRA LARGA, NUNCA AS DUAS (`DESIGN.md:284`) — aqui é a
 * borda. E o `min-h-0`: item de flex/grid nasce com `min-height:auto` e se recusa
 * a encolher abaixo do conteúdo; sem ele o número grande empurra a faixa de
 * alarme para fora da tela.
 */
export function Cartao({ children, className = '', style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  return (
    <div
      className={`relative flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border ${className}`}
      style={{ borderColor: 'var(--tv-fio)', background: 'var(--tv-card)', padding: MEDIDA.respiro, gap: MEDIDA.espaco, ...style }}
    >
      {/* Fio de luz: marca o cartão sem pintar fundo colorido, que comeria o
          contraste do número. Pedido do cliente, herdado da parede do RastreIA. */}
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 h-px"
        style={{ background: 'linear-gradient(90deg, var(--tv-verde), transparent 70%)' }}
      />
      {children}
    </div>
  )
}

/**
 * Moldura comum de todo painel: o nome dele no topo esquerdo, com a régua de
 * cota embaixo, e a área útil.
 *
 * A RÉGUA DE COTA é o gesto assinatura do Toledo (`DESIGN.md`, `PageHeader` em
 * `ui.tsx`): 36×2px a 4px de um título de 20px. Aqui ela escala com o título em
 * `em` (1.8em × 0.1em a 0.2em), para manter a proporção de desenho técnico em
 * qualquer TV. Verde sobre o fundo: 9,91:1 — é traço, não texto.
 */
export function MolduraPainel({ chave, children }: { chave: ChavePainelTv; children: ReactNode }) {
  return (
    <section className="flex h-full min-h-0 flex-col" style={{ gap: MEDIDA.espaco }}>
      <div className="shrink-0" style={{ fontSize: MEDIDA.titulo }}>
        <h2 className="font-extrabold uppercase leading-none tracking-[0.06em]" style={{ color: 'var(--tv-texto)' }}>
          {rotuloDoPainel(chave)}
        </h2>
        <div aria-hidden className="rounded-full" style={{ width: '1.8em', height: '0.1em', marginTop: '0.2em', background: 'var(--tv-verde)' }} />
      </div>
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

/**
 * Barra parada, do tamanho de um item contra o maior da lista. A trilha aparece
 * mesmo vazia: item sem nada continua com o lugar dele (funil, ranking da visão
 * geral). Sem animação — a única coisa que se mexe na parede é a barra da rotação.
 */
export function Barra({ fracao, altura = 'clamp(14px, 3vh, 48px)' }: { fracao: number; altura?: string }) {
  const largura = Number.isFinite(fracao) ? Math.min(100, Math.max(0, fracao * 100)) : 0
  return (
    <div role="presentation" className="w-full overflow-hidden rounded-full" style={{ height: altura, background: 'var(--tv-fio)' }}>
      <div className="h-full rounded-full" style={{ width: `${largura}%`, background: 'var(--tv-verde)' }} />
    </div>
  )
}

/** Até quantos caracteres o número de cartão fica no tamanho cheio: "1.234.567" (9) mais a unidade não cabe no terço de tela de 1080p (539px úteis). */
const FOLGA_NUMERO_CARTAO = 8

/** Um número grande com o rótulo em cima e, se somar informação, o apoio embaixo — o cartão de terço de tela. */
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
  /** Só quando diz algo que o rótulo não diz — rótulo e apoio repetindo a ideia é ruído a 6 m. */
  apoio?: string
  cor?: string
}) {
  return (
    <Cartao>
      <Rotulo>{rotulo}</Rotulo>
      <div className="flex min-h-0 flex-1 flex-col justify-center" style={{ gap: 'clamp(4px, 0.8vh, 12px)' }}>
        <p
          className="whitespace-nowrap font-extrabold leading-none tracking-[-0.02em]"
          style={{ fontSize: tamanhoQueCabe(ESCALA.cartao, valor, FOLGA_NUMERO_CARTAO), color: cor }}
        >
          {valor}
          {unidade && (
            <span className="font-bold tracking-normal" style={{ fontSize: MEDIDA.apoio, marginLeft: '0.3em' }}>
              {unidade}
            </span>
          )}
        </p>
        {apoio && (
          <p className="font-medium leading-snug" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-suave)' }}>
            {apoio}
          </p>
        )}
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
