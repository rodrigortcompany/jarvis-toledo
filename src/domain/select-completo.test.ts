import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

/**
 * CAMPO QUE O CÓDIGO LÊ E A QUERY NÃO TRAZ.
 *
 * 🔴 ESTA CLASSE DE BUG JÁ CUSTOU DUAS VEZES, e as duas passaram por todos os
 * testes:
 *
 *   08/08/2026 — a migration 049 fez `toledo_itens_pedido.maquina` viajar até a
 *     produção para a OP nascer na perfiladeira certa. Mas o `select` de
 *     `gerarOrdensProducao` não pedia a coluna. O cast devolvia `undefined`, a
 *     chave de agrupamento virava `${tipo}||` e a OP caía sempre no automático
 *     pelo tipo. A correção inteira era código morto, e o teste de ponta a ponta
 *     passou verde porque chamava `maquinaDoPerfil()` direto em vez de exercitar
 *     a função de verdade.
 *
 *   mesma data — `pesoFacesDoItem` lê `cor_superior`/`cor_inferior` e o select
 *     trazia só `cor`; `comprimentoEfetivoM` lê pingadeira e remonte e o select
 *     das medidas trazia só quantidade e comprimento. Cobrava-se 8,25 m e
 *     dava-se baixa de 8,00 m.
 *
 * Em JavaScript, campo ausente não dá erro: dá `undefined`, que vira 0 na conta
 * e `false` no booleano. Os dois lados ficam internamente coerentes e o número
 * sai errado em silêncio — que é o pior modo de falha deste sistema.
 *
 * Este teste lê o FONTE e confere que as colunas usadas estão sendo pedidas.
 * É grosseiro de propósito: não depende de banco, roda no gate de commit e
 * quebra na hora em que alguém mexer no select.
 */

const fonte = (caminho: string) => readFileSync(new URL(`../${caminho}`, import.meta.url), 'utf8')

/**
 * TODOS os `.select(...)` que seguem um `.from('<tabela>')` no arquivo.
 *
 * Devolve lista porque a mesma tabela é consultada em vários pontos (a de itens
 * do pedido aparece no insert, na leitura da OP e na tela). Quem chama procura
 * o select que interessa por uma coluna âncora — pegar "o primeiro" foi
 * justamente como a primeira versão deste teste olhou para o select errado.
 */
function selectsDe(codigo: string, tabela: string): string[] {
  const alvo = `.from('${tabela}')`
  const blocos: string[] = []
  let i = codigo.indexOf(alvo)
  while (i >= 0) {
    const j = codigo.indexOf('.select(', i)
    if (j >= 0) blocos.push(codigo.slice(j, j + 900))
    i = codigo.indexOf(alvo, i + alvo.length)
  }
  return blocos
}

/** O select que contém a coluna âncora — o que de fato alimenta aquele código. */
function selectComAncora(codigo: string, tabela: string, ancora: string): string {
  return selectsDe(codigo, tabela).find((b) => b.includes(ancora)) ?? ''
}

describe('a geração da OP pede tudo que ela lê', () => {
  const codigo = fonte('app/painel/pedidos/shared.ts')
  // Âncora: só a leitura da geração de OP pede `isolante_espessura_mm`.
  const sel = selectComAncora(codigo, 'toledo_itens_pedido', 'isolante_espessura_mm')

  it('o select dos itens existe', () => {
    expect(sel.length).toBeGreaterThan(0)
  })

  /** Perfil vendido — decide a perfiladeira. Sem ele a migration 049 é inútil. */
  it('pede `maquina` — senão a telha vai para a perfiladeira errada', () => {
    expect(sel).toContain('maquina')
  })

  /** `pesoFacesDoItem` lê os dois; só `cor` deixa a face de baixo no peso padrão. */
  it('pede as cores das DUAS faces — senão o aço do sanduíche sai errado', () => {
    expect(sel).toContain('cor_superior')
    expect(sel).toContain('cor_inferior')
  })

  /** `comprimentoEfetivoM` lê os cinco; faltando, cobra mais do que dá baixa. */
  it('pede pingadeira e remonte nas medidas — senão o estoque fica otimista', () => {
    for (const campo of ['pingadeira', 'pingadeira_tamanho_cm', 'remonte', 'remonte_posicao', 'remonte_tamanho_cm']) {
      expect(sel).toContain(campo)
    }
  })

  /**
   * TRAPEZIO_40 tem TRÊS perfiladeiras capazes. `escolherMaquina` devolve a
   * primeira da lista — sem ordem explícita, o perfil da OP era o que o Postgres
   * resolvesse devolver naquele dia.
   */
  it('as máquinas vêm em ordem definida, não na ordem do banco', () => {
    const selMaquinas = codigo.slice(codigo.indexOf(`.from('toledo_maquinas')`))
    expect(selMaquinas.slice(0, 400)).toContain(".order('nome')")
  })
})

describe('a reprecificação por troca de tabela pede o preço praticado', () => {
  const codigo = fonte('app/painel/crm/actions.ts')

  /**
   * Trocar "com papel / sem papel" preserva o ABATIMENTO que a vendedora deu.
   * Enquanto isso saía de `desconto_pct` — sempre 0 desde 08/08 — a troca
   * devolvia o item ao preço cheio e apagava o valor combinado com o cliente.
   */
  it('lê preco_metro e preco_cheio, não só o desconto', () => {
    const sel = selectComAncora(codigo, 'toledo_negocio_produtos', 'eletrostatica_preco_sup_m2')
    expect(sel).toContain('preco_metro')
    expect(sel).toContain('preco_cheio')
  })
})

describe('o orçamento do cliente pede o preço de tabela do item', () => {
  const codigo = fonte('app/painel/crm/shared.ts')

  /** Sem `preco_cheio` a proposta não tem como mostrar "Desconto: R$ x". */
  it('produtosDoNegocio traz preco_cheio', () => {
    expect(selectComAncora(codigo, 'toledo_negocio_produtos', 'quantidade_m')).toContain('preco_cheio')
  })

  /**
   * Espessura e cores montam a linha de especificação do impresso. Sem elas o
   * papel diz só "Telha Termo — TM 25/1020", e Termo 50 mm Amadeirado fica
   * indistinguível de Termo 30 mm Natural — R$ 44/m de diferença.
   */
  it('e traz a especificação que o papel imprime', () => {
    const sel = selectComAncora(codigo, 'toledo_negocio_produtos', 'quantidade_m')
    for (const c of ['espessura_mm', 'cor_interna', 'cor_externa']) expect(sel).toContain(c)
  })
})
