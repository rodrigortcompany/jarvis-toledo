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
// (texto 18,62:1 · suave 9,41:1 · verde 12,55:1 · ouro 13,68:1 · perigo 8,21:1,
// todos sobre o cartão, que é a superfície mais clara). `--tv-fraco` (3,83:1)
// nunca é cor de texto.
//
// PELE (14/09/2026): a da parede do RastreIA em verde neon — número em Bebas
// Neue com brilho (`tv-num` + `brilho`), rótulo em JetBrains Mono caixa-alta
// (`tv-mono`), cartão de canto reto com fio de luz. Ver o topo de `layout.tsx`.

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
  destaque: { piso: 28, vh: 8.4, vw: 4.9, teto: 150 },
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
   * Cromo mono caixa-alta: a linha de status ("● AO VIVO | TELA 1 DE 4 | LIDO
   * 00:11"), a data e o "1/4" da trilha (~18px). É a linha de cima da parede do
   * RastreIA, um pouco maior: aqui a TV fica mais longe.
   */
  cromo: 'clamp(12px, min(1.7vh, 1.2vw), 28px)',
  /**
   * Rótulo de cartão em JetBrains Mono caixa-alta espaçada (~26px), em
   * `--tv-suave` — a assinatura da parede do RastreIA, que usa 18px numa TV de
   * escritório. 🔴 Não desce disso: a crítica de 13/09 mediu rótulo de 17px e
   * ele some a 6 metros.
   */
  rotulo: 'clamp(15px, min(2.4vh, 1.7vw), 42px)',
  /** Número de um cartão que divide a linha com outros (91px). */
  destaque: clampDe(ESCALA.destaque),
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
  /** Hora do cabeçalho em mono fino (48px) — como o relógio do RastreIA, sem competir com o título. */
  relogio: 'clamp(24px, min(4.45vh, 2.6vw), 80px)',
  /** Nome da tela em Bebas Neue ao lado da logo (71px) — é ele que diz, de longe, em que tela a parede está. */
  titulo: 'clamp(30px, min(6.6vh, 3.9vw), 130px)',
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
 * Neon só quando há número. Como na parede do RastreIA, o número principal de
 * cada cartão brilha em verde — mas 🔴 ZERO SAI EM BRANCO, SEM HALO: "0 m²"
 * brilhando, a 6 metros, lia como conquista, e um cartão zerado aceso chama o
 * olho para o que não aconteceu.
 */
export const corDoResultado = (valor: number) => (valor > 0 ? 'var(--tv-verde)' : 'var(--tv-texto)')

const HALOS: Record<string, string> = {
  'var(--tv-verde)': '0 0 0.35em var(--tv-verde-brilho)',
  'var(--tv-ouro)': '0 0 0.35em var(--tv-ouro-brilho)',
  'var(--tv-perigo)': '0 0 0.35em var(--tv-perigo-brilho)',
}

/**
 * O halo do neon para uma cor da parede — `text-shadow`, como os números do
 * RastreIA. Branco e suave não brilham: o brilho é o que separa número que
 * importa (resultado, alarme) do resto.
 */
export const brilho = (cor: string): string => HALOS[cor] ?? 'none'

function rotuloDoPainel(chave: ChavePainelTv): string {
  return PAINEIS_TV.find((p) => p.chave === chave)?.rotulo ?? chave
}

// ─── Peças ──────────────────────────────────────────────────────────────────

/** O que o número é: JetBrains Mono caixa-alta espaçada, em `--tv-suave` — o rótulo da parede do RastreIA. */
export function Rotulo({ children }: { children: ReactNode }) {
  return (
    <p className="tv-mono shrink-0 font-medium uppercase leading-[1.2] tracking-[0.18em]" style={{ fontSize: MEDIDA.rotulo, color: 'var(--tv-suave)' }}>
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
      style={{ fontSize: MEDIDA.linha, color: bom ? 'var(--tv-verde)' : 'var(--tv-suave)', textShadow: bom ? brilho('var(--tv-verde)') : 'none' }}
    >
      {children}
    </p>
  )
}

/**
 * Cartão da parede: canto reto, fio de 1px esverdeado e um fio de luz verde no
 * topo — o bloco da parede do RastreIA.
 *
 * E o `min-h-0`: item de flex/grid nasce com `min-height:auto` e se recusa a
 * encolher abaixo do conteúdo; sem ele o número grande empurra a faixa de
 * alarme para fora da tela.
 */
export function Cartao({ children, className = '', style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  return (
    <div
      className={`relative flex min-h-0 min-w-0 flex-col overflow-hidden border ${className}`}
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
 * Moldura comum de todo painel: a área útil, com o nome do painel para leitor
 * de tela.
 *
 * O nome VISÍVEL mora no cabeçalho, em Bebas ao lado da logo (`CabecalhoTv`),
 * como o nome da carteira na parede do RastreIA — um título a mais aqui roubaria
 * ~90px de altura dos cartões.
 */
export function MolduraPainel({ chave, children }: { chave: ChavePainelTv; children: ReactNode }) {
  return (
    <section className="flex h-full min-h-0 flex-col" aria-label={rotuloDoPainel(chave)}>
      <h2 className="sr-only">{rotuloDoPainel(chave)}</h2>
      <div className="min-h-0 flex-1">{children}</div>
    </section>
  )
}

/** O nome do painel no catálogo — o cabeçalho usa o mesmo. */
export function nomeDoPainel(chave: ChavePainelTv): string {
  return rotuloDoPainel(chave)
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
 * Barra parada, do tamanho de um item contra o maior da lista, em verde neon com
 * halo — a barra de canal da parede do RastreIA, mais grossa para 6 metros. A
 * trilha aparece mesmo vazia: item sem nada continua com o lugar dele (funil,
 * ranking da visão geral). Sem animação.
 *
 * Sem `overflow-hidden` na trilha: ele cortaria o halo do preenchimento.
 */
export function Barra({ fracao, altura = 'clamp(8px, 1.4vh, 24px)' }: { fracao: number; altura?: string }) {
  const largura = Number.isFinite(fracao) ? Math.min(100, Math.max(0, fracao * 100)) : 0
  return (
    <div role="presentation" className="w-full" style={{ height: altura, background: 'rgba(255, 255, 255, 0.07)' }}>
      {largura > 0 && (
        <div className="h-full" style={{ width: `${largura}%`, background: 'var(--tv-verde)', boxShadow: '0 0 12px var(--tv-verde-brilho)' }} />
      )}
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
          className="tv-num whitespace-nowrap leading-none"
          style={{ fontSize: tamanhoQueCabe(ESCALA.cartao, valor, FOLGA_NUMERO_CARTAO), color: cor, textShadow: brilho(cor) }}
        >
          {valor}
          {/* Unidade em mono minúscula, fora do Bebas: Bebas só tem maiúscula, e
              "44 M" leria como 44 milhões. */}
          {unidade && (
            <span className="tv-mono font-medium tracking-normal" style={{ fontSize: MEDIDA.apoio, marginLeft: '0.3em', textShadow: 'none' }}>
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
