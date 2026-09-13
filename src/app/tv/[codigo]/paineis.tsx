'use client'

// OS PAINÉIS DA PAREDE — um por tela, lidos a 6 metros por quem passa na fábrica.
//
// 🔴 NÃO USA `src/components/ui.tsx`. Aqueles componentes são do painel claro
// (fundo #f2f4f3, texto de 11 a 14px). Reusar aqui daria texto de 11px numa TV
// do outro lado do galpão.
//
// 🔴 `import type` do pacote, nunca import de valor: `payload.ts` é server-only
// e arrastá-lo para o client explode o build.

import type { CSSProperties, ReactNode } from 'react'
import type { DadosTv } from '@/app/api/tv/[codigo]/payload'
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
  principal: 'clamp(40px, min(19vh, 10vw), 300px)',
  /**
   * Número de um cartão que divide a linha com mais dois (produção). O
   * `destaque` deixava metade do cartão vazio em 1080p; este cabe "123.457 m²"
   * num terço da tela sem cortar (medido no navegador, 13/09/2026).
   */
  cartao: 'clamp(32px, min(12vh, 5.6vw), 200px)',
  /** Hora do cabeçalho — é o que diz, de longe, que a tela está viva. */
  relogio: 'clamp(28px, min(6.4vh, 4.6vw), 110px)',
  /** Nome do painel no topo esquerdo. */
  titulo: 'clamp(22px, min(4.2vh, 3vw), 72px)',
  /** Texto de apoio que precisa ser LIDO: meta, frase, nome da máquina. */
  apoio: 'clamp(18px, min(3vh, 2.1vw), 48px)',
  espaco: 'clamp(10px, 1.6vh, 26px)',
  respiro: 'clamp(14px, 2.6vh, 44px)',
} as const

const FUSO = 'America/Sao_Paulo'

const moeda = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
const inteiro = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 0 })
const percentual = (n: number) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`

function rotuloDoPainel(chave: ChavePainelTv): string {
  return PAINEIS_TV.find((p) => p.chave === chave)?.rotulo ?? chave
}

// ─── Peças ──────────────────────────────────────────────────────────────────

function Rotulo({ children, cor = 'var(--tv-suave)' }: { children: ReactNode; cor?: string }) {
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
function Cartao({ children, className = '', style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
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

// ─── Vendas do mês ──────────────────────────────────────────────────────────

/**
 * Vendido no mês contra a meta do time.
 *
 * 🔴 SEM META, NADA DE PERCENTUAL. `progressoMeta` devolve `percentual: 0` quando
 * não há meta; o pacote já troca isso por `null`, e aqui o `null` vira a frase
 * "sem meta cadastrada" — "0%" na parede leria como time que não vendeu nada.
 *
 * Ouro Raro (`DESIGN.md:200`): o ouro é do número que é o assunto da tela — o
 * vendido — e de nenhum outro elemento dela.
 */
export function PainelVendasMes({ d }: { d: NonNullable<DadosTv['vendasMes']> }) {
  const temMeta = d.meta != null && d.percentual != null
  return (
    <MolduraPainel chave="VENDAS_MES">
      {/* Um cartão só: o nome do painel já diz "vendas do mês", e um rótulo
          repetindo isso em cima do número era ruído a 6 metros. */}
      <Cartao className="h-full">
        <div className="flex min-h-0 flex-1 flex-col justify-center" style={{ gap: MEDIDA.espaco }}>
          <p
            className="whitespace-nowrap font-extrabold leading-[0.9] tracking-[-0.02em]"
            style={{ fontSize: MEDIDA.principal, color: 'var(--tv-ouro)' }}
          >
            {moeda(d.realizado)}
          </p>
          {temMeta ? (
            <p className="font-medium leading-snug" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-suave)' }}>
              vendido no mês · meta do time <strong className="font-extrabold" style={{ color: 'var(--tv-texto)' }}>{moeda(d.meta ?? 0)}</strong>
            </p>
          ) : (
            <p className="font-medium leading-snug" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-suave)' }}>
              vendido no mês ·{' '}
              <strong className="font-extrabold" style={{ color: 'var(--tv-texto)' }}>
                sem meta cadastrada
              </strong>
            </p>
          )}
        </div>

        {temMeta && (
          <div className="flex shrink-0 flex-col" style={{ gap: MEDIDA.espaco }}>
            <div className="flex min-w-0 items-end justify-between" style={{ gap: MEDIDA.respiro }}>
              <p className="shrink-0 whitespace-nowrap leading-none">
                <span className="font-extrabold" style={{ fontSize: MEDIDA.destaque, color: 'var(--tv-texto)' }}>
                  {percentual(d.percentual ?? 0)}
                </span>
                <span className="font-bold" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-suave)', marginLeft: '0.4em' }}>
                  da meta
                </span>
              </p>
              {/* A frase de `fraseTime` já diz se o time está no ritmo; a cor só
                  repete a mesma coisa para quem está longe demais para ler. */}
              <p
                className="min-w-0 text-right font-extrabold leading-tight"
                style={{ fontSize: MEDIDA.apoio, color: d.noRitmo ? 'var(--tv-verde)' : 'var(--tv-texto)' }}
              >
                {d.frase || (d.noRitmo ? 'No ritmo do mês' : 'Abaixo do ritmo do mês')}
              </p>
            </div>
            <Barra percentual={d.percentual ?? 0} />
          </div>
        )}
      </Cartao>
    </MolduraPainel>
  )
}

/** Barra da meta. Parada: a única coisa que se mexe na parede é a barra da rotação. */
function Barra({ percentual: valor }: { percentual: number }) {
  const largura = Math.min(100, Math.max(0, valor))
  return (
    <div
      role="presentation"
      className="w-full shrink-0 overflow-hidden rounded-full"
      style={{ height: 'clamp(10px, 1.5vh, 26px)', background: 'var(--tv-fio)' }}
    >
      <div className="h-full rounded-full" style={{ width: `${largura}%`, background: 'var(--tv-verde)' }} />
    </div>
  )
}

// ─── Produção ───────────────────────────────────────────────────────────────

/** Quantos nomes de máquina cabem numa linha lida de longe antes de virar "+N". */
const MAX_MAQUINAS_LISTADAS = 8

/**
 * Em produção e na fila são FOTO de agora; o m² é do mês. Os rótulos dizem
 * isso na tela — número sem período é número que alguém vai comparar errado.
 */
export function PainelProducao({ d }: { d: NonNullable<DadosTv['producao']> }) {
  const paradas = d.maquinas.filter((m) => !m.operando)
  const listadas = paradas.slice(0, MAX_MAQUINAS_LISTADAS)
  // O que passa do limite ainda é contado: a parede não pode esconder máquina parada.
  const resto = Math.max(0, d.maquinasFora - listadas.length)

  return (
    <MolduraPainel chave="PRODUCAO">
      <div
        className="grid h-full min-h-0 grid-cols-3 grid-rows-[minmax(0,1.15fr)_minmax(0,1fr)]"
        style={{ gap: MEDIDA.espaco }}
      >
        <Numero rotulo="Em produção agora" valor={inteiro(d.emProducao)} apoio={d.emProducao === 1 ? 'ordem rodando' : 'ordens rodando'} />
        <Numero rotulo="Na fila agora" valor={inteiro(d.naFila)} apoio={d.naFila === 1 ? 'ordem esperando' : 'ordens esperando'} />
        <Numero rotulo="Produzido no mês" valor={inteiro(d.produzidoM2)} unidade="m²" cor="var(--tv-ouro)" apoio="em ordens finalizadas" />

        <Cartao className="col-span-3">
          {d.maquinasFora > 0 ? (
            <>
              <Rotulo>Máquinas paradas agora</Rotulo>
              <div className="flex min-h-0 flex-1 items-center" style={{ gap: MEDIDA.respiro }}>
                <p className="shrink-0 font-extrabold leading-none" style={{ fontSize: MEDIDA.destaque, color: 'var(--tv-perigo)' }}>
                  {inteiro(d.maquinasFora)}
                </p>
                {/* 🔴 O NOME, não só a contagem: "1 fora" não diz a ninguém qual
                    máquina ir olhar. */}
                <ul className="flex min-h-0 min-w-0 flex-1 flex-wrap content-center overflow-hidden" style={{ gap: MEDIDA.espaco }}>
                  {listadas.map((m, i) => (
                    <li
                      key={`${m.nome}-${i}`}
                      className="rounded border font-extrabold leading-none"
                      style={{
                        fontSize: MEDIDA.apoio,
                        color: 'var(--tv-perigo)',
                        borderColor: 'var(--tv-fio)',
                        padding: 'clamp(6px, 1vh, 16px) clamp(10px, 1.4vh, 24px)',
                      }}
                    >
                      {m.nome}
                    </li>
                  ))}
                  {resto > 0 && (
                    <li className="self-center font-bold leading-none" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-suave)' }}>
                      +{inteiro(resto)} {resto === 1 ? 'outra' : 'outras'}
                    </li>
                  )}
                </ul>
              </div>
            </>
          ) : (
            <>
              <Rotulo>Máquinas</Rotulo>
              <p className="flex min-h-0 flex-1 items-center font-extrabold leading-tight" style={{ fontSize: MEDIDA.destaque, color: 'var(--tv-verde)' }}>
                Nenhuma máquina parada
              </p>
            </>
          )}
        </Cartao>
      </div>
    </MolduraPainel>
  )
}

function Numero({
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
