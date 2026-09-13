'use client'

import type { DadosTv } from '@/app/api/tv/[codigo]/payload'
import { Cartao, MEDIDA, MolduraPainel, moeda, percentual } from '@/app/tv/[codigo]/paineis/base'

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
