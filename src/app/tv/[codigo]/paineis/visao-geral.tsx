'use client'

import type { DadosTv } from '@/app/api/tv/[codigo]/payload'
import { MAX_LINHAS_LISTA } from '@/domain/visao-geral'
import {
  Barra,
  Cartao,
  ESCALA,
  FraseDeEstado,
  MEDIDA,
  MolduraPainel,
  Rotulo,
  brilho,
  corDoResultado,
  inteiro,
  moeda,
  tamanhoQueCabe,
} from '@/app/tv/[codigo]/paineis/base'

type Visao = NonNullable<DadosTv['visaoGeral']>

/**
 * Até quantos caracteres o nome fica em 32px na coluna do nome. A coluna tem
 * ~285px em 1080p com o valor mais largo do ranking ("R$ 100.000 12 vendas"):
 * 14 caracteres de Archivo 800 a 32px cabem com folga; "Vera Vendas (teste)"
 * (19) encolhe para ~24px em vez de passar por cima da barra (revisão de 14/09).
 */
const FOLGA_NOME = 14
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
 * 🔴 A ORDEM E O CORTE VÊM DO SERVIDOR (`agregarVisaoGeral` e
 * `cortarParaParede`): do maior para o menor, e só as linhas que cabem, com a
 * contagem do resto. O painel não reordena nem corta — reordenar aqui seria uma
 * segunda regra de "mais vendido", e cortar aqui deixaria no JSON público quem
 * a tela esconde.
 *
 * Neon nos dois números de cima (quantidade e total), só quando há venda
 * (`corDoResultado` + `brilho`), e nas barras. Nas listas o número fica branco:
 * cinco linhas acesas viravam uma parede de brilho sem ponto de chegada.
 */
export function PainelVisaoGeral({ d }: { d: Visao }) {
  // Ordenado do mais vendido para o menos: se o primeiro tem zero metros,
  // nenhum vendeu — o catálogo com zeros não é ranking, é "nada vendido".
  const algumProdutoVendido = d.porProduto.itens.length > 0 && d.porProduto.itens[0].metros > 0
  return (
    <MolduraPainel chave="VISAO_GERAL">
      <div className="grid h-full min-h-0 grid-cols-2" style={{ gridTemplateRows: 'auto minmax(0, 1fr)', gap: MEDIDA.espaco }}>
        <Vendas vendas={d.vendas} />
        <Estoque estoque={d.estoque} lancado={d.estoqueLancado} />
        <Cartao>
          <Rotulo>Vendas por vendedor no mês</Rotulo>
          {d.porVendedor.itens.length === 0 ? (
            <FraseDeEstado bom={false}>Nenhuma venda fechada no mês</FraseDeEstado>
          ) : (
            <Lista
              itens={d.porVendedor.itens.map((v) => ({
                nome: v.nome,
                medida: v.valor,
                valor: moeda(v.valor),
                apoio: `${inteiro(v.quantidade)} ${v.quantidade === 1 ? 'venda' : 'vendas'}`,
              }))}
              alem={d.porVendedor.alem}
              restoSingular="outro vendedor"
              restoPlural="outros vendedores"
            />
          )}
        </Cartao>
        <Cartao>
          <Rotulo>Produtos mais vendidos no mês</Rotulo>
          {!algumProdutoVendido ? (
            <FraseDeEstado bom={false}>Nenhum produto vendido no mês</FraseDeEstado>
          ) : (
            <Lista
              // 🔴 Produto que não vendeu: "0 m" e nada mais. "R$ 0" ao lado leria
              // como venda de valor zero — a regra do "—" do funil.
              itens={d.porProduto.itens.map((p) => ({ nome: p.nome, medida: p.metros, valor: inteiro(p.metros), unidade: 'm', apoio: p.valor > 0 ? moeda(p.valor) : '' }))}
              alem={d.porProduto.alem}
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
 * a barra do time (quem tem meta individual) e diz isso quando os números
 * divergem. Sem a frase, a mesma parede diria dois totais diferentes para
 * "vendido no mês" — ver o topo de `domain/visao-geral.ts`.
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
            className="tv-num"
            style={{ fontSize: tamanhoQueCabe(ESCALA.cartao, quantidade, FOLGA_QUANTIDADE), color: corDoResultado(vendas.quantidade), textShadow: brilho(corDoResultado(vendas.quantidade)) }}
          >
            {quantidade}
          </span>{' '}
          {/* O espaço acima herda o tamanho do parágrafo e some ao lado do número
              de 107px ("2vendas", visto no navegador) — a margem é que separa. */}
          <span className="tv-mono font-medium uppercase tracking-[0.18em]" style={{ fontSize: MEDIDA.rotulo, color: 'var(--tv-suave)', marginLeft: '0.4em' }}>
            {vendas.quantidade === 1 ? 'venda' : 'vendas'}
          </span>
        </p>
        <div className="min-w-0 text-right">
          <p
            className="tv-num whitespace-nowrap leading-none"
            style={{ fontSize: tamanhoQueCabe(ESCALA.destaque, total, FOLGA_TOTAL), color: corDoResultado(vendas.valor), textShadow: brilho(corDoResultado(vendas.valor)) }}
          >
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

/**
 * O estoque de agora, uma coluna por categoria, cada uma na sua unidade.
 *
 * 🔴 ESTOQUE NUNCA LANÇADO NÃO É "0 kg" (revisão de 14/09): em 13/09 não havia
 * nenhuma movimentação e os 14 materiais estavam em zero, com a fábrica
 * produzindo telha. A tela diz "Não lançado no sistema", em cor neutra.
 *
 * Um tamanho só para os números da linha, calculado pelo texto mais longo: com
 * tamanho por coluna, "12.345 kg" encolhido ao lado de "30 un" cheio fazia o
 * maior estoque parecer o menor.
 */
function Estoque({ estoque, lancado }: { estoque: Visao['estoque']; lancado: boolean }) {
  const colunas = estoque.slice(0, MAX_CATEGORIAS)
  const textos = colunas.map((e) => `${inteiro(e.quantidade)} ${e.unidade}`.trim())
  const maisLongo = textos.reduce((a, t) => (t.length > a.length ? t : a), '')
  const tamanho = tamanhoQueCabe(ESCALA.linha, maisLongo, FOLGA_LINHA_ESTOQUE / Math.max(1, colunas.length))
  return (
    <Cartao>
      <Rotulo>Estoque agora</Rotulo>
      {!lancado ? (
        // Curta de propósito: o rótulo já diz "Estoque agora", e a frase inteira
        // ("Estoque ainda não lançado no sistema") quebrava em duas linhas de 56px
        // e virava o texto mais pesado da tela, acima dos números (visto em 1080p).
        <FraseDeEstado bom={false}>Não lançado no sistema</FraseDeEstado>
      ) : colunas.length === 0 ? (
        <FraseDeEstado bom={false}>Nenhum material ativo no estoque</FraseDeEstado>
      ) : (
        <dl className="grid min-w-0 items-end" style={{ gridTemplateColumns: `repeat(${colunas.length}, minmax(0, 1fr))`, gap: MEDIDA.respiro }}>
          {colunas.map((e, i) => (
            <div key={`${e.rotulo}-${e.unidade}-${i}`} className="min-w-0">
              <dt className="font-bold leading-snug" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-suave)' }}>
                {e.rotulo}
              </dt>
              <dd className="whitespace-nowrap leading-none" style={{ color: 'var(--tv-texto)' }}>
                <span className="tv-num" style={{ fontSize: tamanho }}>
                  {inteiro(e.quantidade)}
                </span>
                {e.unidade && (
                  <>
                    {' '}
                    <span className="tv-mono font-medium" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-suave)' }}>
                      {e.unidade}
                    </span>
                  </>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </Cartao>
  )
}

interface ItemDaLista {
  nome: string
  /** O que dá o tamanho da barra: R$ no ranking, metros nos produtos. */
  medida: number
  /** O número da linha, em Bebas. */
  valor: string
  /** Unidade em mono minúscula, FORA do Bebas: Bebas só tem maiúscula, e "44 M" leria como 44 milhões. */
  unidade?: string
  apoio: string
}

/**
 * Lista com barra: nome, barra do tamanho contra o maior, e o número.
 *
 * 🔴 NADA DE RETICÊNCIAS. Nome e número encolhem pelo comprimento
 * (`tamanhoQueCabe`) em vez de cortar: "Telha Termo…" lê como outro produto, e
 * "R$ 1.234.5…" como outro valor. E o "+N" é a contagem que o servidor mandou:
 * ninguém some calado do ranking.
 *
 * A barra mede contra o maior DAS LINHAS MOSTRADAS — como a lista vem ordenada,
 * é o primeiro, que é também o maior de todos.
 */
function Lista({ itens, alem, restoSingular, restoPlural }: { itens: ItemDaLista[]; alem: number; restoSingular: string; restoPlural: string }) {
  const maior = Math.max(0, ...itens.map((i) => i.medida))
  return (
    // 🔴 AS COLUNAS SÃO DA LISTA, NÃO DA LINHA. Com uma grade por linha, a coluna
    // `auto` do valor tinha a largura do valor DAQUELA linha, e a barra de "0 m"
    // começava mais à direita que a de "70 m R$ 9.181" (visto no navegador): a
    // régua de comparação deixava de ser régua — e a barra do 2º lugar podia
    // sair maior que a do 1º. Cada `li` é `display: contents`, e nome, barra e
    // valor caem nas colunas da lista.
    //
    // Sempre MAX_LINHAS_LISTA linhas de grade: com dois vendedores, as linhas não
    // esticam até virar faixas de 150px com uma barra perdida no meio.
    <ol
      className="grid min-h-0 flex-1"
      style={{
        gridTemplateColumns: 'minmax(0, 1.6fr) minmax(0, 0.9fr) auto',
        gridTemplateRows: `repeat(${MAX_LINHAS_LISTA}, minmax(0, 1fr))`,
        columnGap: MEDIDA.respiro,
        rowGap: VAO_LISTA,
      }}
    >
      {itens.map((item, i) => (
        <li key={`${item.nome}-${i}`} className="contents">
          <p
            className="min-w-0 self-center whitespace-nowrap font-extrabold leading-none"
            style={{ fontSize: tamanhoQueCabe(ESCALA.apoio, item.nome, FOLGA_NOME), color: 'var(--tv-texto)' }}
          >
            {item.nome}
          </p>{' '}
          <div className="min-w-0 self-center">
            <Barra fracao={maior > 0 ? item.medida / maior : 0} altura={ALTURA_BARRA} />
          </div>{' '}
          <p className="flex items-baseline justify-end self-center whitespace-nowrap leading-none" style={{ gap: '0.5em' }}>
            <span className="tv-num" style={{ fontSize: tamanhoQueCabe(ESCALA.linha, item.valor, FOLGA_VALOR_LINHA), color: 'var(--tv-texto)' }}>
              {item.valor}
            </span>
            {item.unidade && (
              <>
                {' '}
                <span className="tv-mono font-medium" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-texto)' }}>
                  {item.unidade}
                </span>
              </>
            )}
            {item.apoio && (
              <>
                {' '}
                <span className="tv-mono font-medium" style={{ fontSize: tamanhoQueCabe(ESCALA.apoio, item.apoio, FOLGA_VALOR_LINHA), color: 'var(--tv-suave)' }}>
                  {item.apoio}
                </span>
              </>
            )}
          </p>
        </li>
      ))}
      {alem > 0 && (
        <li className="flex min-h-0 items-center font-bold leading-none" style={{ gridColumn: '1 / -1', fontSize: MEDIDA.apoio, color: 'var(--tv-suave)' }}>
          +{inteiro(alem)} {alem === 1 ? restoSingular : restoPlural}
        </li>
      )}
    </ol>
  )
}
