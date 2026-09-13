'use client'

import type { DadosTv } from '@/app/api/tv/[codigo]/payload'
import { Cartao, MEDIDA, MolduraPainel, Rotulo, inteiro, moeda } from '@/app/tv/[codigo]/paineis/base'

/** Quantas etapas cabem, uma por linha, lidas de longe. O funil configurado de hoje tem 4. */
const MAX_ETAPAS = 6

/**
 * O funil aberto: uma linha por etapa, na ordem configurada, com uma barra do
 * tamanho da etapa — é a barra que dá a FORMA do funil a quem passa longe demais
 * para ler número.
 *
 * 🔴 ETAPA SEM NEGÓCIO CONTINUA NA LISTA, com a barra vazia. Tirá-la muda a
 * forma do funil e esconde exatamente o que ele devia mostrar: onde o fluxo
 * secou.
 */
export function PainelFunil({ d }: { d: NonNullable<DadosTv['funil']> }) {
  const listadas = d.slice(0, MAX_ETAPAS)
  const resto = d.length - listadas.length
  const maior = Math.max(0, ...listadas.map((e) => e.quantidade))
  const linhas = listadas.length + (resto > 0 ? 1 : 0)

  return (
    <MolduraPainel chave="FUNIL">
      <Cartao className="h-full">
        {/* "agora": o funil é foto de onde cada negócio está, não o mês. */}
        <Rotulo>Negócios abertos por etapa · agora</Rotulo>
        {listadas.length === 0 ? (
          <p className="flex min-h-0 flex-1 items-center font-extrabold leading-tight" style={{ fontSize: MEDIDA.destaque, color: 'var(--tv-texto)' }}>
            Nenhuma etapa aberta no funil
          </p>
        ) : (
          <ol
            className="grid min-h-0 flex-1"
            style={{ gridTemplateRows: `repeat(${linhas}, minmax(0, 1fr))`, gap: MEDIDA.espaco }}
          >
            {listadas.map((e, i) => (
              <li
                key={`${e.etapa}-${i}`}
                className="grid min-h-0 min-w-0 items-center"
                style={{ gridTemplateColumns: 'minmax(0, 1.1fr) minmax(0, 1.5fr) minmax(0, 1.2fr)', gap: MEDIDA.respiro }}
              >
                <p className="min-w-0 truncate font-extrabold leading-tight" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-texto)' }}>
                  {e.etapa}
                </p>
                <Barra fracao={maior > 0 ? e.quantidade / maior : 0} />
                <p className="flex min-w-0 items-baseline justify-end whitespace-nowrap leading-none" style={{ gap: '0.5em' }}>
                  <span className="font-extrabold" style={{ fontSize: MEDIDA.linha, color: 'var(--tv-texto)' }}>
                    {inteiro(e.quantidade)}
                  </span>
                  {/* 🔴 "R$ 0" numa etapa vazia leria como negócio de valor zero.
                      Sem negócio, sem valor: diz isso. */}
                  <span className="min-w-0 truncate font-bold" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-suave)' }}>
                    {e.quantidade > 0 ? moeda(e.valor) : 'sem negócio'}
                  </span>
                </p>
              </li>
            ))}
            {resto > 0 && (
              <li className="flex min-h-0 items-center font-bold leading-none" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-suave)' }}>
                +{inteiro(resto)} {resto === 1 ? 'etapa' : 'etapas'} além destas
              </li>
            )}
          </ol>
        )}
      </Cartao>
    </MolduraPainel>
  )
}

/** Barra parada, do tamanho da etapa contra a maior. A trilha aparece mesmo vazia. */
function Barra({ fracao }: { fracao: number }) {
  const largura = Math.min(100, Math.max(0, fracao * 100))
  return (
    <div
      role="presentation"
      className="w-full overflow-hidden rounded-full"
      style={{ height: 'clamp(14px, 3vh, 48px)', background: 'var(--tv-fio)' }}
    >
      <div className="h-full rounded-full" style={{ width: `${largura}%`, background: 'var(--tv-verde)' }} />
    </div>
  )
}
