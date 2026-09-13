'use client'

import type { DadosTv } from '@/app/api/tv/[codigo]/payload'
import { Cartao, MEDIDA, MolduraPainel, Numero, Rotulo, inteiro } from '@/app/tv/[codigo]/paineis/base'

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
