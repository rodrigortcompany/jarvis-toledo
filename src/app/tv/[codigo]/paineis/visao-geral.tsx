'use client'

import type { DadosTv } from '@/app/api/tv/[codigo]/payload'
import {
  Barra,
  Cartao,
  ESCALA,
  FraseDeEstado,
  MEDIDA,
  MolduraPainel,
  Rotulo,
  corDoResultado,
  inteiro,
  moeda,
  tamanhoQueCabe,
} from '@/app/tv/[codigo]/paineis/base'

type Visao = NonNullable<DadosTv['visaoGeral']>

/**
 * Linhas de cada lista (ranking e produtos), contando o "+N". Medido em 1080p:
 * a metade de baixo da tela sobra ~300px de lista, e cinco linhas de 32px com a
 * barra ainda se leem de longe.
 */
const MAX_LINHAS = 5
/** Até quantos caracteres o nome fica em 32px na coluna do nome (medido para "Telha Termoforro"). */
const FOLGA_NOME = 18
/** Até quantos caracteres o valor da linha fica em 32px ("R$ 1.234.567"). */
const FOLGA_VALOR_LINHA = 12
/** Quantidade de vendas no tamanho cheio do cartão até "1.234" (5). */
const FOLGA_QUANTIDADE = 5
/** O total em 56px até "R$ 1.234.567" (12). */
const FOLGA_TOTAL = 12
/** Os caracteres que cabem na LINHA INTEIRA do estoque em 56px — cada categoria fica com a sua fração. */
const FOLGA_LINHA_ESTOQUE = 22
/** No máximo cinco categorias lado a lado (bobina, isolante, cola, filme, outro). */
const MAX_CATEGORIAS = 5
const VAO_LISTA = 'clamp(4px, 0.6vh, 12px)'
const ALTURA_BARRA = 'clamp(10px, 1.8vh, 30px)'

/**
 * VISÃO GERAL — a primeira tela da parede: quantas vendas fecharam no mês, de
 * quem, o que mais saiu e quanto há no estoque agora.
 *
 * Duas faixas: em cima, os dois números de uma olhada (vendas e estoque); em
 * baixo, as duas listas com barra (vendedores e produtos), que precisam de
 * altura para cinco linhas legíveis.
 *
 * 🔴 A ORDEM VEM DO SERVIDOR (`agregarVisaoGeral`): do maior para o menor. O
 * painel não reordena — reordenar aqui seria uma segunda regra de "mais
 * vendido" que ninguém testa contra a primeira.
 *
 * Ouro Raro (`DESIGN.md:200`): um elemento de ouro por tela — a quantidade de
 * vendas, e só quando há venda (`corDoResultado`).
 */
export function PainelVisaoGeral({ d }: { d: Visao }) {
  return (
    <MolduraPainel chave="VISAO_GERAL">
      <div className="grid h-full min-h-0 grid-cols-2" style={{ gridTemplateRows: 'auto minmax(0, 1fr)', gap: MEDIDA.espaco }}>
        <Vendas vendas={d.vendas} />
        <Estoque estoque={d.estoque} />
        <Cartao>
          <Rotulo>Vendas por vendedor no mês</Rotulo>
          {d.porVendedor.length === 0 ? (
            <FraseDeEstado bom={false}>Nenhuma venda fechada no mês</FraseDeEstado>
          ) : (
            <Lista
              itens={d.porVendedor.map((v) => ({
                nome: v.nome,
                medida: v.valor,
                principal: moeda(v.valor),
                apoio: `${inteiro(v.quantidade)} ${v.quantidade === 1 ? 'venda' : 'vendas'}`,
              }))}
              restoSingular="outro vendedor"
              restoPlural="outros vendedores"
            />
          )}
        </Cartao>
        <Cartao>
          <Rotulo>Produtos mais vendidos no mês</Rotulo>
          {d.porProduto.length === 0 ? (
            <FraseDeEstado bom={false}>Nenhum produto vendido no mês</FraseDeEstado>
          ) : (
            <Lista
              // 🔴 Produto que não vendeu: "0 m" e nada mais. "R$ 0" ao lado leria
              // como venda de valor zero — a regra do "—" do funil.
              itens={d.porProduto.map((p) => ({ nome: p.nome, medida: p.metros, principal: `${inteiro(p.metros)} m`, apoio: p.valor > 0 ? moeda(p.valor) : '' }))}
              restoSingular="outro produto"
              restoPlural="outros produtos"
            />
          )}
        </Cartao>
      </div>
    </MolduraPainel>
  )
}

/**
 * A quantidade de vendas grande e o total ao lado.
 *
 * 🔴 "SOMANDO TODOS OS VENDEDORES": o painel "Vendas do mês", com meta, mostra só
 * a barra do time (quem tem meta individual). Sem a frase, a mesma parede diria
 * dois totais diferentes para "vendido no mês" — ver o topo de
 * `domain/visao-geral.ts`.
 */
function Vendas({ vendas }: { vendas: Visao['vendas'] }) {
  const quantidade = inteiro(vendas.quantidade)
  const total = moeda(vendas.valor)
  return (
    <Cartao>
      <Rotulo>Vendas fechadas no mês</Rotulo>
      <div className="grid min-w-0 items-end" style={{ gridTemplateColumns: 'auto minmax(0, 1fr)', gap: MEDIDA.respiro }}>
        <p className="whitespace-nowrap leading-none">
          <span
            className="font-extrabold tracking-[-0.02em]"
            style={{ fontSize: tamanhoQueCabe(ESCALA.cartao, quantidade, FOLGA_QUANTIDADE), color: corDoResultado(vendas.quantidade) }}
          >
            {quantidade}
          </span>{' '}
          {/* O espaço acima herda o tamanho do parágrafo e some ao lado do número
              de 107px ("2vendas", visto no navegador) — a margem é que separa. */}
          <span className="font-bold" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-suave)', marginLeft: '0.3em' }}>
            {vendas.quantidade === 1 ? 'venda' : 'vendas'}
          </span>
        </p>
        <div className="min-w-0 text-right">
          <p className="whitespace-nowrap font-extrabold leading-none" style={{ fontSize: tamanhoQueCabe(ESCALA.linha, total, FOLGA_TOTAL), color: 'var(--tv-texto)' }}>
            {total}
          </p>
          <p className="font-medium leading-snug" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-suave)' }}>
            somando todos os vendedores
          </p>
        </div>
      </div>
    </Cartao>
  )
}

/** O estoque de agora, uma coluna por categoria, cada uma na sua unidade. */
function Estoque({ estoque }: { estoque: Visao['estoque'] }) {
  const colunas = estoque.slice(0, MAX_CATEGORIAS)
  const folga = FOLGA_LINHA_ESTOQUE / Math.max(1, colunas.length)
  return (
    <Cartao>
      <Rotulo>Estoque agora</Rotulo>
      {colunas.length === 0 ? (
        <FraseDeEstado bom={false}>Nenhum material ativo no estoque</FraseDeEstado>
      ) : (
        <dl className="grid min-w-0 items-end" style={{ gridTemplateColumns: `repeat(${colunas.length}, minmax(0, 1fr))`, gap: MEDIDA.respiro }}>
          {colunas.map((e) => {
            const texto = `${inteiro(e.quantidade)} ${e.unidade}`.trim()
            return (
              <div key={`${e.rotulo}-${e.unidade}`} className="min-w-0">
                <dt className="font-bold leading-snug" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-suave)' }}>
                  {e.rotulo}
                </dt>
                <dd className="whitespace-nowrap font-extrabold leading-none" style={{ fontSize: tamanhoQueCabe(ESCALA.linha, texto, folga), color: 'var(--tv-texto)' }}>
                  {texto}
                </dd>
              </div>
            )
          })}
        </dl>
      )}
    </Cartao>
  )
}

interface ItemDaLista {
  nome: string
  /** O que dá o tamanho da barra: R$ no ranking, metros nos produtos. */
  medida: number
  principal: string
  apoio: string
}

/**
 * Lista com barra: nome, barra do tamanho contra o maior, e o número.
 *
 * 🔴 NADA DE RETICÊNCIAS. Nome e número encolhem pelo comprimento
 * (`tamanhoQueCabe`) em vez de cortar: "Telha Termo…" lê como outro produto, e
 * "R$ 1.234.5…" como outro valor. E o "+N" conta pelo TOTAL: ninguém some calado
 * do ranking.
 */
function Lista({ itens, restoSingular, restoPlural }: { itens: ItemDaLista[]; restoSingular: string; restoPlural: string }) {
  const cabem = itens.length > MAX_LINHAS ? MAX_LINHAS - 1 : itens.length
  const listados = itens.slice(0, cabem)
  const resto = itens.length - listados.length
  const maior = Math.max(0, ...itens.map((i) => i.medida))
  return (
    // 🔴 AS COLUNAS SÃO DA LISTA, NÃO DA LINHA. Com uma grade por linha, a coluna
    // `auto` do valor tinha a largura do valor DAQUELA linha, e a barra de "0 m"
    // começava mais à direita que a de "70 m R$ 9.181" (visto no navegador): a
    // régua de comparação deixava de ser régua. Cada `li` é `display: contents`,
    // e nome, barra e valor caem nas colunas da lista.
    //
    // Sempre MAX_LINHAS linhas de grade: com dois vendedores, as linhas não
    // esticam até virar faixas de 150px com uma barra perdida no meio.
    <ol
      className="grid min-h-0 flex-1"
      style={{
        gridTemplateColumns: 'minmax(0, 1.25fr) minmax(0, 1fr) auto',
        gridTemplateRows: `repeat(${MAX_LINHAS}, minmax(0, 1fr))`,
        columnGap: MEDIDA.respiro,
        rowGap: VAO_LISTA,
      }}
    >
      {listados.map((item, i) => (
        <li key={`${item.nome}-${i}`} className="contents">
          <p className="min-w-0 self-center whitespace-nowrap font-extrabold leading-none" style={{ fontSize: tamanhoQueCabe(ESCALA.apoio, item.nome, FOLGA_NOME), color: 'var(--tv-texto)' }}>
            {item.nome}
          </p>{' '}
          <div className="min-w-0 self-center">
            <Barra fracao={maior > 0 ? item.medida / maior : 0} altura={ALTURA_BARRA} />
          </div>{' '}
          <p className="flex items-baseline justify-end self-center whitespace-nowrap leading-none" style={{ gap: '0.5em' }}>
            <span className="font-extrabold" style={{ fontSize: tamanhoQueCabe(ESCALA.apoio, item.principal, FOLGA_VALOR_LINHA), color: 'var(--tv-texto)' }}>
              {item.principal}
            </span>
            {item.apoio && (
              <>
                {' '}
                <span className="font-bold" style={{ fontSize: tamanhoQueCabe(ESCALA.apoio, item.apoio, FOLGA_VALOR_LINHA), color: 'var(--tv-suave)' }}>
                  {item.apoio}
                </span>
              </>
            )}
          </p>
        </li>
      ))}
      {resto > 0 && (
        <li className="flex min-h-0 items-center font-bold leading-none" style={{ gridColumn: '1 / -1', fontSize: MEDIDA.apoio, color: 'var(--tv-suave)' }}>
          +{inteiro(resto)} {resto === 1 ? restoSingular : restoPlural}
        </li>
      )}
    </ol>
  )
}
