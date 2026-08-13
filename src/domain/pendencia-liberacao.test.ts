import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { situacaoLiberacao, estiloSelo, seloDocumento, aguardandoLiberacao } from './crm'

/**
 * "PENDENTE DE LIBERAÇÃO" SÓ VALE PARA VENDA FECHADA.
 *
 * 🔴 REGRA (Rodrigo, 05/08/2026): "por que tá pendente de liberação? Sendo que
 * a liberação só deve ocorrer quando tiver na etapa GANHO."
 *
 * A consulta do aviso era `.is('liberado_em', null)` — e orçamento, por
 * definição, tem `liberado_em` nulo. Todo orçamento do funil virava um aviso de
 * pendência, inclusive o recém-criado.
 *
 * ⚠️ O dano não é cosmético: com 2 mil orçamentos por mês seriam 2 mil avisos.
 * Quem olha a pilha para de olhar, e a venda que está DE FATO travada no
 * financeiro some no meio. Aviso que grita sempre não avisa nada.
 */

describe('pendência de liberação exige etapa GANHO', () => {
  it('orçamento em negociação NÃO está pendente de liberação', () => {
    for (const etapa of ['LEAD', 'PROSPECTANDO', 'ORCAMENTO', 'NEGOCIACAO'] as const) {
      expect(situacaoLiberacao({ etapa, temPedido: true, liberadoEm: null })).toBe('N_A')
    }
  })

  it('só VENDIDO sem liberação é AGUARDANDO', () => {
    expect(situacaoLiberacao({ etapa: 'VENDIDO', temPedido: true, liberadoEm: null })).toBe('AGUARDANDO')
  })

  it('VENDIDO já liberado virou pedido, não pendência', () => {
    expect(situacaoLiberacao({ etapa: 'VENDIDO', temPedido: true, liberadoEm: '2026-08-04T10:00:00Z' })).toBe('LIBERADO')
  })

  it('o SELO do card conta a mesma história do aviso', () => {
    // As duas telas não podem discordar: o card diz "Orçamento" e o canto da
    // tela dizia "pendente de liberação" para o MESMO documento.
    expect(estiloSelo(seloDocumento({ etapa: 'ORCAMENTO', numero: 10002, liberadoEm: null }))?.pulsa).toBe(false)
    expect(estiloSelo(seloDocumento({ etapa: 'VENDIDO', numero: 10001, liberadoEm: null }))?.pulsa).toBe(true)
  })

  it('a CONSULTA do aviso filtra por etapa VENDIDO, não só por liberado_em', () => {
    const src = readFileSync(join(__dirname, '..', 'app/painel/avisos.tsx'), 'utf8')
    const bloco = src.slice(src.indexOf('async function pendentesDeLiberacao'), src.indexOf('async function pedidosSaindoComSaldo'))
    expect(bloco).toContain("eq('etapa', 'VENDIDO')")
    // E continua exigindo que ainda não tenha sido liberado. Em 13/08 a
    // interseção passou a ser feita pelo banco (`!inner`), então o campo é
    // qualificado pelo embed — a exigência é a mesma, a escrita é que mudou.
    expect(bloco).toContain("is('pedido.liberado_em', null)")
    // 🔴 E, desde 13/08, quem DECIDE é o domínio. Esta é a asserção que faltava
    // em 05/08: a regra estava escrita neste arquivo de teste e as telas a
    // reimplementavam em SQL, cada uma do seu jeito. Foi por aí que o bug voltou.
    expect(bloco).toContain('aguardandoLiberacao(')
  })
})

describe('a lista de quem aguarda liberação', () => {
  /**
   * 🔴 A regra existia como TEXTO NESTE ARQUIVO e a consulta do cockpit era
   * montada inline, sem passar por ela. Resultado em 13/08/2026: o cockpit
   * anunciava "5 orçamentos aguardando sua liberação" e só UM tinha sido ganho
   * — inclusive um de R$ 5,76 milhões que ninguém fechou.
   *
   * Regra que não é código vale onde alguém lembrou.
   */
  it('só entra quem foi GANHO e ainda não foi liberado', () => {
    const r = aguardandoLiberacao([
      { pedido_id: 'p1', etapa: 'VENDIDO', liberado_em: null },
      { pedido_id: 'p2', etapa: 'ORCAMENTO', liberado_em: null },
      { pedido_id: 'p3', etapa: 'NEGOCIACAO', liberado_em: null },
      { pedido_id: 'p4', etapa: 'VENDIDO', liberado_em: '2026-08-04T18:50:00Z' },
    ])
    expect(r).toEqual(['p1'])
  })

  it('lista vazia não quebra', () => {
    expect(aguardandoLiberacao([])).toEqual([])
  })

  /** Perdido não aguarda nada — a venda não aconteceu. */
  it('perdido fica de fora', () => {
    expect(aguardandoLiberacao([{ pedido_id: 'p1', etapa: 'PERDIDO', liberado_em: null }])).toEqual([])
  })

  /**
   * ⚠️ A guarda de `avisos.tsx` (acima neste arquivo) existe desde 05/08 e não
   * cobria o cockpit — que é exatamente por onde o bug voltou. Toda tela que
   * monta a fila passa a ser conferida aqui.
   */
  it('o COCKPIT usa a regra de domínio, não uma consulta própria', () => {
    const src = readFileSync(join(__dirname, '..', 'app/painel/financeiro/page.tsx'), 'utf8')
    // Recorta pelos marcadores; se algum sumir, a guarda acusa em vez de passar vazia.
    const ini = src.indexOf('Fila de liberação')
    const fim = src.indexOf('Semáforo')
    expect(ini, 'o bloco "Fila de liberação" sumiu do cockpit').toBeGreaterThan(-1)
    expect(fim).toBeGreaterThan(ini)
    const bloco = src.slice(ini, fim)
    // As duas metades da regra, DENTRO do bloco: só negócio ganho, e a decisão é do domínio.
    expect(bloco).toContain("eq('etapa', 'VENDIDO')")
    expect(bloco).toContain('aguardandoLiberacao(')
  })
})

describe('a fila mostra o que hoje obriga a abrir o pedido', () => {
  /**
   * ⚠️ A montagem (`linhasFila`) e o RENDER da fila ficam em METADES DIFERENTES
   * do arquivo agora. `blocoMontagem` reaproveita o mesmo recorte do teste
   * acima (`Fila de liberação` .. `Semáforo`) — é onde `conferirEntrada` e
   * `bloqueiaLiberacao` são de fato CHAMADAS. `blocoRenderFila` é outro
   * recorte, depois do Semáforo, cobrindo só a tabela — é onde o resultado
   * dessas chamadas é EXIBIDO. Testar a coisa errada no recorte errado passa
   * por acidente (a asserção nunca olha pro texto que deveria vigiar).
   */
  const blocoMontagem = () => {
    const src = readFileSync(join(__dirname, '..', 'app/painel/financeiro/page.tsx'), 'utf8')
    const ini = src.indexOf('Fila de liberação')
    const fim = src.indexOf('Semáforo')
    expect(ini, 'o bloco "Fila de liberação" sumiu do cockpit').toBeGreaterThan(-1)
    expect(fim).toBeGreaterThan(ini)
    return src.slice(ini, fim)
  }

  const blocoRenderFila = () => {
    const src = readFileSync(join(__dirname, '..', 'app/painel/financeiro/page.tsx'), 'utf8')
    const ini = src.indexOf('LIBERAR PEDIDO')
    // ⚠️ Âncora de COMENTÁRIO, não de className. O recorte anterior terminava
    // num `mb-4 grid grid-cols-2…`: trocar o grid dos KPIs de 4 para 3 colunas
    // — refatoração inocente — derrubava esta guarda com "-1 não é maior que
    // 278", e guarda que quebra por motivo cosmético ensina a apagar guarda.
    const fim = src.indexOf('── KPIs ──')
    expect(ini, 'o bloco "LIBERAR PEDIDO" sumiu do cockpit').toBeGreaterThan(-1)
    expect(fim, 'a âncora de fim ("── KPIs ──") sumiu do cockpit').toBeGreaterThan(ini)
    return src.slice(ini, fim)
  }

  /**
   * Se alguém reescrever a montagem e voltar a decidir "trava" ou "situação da
   * entrada" com um `if` improvisado em vez de chamar o domínio, a guarda acusa.
   */
  it('a montagem chama conferirEntrada e bloqueiaLiberacao — não decide sozinha', () => {
    const bloco = blocoMontagem()
    expect(bloco).toContain('conferirEntrada(')
    expect(bloco).toContain('bloqueiaLiberacao(')
  })

  /**
   * ⚠️ Frágil por natureza (procura padrões de texto, não AST), mas barata: as
   * três strings abaixo são o jeito mais comum de alguém recalcular saldo/pago
   * direto no JSX em vez de usar o que o domínio já devolveu. Se um dia isso
   * gerar falso positivo legítimo, ajuste o padrão — não apague a guarda.
   */
  it('o render da fila não soma nem subtrai dinheiro por conta própria', () => {
    const bloco = blocoRenderFila()
    expect(bloco).not.toContain('Math.max(0,')
    expect(bloco).not.toContain('.reduce(')
    // ⚠️ `' - pago'` NÃO servia: o render usa `p.pago`, então a reescrita
    // natural — `reais(p.total - p.pago)` — contém `' - p.pago'` e passava
    // ilesa. A asserção só pegaria uma variável nua que não existe naquele
    // escopo: uma guarda incapaz de ficar vermelha. Estes casam com os campos
    // que a fila de fato tem em mãos.
    for (const conta of ['p.total -', '- p.pago', 'p.pago -', '- p.total', 'p.total +', 'p.pago +']) {
      expect(bloco, `conta de dinheiro no render da fila: "${conta}"`).not.toContain(conta)
    }
  })
})

describe('a liberação sai do detalhe do pedido — só o cockpit decide', () => {
  /**
   * 🔴 UM ENDEREÇO PARA A DECISÃO.
   *
   * Liberar manda cortar bobina. Dois botões em duas telas é o padrão de caminho
   * paralelo que custou quatro correções na semana de 11 a 13/08 — um deles
   * sempre acaba com uma regra a menos.
   *
   * O detalhe continua sendo onde se CONFERE; o cockpit é onde se DECIDE.
   */
  it('o detalhe do pedido não libera — só o cockpit', () => {
    const src = readFileSync(join(__dirname, '..', 'app/painel/pedidos/[id]/detalhe.tsx'), 'utf8')
    // Mais forte que o mínimo do plano (`not.toContain('action={liberarPedido}')`):
    // o identificador inteiro não pode sobrar. Se o import ficar, alguém religa
    // o botão em segundos.
    expect(src).not.toContain('liberarPedido')
  })

  /** ⚠️ O override de produção é OUTRA ação e continua onde está. */
  it('o override de produção continua no detalhe', () => {
    const src = readFileSync(join(__dirname, '..', 'app/painel/pedidos/[id]/detalhe.tsx'), 'utf8')
    expect(src).toContain('enviarParaProducao')
  })
})

describe('contas a receber usa a regra de domínio para a tarja de liberação', () => {
  /**
   * Mesma família das guardas acima: a tarja pode até repetir a CONSULTA da
   * fila do cockpit (decisão do controlador — três lugares, mesma regra, sem
   * helper novo agora), mas a decisão de quem aguarda tem que passar por
   * `aguardandoLiberacao`. Um `filter` com a regra reescrita à mão é o bug que
   * esta spec inteira existe para matar.
   *
   * Recorte ancorado em comentários escritos no próprio bloco — não em
   * `className`, que é a parte mais frágil das guardas que já existem.
   */
  it('a tarja usa aguardandoLiberacao, não uma consulta com regra própria', () => {
    const src = readFileSync(join(__dirname, '..', 'app/painel/financeiro/a-receber/page.tsx'), 'utf8')
    const ini = src.indexOf('Tarja: aguardando liberação')
    const fim = src.indexOf('fim da tarja')
    expect(ini, 'o bloco da tarja sumiu de contas a receber').toBeGreaterThan(-1)
    expect(fim).toBeGreaterThan(ini)
    const bloco = src.slice(ini, fim)
    expect(bloco).toContain("eq('etapa', 'VENDIDO')")
    expect(bloco).toContain('aguardandoLiberacao(')
  })
})
