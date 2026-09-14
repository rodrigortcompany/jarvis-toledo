'use client'

import type { DadosTv } from '@/app/api/tv/[codigo]/payload'
import { Cartao, ESCALA, MEDIDA, MolduraPainel, brilho, corDoResultado, moeda, percentual, tamanhoQueCabe } from '@/app/tv/[codigo]/paineis/base'

/** Altura da barra da meta, e o quanto a marca do ritmo passa dela para cima e para baixo. */
const ALTURA_BARRA = 'clamp(10px, 1.5vh, 26px)'
const SOBRA_MARCA = '12px'
const VAO_LEGENDA = 'clamp(4px, 0.8vh, 12px)'

/** Até quantos caracteres o vendido fica em 192px: "R$ 12.345.678" (13) ainda cabe no cartão de 1.760px úteis. */
const FOLGA_PRINCIPAL = 14

/**
 * Vendido no mês contra a meta do time.
 *
 * 🔴 SEM META, NADA DE PERCENTUAL. `progressoMeta` devolve `percentual: 0` quando
 * não há meta; o pacote já troca isso por `null`, e aqui o `null` vira a frase
 * "sem meta cadastrada" — "0%" na parede leria como time que não vendeu nada.
 *
 * 🔴 FATO NO LUGAR DA FRASE (crítica de 13/09, B3). "O time precisa de você
 * hoje" é frase de gestor, e quem lê a parede é o chão de fábrica. O fato diz a
 * mesma coisa sem sermão: "Faltam R$ X · Y% do mês já passou".
 *
 * O vendido é o número neon da tela (verde com halo, só quando há venda). Com a
 * meta batida, o destaque passa para a linha "Meta do mês batida" em dourado, e
 * o vendido vira branco — dois halos disputando o olho viram ruído.
 */
export function PainelVendasMes({ d }: { d: NonNullable<DadosTv['vendasMes']> }) {
  const temMeta = d.meta != null && d.percentual != null
  const bateu = temMeta && (d.percentual ?? 0) >= 100
  const vendido = moeda(d.realizado)
  return (
    <MolduraPainel chave="VENDAS_MES">
      {/* Um cartão só: o nome do painel já diz "vendas do mês", e um rótulo
          repetindo isso em cima do número era ruído a 6 metros. */}
      <Cartao className="h-full">
        <div className="flex min-h-0 flex-1 flex-col justify-center" style={{ gap: MEDIDA.espaco }}>
          <p
            className="tv-num whitespace-nowrap leading-[0.9]"
            style={{
              fontSize: tamanhoQueCabe(ESCALA.principal, vendido, FOLGA_PRINCIPAL),
              color: bateu ? 'var(--tv-texto)' : corDoResultado(d.realizado),
              textShadow: bateu ? 'none' : brilho(corDoResultado(d.realizado)),
            }}
          >
            {vendido}
          </p>
          <p className="font-medium leading-snug" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-suave)' }}>
            {/* 🔴 Com meta, o vendido é só de quem tem meta individual. Quando
                isso difere do vendido pela empresa toda, a tela diz — a visão
                geral gira ao lado com o total de todos os vendedores. */}
            {temMeta && d.soQuemTemMeta ? 'vendido no mês por quem tem meta' : 'vendido no mês'} ·{' '}
            <strong className="font-extrabold" style={{ color: 'var(--tv-texto)' }}>
              {temMeta ? `meta do time ${moeda(d.meta ?? 0)}` : 'sem meta cadastrada'}
            </strong>
          </p>
        </div>

        {temMeta && (
          <div className="flex shrink-0 flex-col" style={{ gap: MEDIDA.espaco }}>
            <div className="flex min-w-0 items-end justify-between" style={{ gap: MEDIDA.respiro }}>
              <p className="shrink-0 whitespace-nowrap leading-none">
                <span className="tv-num" style={{ fontSize: MEDIDA.destaque, color: 'var(--tv-texto)' }}>
                  {percentual(d.percentual ?? 0)}
                </span>
                <span className="tv-mono font-medium uppercase tracking-[0.18em]" style={{ fontSize: MEDIDA.rotulo, color: 'var(--tv-suave)', marginLeft: '0.6em' }}>
                  da meta
                </span>
              </p>
              <Fato d={d} bateu={bateu} />
            </div>
            <Barra percentual={d.percentual ?? 0} noRitmo={d.noRitmo === true} ritmoPct={d.ritmoPct} />
          </div>
        )}
      </Cartao>
    </MolduraPainel>
  )
}

/**
 * A linha do fato, em 56px — o tamanho de linha de lista: palavra nunca pesa
 * mais que o número da tela. Branca (16,76:1); com a meta batida, ouro (12,31:1).
 */
function Fato({ d, bateu }: { d: NonNullable<DadosTv['vendasMes']>; bateu: boolean }) {
  if (bateu) {
    return (
      <p className="min-w-0 text-right font-extrabold leading-tight" style={{ fontSize: MEDIDA.linha, color: 'var(--tv-ouro)', textShadow: brilho('var(--tv-ouro)') }}>
        Meta do mês batida · {moeda(d.meta ?? 0)}
      </p>
    )
  }
  // Pacote de servidor anterior a esta onda não traz `falta`/`ritmoPct`: sem o
  // fato, nada — melhor uma linha a menos que "Faltam R$ undefined".
  if (typeof d.falta !== 'number' || typeof d.ritmoPct !== 'number') return null
  return (
    <p className="min-w-0 text-right font-extrabold leading-tight" style={{ fontSize: MEDIDA.linha, color: 'var(--tv-texto)' }}>
      Faltam {moeda(d.falta)} · {Math.round(d.ritmoPct)}% do mês já passou
    </p>
  )
}

/**
 * Barra da meta, parada (a única coisa que se mexe na parede é a barra da
 * rotação), com a MARCA DO RITMO: onde a barra deveria estar hoje.
 *
 * 🔴 Verde SÓ no ritmo. Verde sempre dizia "vai bem" com 1,7% da meta no dia 13
 * — o verde é a cor do resultado bom na parede, e 1,7% no dia 13 não é. Fora do
 * ritmo, a barra é branca e a marca mostra a distância.
 *
 * A marca (4px, 24px mais alta que a barra, branca sobre o cartão: 16,76:1) fica
 * FORA do `overflow-hidden` da barra, senão seria cortada nas pontas.
 */
function Barra({ percentual: valor, noRitmo, ritmoPct }: { percentual: number; noRitmo: boolean; ritmoPct: number | null }) {
  const largura = Math.min(100, Math.max(0, valor))
  const temRitmo = typeof ritmoPct === 'number' && Number.isFinite(ritmoPct)
  const ritmo = temRitmo ? Math.min(100, Math.max(0, ritmoPct)) : 0
  // A legenda acompanha a marca, mas nas pontas se apoia na borda em vez de
  // centralizar — centralizada no dia 1 ou no dia 30, sairia do cartão.
  const ancora = ritmo < 12 ? '0%' : ritmo > 88 ? '-100%' : '-50%'
  return (
    <div className="relative shrink-0" style={{ marginTop: SOBRA_MARCA, paddingBottom: temRitmo ? `calc(${SOBRA_MARCA} + ${VAO_LEGENDA} + ${MEDIDA.apoio})` : 0 }}>
      {/* Trilha reta e sem `overflow-hidden` (cortaria o halo); o preenchimento
          só brilha no ritmo — verde neon é a cor do resultado bom. */}
      <div role="presentation" className="w-full" style={{ height: ALTURA_BARRA, background: 'rgba(255, 255, 255, 0.07)' }}>
        <div
          className="h-full"
          style={{ width: `${largura}%`, background: noRitmo ? 'var(--tv-verde)' : 'var(--tv-texto)', boxShadow: noRitmo ? '0 0 12px var(--tv-verde-brilho)' : 'none' }}
        />
      </div>
      {temRitmo && (
        <>
          <div
            aria-hidden
            className="absolute"
            style={{ left: `${ritmo}%`, top: `-${SOBRA_MARCA}`, width: '4px', height: `calc(${ALTURA_BARRA} + 2 * ${SOBRA_MARCA})`, transform: 'translateX(-50%)', background: 'var(--tv-texto)' }}
          />
          <p
            className="tv-mono absolute whitespace-nowrap font-medium uppercase leading-none tracking-[0.18em]"
            style={{ left: `${ritmo}%`, top: `calc(${ALTURA_BARRA} + ${SOBRA_MARCA} + ${VAO_LEGENDA})`, transform: `translateX(${ancora})`, fontSize: MEDIDA.rotulo, color: 'var(--tv-suave)' }}
          >
            ritmo de hoje
          </p>
        </>
      )}
    </div>
  )
}
