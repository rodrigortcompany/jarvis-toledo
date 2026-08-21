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
 *
 * ⚠️ O recorte é pelo LITERAL DE STRING do `.select(...)`, nunca por uma janela
 * de caracteres fixa. Uma janela fixa de 900 chars já produziu falso positivo
 * de verdade: em `dados.ts` as sete leituras ficam em linhas curtas e
 * consecutivas, então a janela de uma tabela invadia o select da tabela
 * SEGUINTE — os testes que diziam guardar `criado_em` de `toledo_negocios` e
 * de `toledo_pedidos` passavam verdes mesmo com a coluna removida do select
 * real, porque `criado_em` reaparecia vindo do vizinho. Se alguém
 * "simplificar" isto de volta para uma janela fixa, o mesmo furo volta.
 */
function selectsDe(codigo: string, tabela: string): string[] {
  const alvo = `.from('${tabela}')`
  const blocos: string[] = []
  let i = codigo.indexOf(alvo)
  while (i >= 0) {
    const j = codigo.indexOf('.select(', i)
    if (j >= 0) {
      const literal = literalDoSelect(codigo, j + '.select('.length)
      if (literal !== null) blocos.push(literal)
    }
    i = codigo.indexOf(alvo, i + alvo.length)
  }
  return blocos
}

/**
 * Acha a aspa de abertura do argumento do `.select(` — pode vir depois de
 * espaço ou quebra de linha, como nos selects quebrados em várias linhas — e
 * devolve tudo até a aspa de FECHAMENTO correspondente (mesmo tipo de aspa),
 * sem incluir as aspas.
 *
 * Não corta no primeiro `)`: o select do Supabase aceita recurso embutido com
 * parêntese — `.select('id, cliente:toledo_clientes(nome)')` — e cortar no
 * primeiro `)` truncaria o literal no meio. O literal de string é o recorte
 * certo porque é exatamente o que o Supabase manda para o Postgres.
 */
function literalDoSelect(codigo: string, inicio: number): string | null {
  let k = inicio
  while (k < codigo.length && /\s/.test(codigo[k])) k++
  const aspa = codigo[k]
  if (aspa !== "'" && aspa !== '"' && aspa !== '`') return null
  let fim = k + 1
  while (fim < codigo.length && codigo[fim] !== aspa) {
    fim += codigo[fim] === '\\' ? 2 : 1
  }
  return fim < codigo.length ? codigo.slice(k + 1, fim) : null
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

describe('o espelho do orçamento pede o custo congelado que vai atravessar', () => {
  const codigo = fonte('app/painel/crm/sincronizar-orcamento.ts')

  /**
   * `custo_liquido_m`/`custo_bruto_m` saem daqui direto para o `insert` de
   * `toledo_itens_pedido` (ver comentário "O CUSTO ATRAVESSA" mais abaixo no
   * mesmo arquivo) — nenhum recálculo entre um e outro. Se o select esquecer
   * uma das duas colunas, o campo chega `undefined`, vira `null` no item, e o
   * DRE (próxima fatia) volta a ler o cadastro de HOJE em todo item novo — a
   * mesma distorção de margem que a migration 063 existe para fechar. `tsc`,
   * `npm test` e `npm run qa` passam limpos com a coluna faltando: é exatamente
   * a classe de bug que este arquivo cobre.
   */
  it('pede custo_liquido_m e custo_bruto_m — senão o custo para no orçamento', () => {
    const sel = selectComAncora(codigo, 'toledo_negocio_produtos', 'subtotal')
    expect(sel.length).toBeGreaterThan(0)
    expect(sel).toContain('custo_liquido_m')
    expect(sel).toContain('custo_bruto_m')
  })
})

describe('o painel comercial pede tudo que ele lê', () => {
  const codigo = fonte('app/painel/comercial/painel/dados.ts')

  it('negócio traz o tipo de funil e as datas de fecho', () => {
    const sel = selectComAncora(codigo, 'toledo_negocios', 'valor_estimado')
    for (const c of ['tipo_funil', 'ganho_em', 'perdido_em', 'motivo_perda', 'criado_em', 'pedido_id']) expect(sel).toContain(c)
  })

  /** Sem `vendido_em` o faturamento volta a divergir do DRE (Task 1). */
  it('pedido traz as três datas da competência', () => {
    const sel = selectComAncora(codigo, 'toledo_pedidos', 'valor_total')
    for (const c of ['liberado_em', 'vendido_em', 'criado_em']) expect(sel).toContain(c)
  })

  it('atividade traz negócio e as datas que a põem no período', () => {
    const sel = selectComAncora(codigo, 'toledo_atividades_crm', 'concluida')
    for (const c of ['negocio_id', 'concluida_em', 'data_tarefa']) expect(sel).toContain(c)
  })

  /** Sem duração, toda ligação vira "não verificável" e o indicador zera. */
  it('ligação traz a duração', () => {
    expect(selectComAncora(codigo, 'toledo_ligacoes', 'usuario_id')).toContain('duracao_seg')
  })
})

/**
 * 🔴 CAMPO QUE O CÓDIGO GRAVA E A TABELA NÃO TEM.
 *
 * A irmã do bug que este arquivo já cobre — só que na ESCRITA, e mais cruel:
 * no `select`, campo a mais é ignorado; no `insert`, ele derruba a operação
 * inteira.
 *
 * 13/08/2026: `sincronizarOrcamentoDoNegocio` gravava `cidade` em
 * `toledo_clientes`, que não tem essa coluna. O client do Supabase não lança —
 * devolve `{data: null, error}` — e o código fazia `if (!novo) return` sem olhar
 * o erro. A função saía calada: sem número de orçamento, sem mover a etapa, sem
 * registro nenhum. A vendedora anexava o produto, imprimia a proposta SEM NÚMERO
 * e o card ficava parado em "Novo lead".
 *
 * Só acontecia com contato avulso — quem já tinha `cliente_id` nunca passava por
 * ali. Por isso os outros orçamentos saíram e este não, e por isso ninguém viu.
 */
describe('o que se grava em toledo_clientes existe na tabela', () => {
  // Colunas reais de `toledo_clientes` (migration 001 + posteriores).
  const COLUNAS = ['id', 'tipo', 'nome', 'cpf_cnpj', 'telefones', 'email', 'vendedor_dono_id', 'created_at']

  const inserts = (codigo: string): string[] => {
    const alvo = "from('toledo_clientes')"
    const achados: string[] = []
    let i = codigo.indexOf(alvo)
    while (i >= 0) {
      const j = codigo.indexOf('.insert(', i)
      // Só o insert que pertence a ESTE `from` — o próximo `from` encerra o bloco.
      const fim = codigo.indexOf(alvo, i + alvo.length)
      if (j >= 0 && (fim < 0 || j < fim)) achados.push(codigo.slice(j, codigo.indexOf('})', j) + 2))
      i = fim
    }
    return achados
  }

  it('o espelho do orçamento só grava coluna que existe', () => {
    for (const bloco of inserts(fonte('app/painel/crm/sincronizar-orcamento.ts'))) {
      // Cada `nome:` no corpo do insert tem que ser uma coluna de verdade.
      for (const [, campo] of bloco.matchAll(/^\s{6,}(\w+):/gm)) {
        expect(COLUNAS, `\`${campo}\` não é coluna de toledo_clientes — o insert inteiro falha`).toContain(campo)
      }
    }
  })
})
