'use client'

import type { DadosTv } from '@/app/api/tv/[codigo]/payload'
import { Cartao, MEDIDA, MolduraPainel, Rotulo, inteiro } from '@/app/tv/[codigo]/paineis/base'

/** Quantos materiais cabem, um por linha, lidos de longe. Os que passam viram "+N". */
const MAX_ITENS = 6

/**
 * Estoque abaixo do mínimo: a contagem à esquerda, os mais urgentes à direita.
 *
 * A ordem vem pronta do servidor (`maisUrgentesPrimeiro`): quem tem a menor
 * fração do mínimo em cima. A unidade é kg porque o mínimo é `min_kg` — a mesma
 * do dashboard de estoque.
 */
export function PainelEstoque({ d }: { d: NonNullable<DadosTv['estoque']> }) {
  // 🔴 SEM NENHUM MÍNIMO CADASTRADO, "tudo acima do mínimo" é verdade vazia: não
  // há régua. A parede pintava estoque em dia, em verde, numa fábrica que nunca
  // preencheu um mínimo. Neutro de propósito — não é bom nem ruim, é falta de
  // cadastro.
  if (d.abaixoDoMinimo === 0 && d.comMinimo === 0) {
    return (
      <MolduraPainel chave="ESTOQUE">
        <Cartao className="h-full justify-center">
          <Rotulo>Estoque mínimo · agora</Rotulo>
          <p className="font-extrabold leading-tight" style={{ fontSize: MEDIDA.destaque, color: 'var(--tv-suave)' }}>
            Nenhum mínimo de estoque cadastrado
          </p>
        </Cartao>
      </MolduraPainel>
    )
  }

  if (d.abaixoDoMinimo === 0) {
    return (
      <MolduraPainel chave="ESTOQUE">
        <Cartao className="h-full justify-center">
          <Rotulo>Estoque mínimo · agora</Rotulo>
          {/* Lista vazia com título "abaixo do mínimo" parece tela que não
              carregou; a frase afirma o que o dado diz. */}
          <p className="font-extrabold leading-tight" style={{ fontSize: MEDIDA.destaque, color: 'var(--tv-verde)' }}>
            Tudo acima do mínimo
          </p>
          <p className="font-medium leading-snug" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-suave)' }}>
            nenhum material com mínimo cadastrado está abaixo dele
          </p>
        </Cartao>
      </MolduraPainel>
    )
  }

  const listados = d.itens.slice(0, MAX_ITENS)
  // Conta pelo total, não pela lista: a parede não pode esconder material faltando.
  const resto = Math.max(0, d.abaixoDoMinimo - listados.length)
  const linhas = listados.length + (resto > 0 ? 1 : 0)

  return (
    <MolduraPainel chave="ESTOQUE">
      <div className="grid h-full min-h-0 grid-cols-[minmax(0,1fr)_minmax(0,2.6fr)]" style={{ gap: MEDIDA.espaco }}>
        <Cartao>
          <Rotulo>Abaixo do mínimo agora</Rotulo>
          <div className="flex min-h-0 flex-1 flex-col justify-center" style={{ gap: 'clamp(4px, 0.8vh, 12px)' }}>
            <p className="whitespace-nowrap font-extrabold leading-none" style={{ fontSize: MEDIDA.cartao, color: 'var(--tv-perigo)' }}>
              {inteiro(d.abaixoDoMinimo)}
            </p>
            <p className="font-medium leading-snug" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-suave)' }}>
              {d.abaixoDoMinimo === 1 ? 'material para repor' : 'materiais para repor'}
            </p>
          </div>
        </Cartao>

        <Cartao>
          <Rotulo>Os mais urgentes · tem / mínimo</Rotulo>
          <ul className="grid min-h-0 flex-1" style={{ gridTemplateRows: `repeat(${linhas}, minmax(0, 1fr))`, gap: MEDIDA.espaco }}>
            {listados.map((m, i) => (
              <li
                key={`${m.nome}-${i}`}
                className="grid min-h-0 min-w-0 items-center border-b"
                style={{ gridTemplateColumns: 'minmax(0, 1fr) auto', gap: MEDIDA.respiro, borderColor: 'var(--tv-fio)' }}
              >
                {/* 🔴 O NOME, não só a contagem: "7 abaixo" não diz a ninguém
                    o que comprar. */}
                <p className="line-clamp-2 min-w-0 break-words font-extrabold leading-[1.1]" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-texto)' }}>
                  {m.nome}
                </p>
                <p className="flex items-baseline whitespace-nowrap leading-none" style={{ gap: '0.4em' }}>
                  <span className="font-extrabold" style={{ fontSize: MEDIDA.linha, color: 'var(--tv-perigo)' }}>
                    {inteiro(m.atual)} kg
                  </span>
                  <span className="font-bold" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-suave)' }}>
                    / {inteiro(m.minimo)} kg
                  </span>
                </p>
              </li>
            ))}
            {resto > 0 && (
              <li className="flex min-h-0 items-center font-bold leading-none" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-suave)' }}>
                +{inteiro(resto)} {resto === 1 ? 'outro material' : 'outros materiais'}
              </li>
            )}
          </ul>
        </Cartao>
      </div>
    </MolduraPainel>
  )
}
