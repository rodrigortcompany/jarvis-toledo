'use client'

import type { DadosTv } from '@/app/api/tv/[codigo]/payload'
import { Cartao, ESCALA, FraseDeEstado, MEDIDA, MolduraPainel, Rotulo, brilho, inteiro, tamanhoQueCabe } from '@/app/tv/[codigo]/paineis/base'

/** Quantos materiais cabem, um por linha, lidos de longe. Os que passam viram "+N". */
const MAX_ITENS = 6
/** Até quantos caracteres "1.234 kg" fica em 56px na coluna do quanto tem. */
const FOLGA_KG = 10
/**
 * Vão entre as linhas da lista. Menor que o `espaco` da parede: sete linhas
 * (seis materiais e o "+N") dividem ~550px em 1080p, e o nome pode ocupar duas
 * linhas de 32px.
 */
const VAO_LISTA = 'clamp(4px, 0.6vh, 12px)'

/**
 * Estoque abaixo do mínimo: a contagem à esquerda, os mais urgentes à direita.
 *
 * A ordem vem pronta do servidor (`maisUrgentesPrimeiro`): quem tem a menor
 * fração do mínimo em cima. A unidade é kg porque o mínimo é `min_kg` — a mesma
 * do dashboard de estoque.
 */
export function PainelEstoque({ d }: { d: NonNullable<DadosTv['estoque']> }) {
  if (d.abaixoDoMinimo === 0) {
    return (
      <MolduraPainel chave="ESTOQUE">
        <Cartao className="h-full justify-center">
          <Rotulo>Estoque mínimo · agora</Rotulo>
          {d.comMinimo === 0 ? (
            // 🔴 SEM NENHUM MÍNIMO CADASTRADO, "tudo acima do mínimo" é verdade
            // vazia: não há régua. A parede pintava estoque em dia, em verde,
            // numa fábrica que nunca preencheu um mínimo. Neutro de propósito —
            // não é bom nem ruim, é falta de cadastro.
            <FraseDeEstado bom={false}>Nenhum mínimo de estoque cadastrado</FraseDeEstado>
          ) : (
            // Lista vazia com título "abaixo do mínimo" parece tela que não
            // carregou; a frase afirma o que o dado diz.
            <FraseDeEstado bom>Tudo acima do mínimo</FraseDeEstado>
          )}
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
        {/* "Abaixo do mínimo agora" + "materiais para repor" viraram uma frase:
            as duas linhas diziam a mesma coisa. */}
        <Cartao>
          <Rotulo>Materiais abaixo do mínimo agora</Rotulo>
          <p className="tv-num flex min-h-0 flex-1 items-center whitespace-nowrap leading-none" style={{ fontSize: MEDIDA.cartao, color: 'var(--tv-perigo)', textShadow: brilho('var(--tv-perigo)') }}>
            {inteiro(d.abaixoDoMinimo)}
          </p>
        </Cartao>

        <Cartao>
          <Rotulo>Os mais urgentes · tem / mínimo</Rotulo>
          <ul className="grid min-h-0 flex-1" style={{ gridTemplateRows: `repeat(${linhas}, minmax(0, 1fr))`, gap: VAO_LISTA }}>
            {listados.map((m, i) => {
              const tem = inteiro(m.atual)
              return (
                <li
                  key={`${m.nome}-${i}`}
                  className="grid min-h-0 min-w-0 items-center border-b"
                  style={{ gridTemplateColumns: 'minmax(0, 1fr) auto', gap: MEDIDA.respiro, borderColor: 'var(--tv-fio)' }}
                >
                  {/* 🔴 O NOME, não só a contagem: "7 abaixo" não diz a ninguém
                      o que comprar. Quebra em até duas linhas em vez de
                      reticências — nome cortado lia como outro material. */}
                  <p className="line-clamp-2 min-w-0 break-words font-extrabold leading-[1.1]" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-texto)' }}>
                    {m.nome}
                  </p>
                  <p className="flex items-baseline whitespace-nowrap leading-none" style={{ gap: '0.4em' }}>
                    <span className="tv-num" style={{ fontSize: tamanhoQueCabe(ESCALA.linha, `${tem} kg`, FOLGA_KG), color: 'var(--tv-perigo)', textShadow: brilho('var(--tv-perigo)') }}>
                      {tem}
                    </span>{' '}
                    <span className="tv-mono font-medium" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-perigo)' }}>
                      kg
                    </span>{' '}
                    <span className="tv-mono font-medium" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-suave)' }}>
                      / {inteiro(m.minimo)} kg
                    </span>
                  </p>
                </li>
              )
            })}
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
