'use client'

import type { DadosTv } from '@/app/api/tv/[codigo]/payload'
import { Cartao, ESCALA, FraseDeEstado, MEDIDA, MolduraPainel, Rotulo, inteiro, moeda, tamanhoQueCabe } from '@/app/tv/[codigo]/paineis/base'

/** Quantas etapas cabem, uma por linha, lidas de longe. O funil configurado de hoje tem 4. */
const MAX_ETAPAS = 6
/**
 * Vão entre as linhas. Menor que o `espaco` da parede: sete linhas (seis etapas
 * e o "+N") dividem ~550px em 1080p, e o nome pode ocupar duas linhas de 32px.
 */
const VAO_LISTA = 'clamp(4px, 0.6vh, 12px)'
/** Até quantos caracteres o valor da etapa fica no tamanho cheio da coluna (medido para "R$ 1.234.568"). */
const FOLGA_VALOR = 14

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
          <FraseDeEstado bom={false}>Nenhuma etapa aberta no funil</FraseDeEstado>
        ) : (
          <ol
            className="grid min-h-0 flex-1"
            style={{ gridTemplateRows: `repeat(${linhas}, minmax(0, 1fr))`, gap: VAO_LISTA }}
          >
            {listadas.map((e, i) => {
              const valor = e.quantidade > 0 && e.valor > 0 ? moeda(e.valor) : null
              return (
                <li
                  key={`${e.etapa}-${i}`}
                  className="grid min-h-0 min-w-0 items-center"
                  style={{ gridTemplateColumns: 'minmax(0, 1.1fr) minmax(0, 1.5fr) minmax(0, 1.2fr)', gap: MEDIDA.respiro }}
                >
                  {/* Nome quebra em até duas linhas: reticências no meio do nome
                      da etapa colidiam com a barra e liam como outra etapa. */}
                  <p className="line-clamp-2 min-w-0 break-words font-extrabold leading-[1.1]" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-texto)' }}>
                    {e.etapa}
                  </p>
                  <Barra fracao={maior > 0 ? e.quantidade / maior : 0} />
                  <p className="flex min-w-0 items-baseline justify-end whitespace-nowrap leading-none" style={{ gap: '0.5em' }}>
                    <span className="font-extrabold" style={{ fontSize: MEDIDA.linha, color: 'var(--tv-texto)' }}>
                      {inteiro(e.quantidade)}
                    </span>
                    {/* 🔴 "R$ 0" leria como negócio de valor zero — tanto na etapa
                        vazia quanto na que tem negócio sem valor estimado
                        preenchido. Sem valor para mostrar, "—" em cor suave
                        (era "sem negócio", repetido três vezes numa tela). O
                        valor nunca é cortado: encolhe pelo comprimento. */}
                    <span
                      className="font-bold"
                      style={{ fontSize: valor ? tamanhoQueCabe(ESCALA.apoio, valor, FOLGA_VALOR) : MEDIDA.apoio, color: 'var(--tv-suave)' }}
                    >
                      {valor ?? '—'}
                    </span>
                  </p>
                </li>
              )
            })}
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
