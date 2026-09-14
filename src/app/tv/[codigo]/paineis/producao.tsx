'use client'

import type { DadosTv } from '@/app/api/tv/[codigo]/payload'
import { Cartao, FraseDeEstado, MEDIDA, MolduraPainel, Numero, Rotulo, brilho, corDoResultado, inteiro } from '@/app/tv/[codigo]/paineis/base'

/** Nunca mais que isto de nomes, por curtos que sejam. */
const MAX_MAQUINAS_LISTADAS = 8
/**
 * Quanto de NOME cabe no cartão das máquinas: duas fileiras de etiquetas, em
 * "caracteres" (cada etiqueta custa o nome + 3, de borda, respiro e vão). Em
 * 1920x1080 uma fileira comporta ~92; 150 deixa lugar para o "+N outras".
 *
 * 🔴 A lista era `flex-wrap` com `overflow-hidden`: nome que não cabia na altura
 * sumia EM SILÊNCIO — a parede escondia máquina parada. Agora o que não cabe no
 * orçamento vira "+N", que é contado.
 */
const ORCAMENTO_NOMES = 150
const CUSTO_ETIQUETA = 3

/** Quantos nomes, na ordem, cabem no orçamento (sempre ao menos um, para a lista nunca vir vazia com máquina parada). */
function nomesQueCabem(nomes: string[]): number {
  let gasto = 0
  let cabem = 0
  for (const nome of nomes.slice(0, MAX_MAQUINAS_LISTADAS)) {
    gasto += nome.length + CUSTO_ETIQUETA
    if (cabem > 0 && gasto > ORCAMENTO_NOMES) break
    cabem++
  }
  return cabem
}

/**
 * Em produção e na fila são FOTO de agora; o m² é do mês. Os rótulos dizem
 * isso na tela — número sem período é número que alguém vai comparar errado.
 *
 * Rótulo e apoio numa frase só quando repetiam a ideia ("EM PRODUÇÃO AGORA" +
 * "ordens rodando" virou "Ordens rodando agora"): a 6 m, duas linhas dizendo a
 * mesma coisa são o dobro de leitura para nenhuma informação a mais.
 */
export function PainelProducao({ d }: { d: NonNullable<DadosTv['producao']> }) {
  const paradas = d.maquinas.filter((m) => !m.operando)
  const listadas = paradas.slice(0, nomesQueCabem(paradas.map((m) => m.nome)))
  // O que passa do limite ainda é contado: a parede não pode esconder máquina parada.
  const resto = Math.max(0, d.maquinasFora - listadas.length)

  return (
    <MolduraPainel chave="PRODUCAO">
      <div
        className="grid h-full min-h-0 grid-cols-3 grid-rows-[minmax(0,1.15fr)_minmax(0,1fr)]"
        style={{ gap: MEDIDA.espaco }}
      >
        <Numero rotulo="Ordens rodando agora" valor={inteiro(d.emProducao)} cor={corDoResultado(d.emProducao)} />
        <Numero rotulo="Ordens na fila agora" valor={inteiro(d.naFila)} cor={corDoResultado(d.naFila)} />
        <Numero rotulo="Produzido no mês" valor={inteiro(d.produzidoM2)} unidade="m²" cor={corDoResultado(d.produzidoM2)} apoio="em ordens finalizadas" />

        <Cartao className="col-span-3">
          {d.maquinasFora > 0 ? (
            <>
              <Rotulo>Máquinas paradas agora</Rotulo>
              <div className="flex min-h-0 flex-1 items-center" style={{ gap: MEDIDA.respiro }}>
                <p className="tv-num shrink-0 leading-none" style={{ fontSize: MEDIDA.destaque, color: 'var(--tv-perigo)', textShadow: brilho('var(--tv-perigo)') }}>
                  {inteiro(d.maquinasFora)}
                </p>
                {/* 🔴 O NOME, não só a contagem: "1 fora" não diz a ninguém qual
                    máquina ir olhar. */}
                <ul className="flex min-h-0 min-w-0 flex-1 flex-wrap content-center" style={{ gap: MEDIDA.espaco }}>
                  {listadas.map((m, i) => (
                    <li
                      key={`${m.nome}-${i}`}
                      className="line-clamp-2 break-words border font-extrabold leading-[1.1]"
                      style={{
                        fontSize: MEDIDA.apoio,
                        color: 'var(--tv-perigo)',
                        borderColor: 'var(--tv-perigo)',
                        background: 'var(--tv-perigo-fundo)',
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
              {/* "marcada como parada", não "nenhuma parada": a parede só sabe o
                  que alguém marcou no cadastro da máquina — com 0 ordens rodando,
                  "nenhuma máquina parada" em verde afirmava uma fábrica a pleno. */}
              <FraseDeEstado bom>Nenhuma máquina marcada como parada</FraseDeEstado>
            </>
          )}
        </Cartao>
      </div>
    </MolduraPainel>
  )
}
