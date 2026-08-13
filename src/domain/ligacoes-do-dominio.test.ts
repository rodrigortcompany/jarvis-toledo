import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

/**
 * REGRA DE DOMÍNIO QUE NINGUÉM CHAMA É REGRA QUE NÃO VALE.
 *
 * 🔴 Os quatro bugs corrigidos em 08/08/2026 eram todos de LIGAÇÃO, não de
 * lógica. A função existia, estava certa, estava testada — e o caminho real não
 * passava por ela. Nenhum teste de unidade acusa isso, porque cada peça está
 * correta sozinha.
 *
 * Este arquivo confere o FIO: que o caminho de produção chama o que deve.
 * É checagem de texto-fonte, grosseira de propósito — não depende de banco nem
 * de sessão, roda no gate de commit e quebra no instante em que alguém desligar
 * um dos fios.
 *
 * Companheiro de `select-completo.test.ts`, que cobre a outra metade da mesma
 * família: campo que o código lê e a query não traz.
 */

const fonte = (caminho: string) => readFileSync(new URL(`../${caminho}`, import.meta.url), 'utf8')

describe('a face pintável conhece o TIPO da telha, não só a cor da bobina', () => {
  /**
   * `facesPintaveis` (domain/eletrostatica) só olha se a bobina é natural.
   * No TERMOFORRO a chapa de baixo é o forro acabado — passava na regra da
   * chapa nua, entrava na composição com margem (+R$ 18/m) e saía impressa
   * para o cliente como "Pintura eletrostática: FACE INFERIOR".
   *
   * `facesPintaveisDoTipo` combina as duas regras. Estava escrita e testada
   * desde 07/08 e não era chamada em lugar nenhum.
   */
  /**
   * ⚠️ O PARÊNTESE É O TESTE.
   *
   * A primeira versão conferia só `'facesPintaveisDoTipo'` e passava verde com
   * a função desligada — a linha de `import` contém o nome. Estava provando que
   * o símbolo foi importado, não que alguém o chama. Descoberto no ciclo
   * vermelho-verde: quebrei a chamada e o teste não mordeu.
   */
  it('a TELA combina cor com tipo', () => {
    const tela = fonte('app/painel/crm/[id]/painel-negocio.tsx')
    expect(tela).toContain('facesPintaveisDoTipo(')
  })

  it('o SERVIDOR combina cor com tipo — fail-closed vale nos dois lados', () => {
    const servidor = fonte('app/painel/crm/actions.ts')
    expect(servidor).toContain('facesPintaveisDoTipo(')
  })
})

describe('a alçada não barra a venda — o mínimo é a única parede', () => {
  const servidor = fonte('app/painel/crm/actions.ts')

  /**
   * As 4 vendedoras têm `alcada_desconto_pct = 0`, e `tetoEfetivo` trata 0 como
   * teto zero (só `null` é "sem limite"). Como o servidor DEDUZ o percentual do
   * valor digitado, qualquer centavo abaixo do ideal virava "você não tem
   * alçada" — enquanto a tela anunciava um mínimo bem mais baixo.
   *
   * Rodrigo, 08/08/2026: "travar no valor mínimo e não conseguir abaixar mais
   * do que aquilo". UMA parede.
   */
  it('estouro de alçada não vira `return` de erro', () => {
    // O padrão antigo: `const va = validarDesconto(...)` seguido de
    // `if (!va.ok) return { ok: false, erro: va.motivo }`.
    expect(servidor).not.toContain('if (!va.ok) return')
  })

  it('mas a alçada continua sendo avaliada — não foi apagada, foi despromovida', () => {
    expect(servidor).toContain('validarDesconto(')
    expect(servidor).toContain('estouraAlcada')
  })

  it('e o mínimo continua barrando, nos dois caminhos', () => {
    // Adicionar e editar. Se um dos dois sumir, a trava vira meia trava.
    const ocorrencias = servidor.split('validarPrecoPraticado').length - 1
    expect(ocorrencias).toBeGreaterThanOrEqual(2)
  })
})

describe('trocar com/sem papel preserva o que foi negociado', () => {
  const servidor = fonte('app/painel/crm/actions.ts')

  /**
   * A reprecificação preservava a negociação lendo `desconto_pct` — sempre 0
   * desde 08/08, porque a negociação passou a viver no VALOR. Uma tecla
   * devolvia todos os itens ao preço cheio, PARA CIMA, e o aviso dizia
   * "N produtos repreçados" como se fosse sucesso.
   */
  it('grava o valor recalculado, nunca o preço cheio cru', () => {
    const i = servidor.indexOf('reprecados++')
    const bloco = servidor.slice(Math.max(0, i - 2000), i)
    expect(bloco).toContain('novoPraticado')
    expect(bloco).not.toContain('preco_metro: comTinta.cheio')
  })

  it('o abatimento sai do preço praticado, resolvendo os dois formatos', () => {
    expect(servidor).toContain('precoPraticado(')
  })
})

describe('a OP nasce na perfiladeira que foi vendida', () => {
  const producao = fonte('app/painel/pedidos/shared.ts')

  /**
   * `maquinaDoPerfil` devolve null para perfil parado/desativado de propósito:
   * mandar para outra máquina é decisão do PCP, não silêncio. O fallback por
   * tipo só existe para item livre e pedido anterior à migration 049.
   */
  it('a escolha passa pelo perfil antes de cair no automático por tipo', () => {
    expect(producao).toContain('maquinaDoPerfil(')
    expect(producao).toContain('escolherMaquina(')
  })

  it('o perfil também é gravado no pedido manual e na importação', () => {
    const i = producao.indexOf("from('toledo_itens_pedido')")
    expect(producao.slice(i, i + 1200)).toContain('maquina:')
  })
})

describe('quem libera vê o que foi combinado na venda', () => {
  const detalhe = fonte('app/painel/pedidos/[id]/detalhe.tsx')

  /**
   * 🔴 A entrada tem DOIS donos, de propósito: a vendedora registra o COMBINADO
   * ao marcar Ganho; o financeiro registra o RECEBIDO, com comprovante. Promessa
   * e fato.
   *
   * Até 13/08/2026 os dois números não se falavam — o financeiro clicava
   * "Liberar mesmo assim" sem ver o que tinha sido vendido. Liberar manda cortar
   * bobina: é irreversível, e o dado tem que estar na cara de quem decide.
   */
  it('a tela confere o combinado contra o recebido', () => {
    expect(detalhe).toContain('conferirEntrada(')
  })

  /** O select tem que trazer o combinado, senão a conferência compara com nada. */
  it('o combinado vem do banco', () => {
    expect(detalhe).toContain('entrada_valor')
    expect(detalhe).toContain('fechamento_forma_pagamento')
  })

  /**
   * ⚠️ São DOIS caminhos que liberam: o botão do financeiro e o override do
   * envio para produção. Avisar só num deixa o outro decidindo às cegas.
   */
  it('o aviso aparece nos dois caminhos que liberam', () => {
    const ocorrencias = detalhe.split("entrada.situacao === 'ABAIXO'").length - 1
    expect(ocorrencias).toBeGreaterThanOrEqual(2)
  })
})

describe('o pedido de retirada tem fila e tem desfecho', () => {
  const tela = fonte('app/painel/logistica/romaneios/page.tsx')
  const dados = fonte('app/painel/logistica/dados.ts')
  const acoes = fonte('app/painel/logistica/romaneio-actions.ts')

  /**
   * 🔴 O CICLO DA RETIRADA, FECHADO EM 12/08/2026.
   *
   * 11/08 de manhã: o pedido de retirada era jogado num romaneio automático e
   * ficava preso lá para sempre — a régua do caminhão não tem atalho para quem
   * não sai de carro.
   * 11/08 à tarde: tirei ele da carga, e ele passou a não ter desfecho NENHUM —
   * o outro extremo do mesmo problema, com a fábrica sem como registrar que o
   * cliente veio buscar.
   * 12/08: fila própria na tela de Romaneios, com a confirmação.
   */
  it('a fila de retirada aparece na tela de romaneios', () => {
    expect(tela).toContain('listarFilaDeRetirada(')
    expect(tela).toContain('confirmarRetirada')
  })

  /** As duas metades da expedição, sem sobra e sem duplicata. */
  it('a leitura da fila usa o MESMO critério de pronto da carga, invertendo o filtro', () => {
    expect(dados).toContain('listarFilaDeRetirada')
    const i = dados.indexOf('export async function listarFilaDeRetirada')
    const corpo = dados.slice(i)
    expect(corpo).toContain('pedidoProntoParaCarga(')
    expect(corpo).toContain('ehRetirada(')
  })

  /**
   * ⚠️ Confirmar retirada de um pedido de ENTREGA daria baixa numa mercadoria
   * que ainda tem que sair, e ela sumiria da fila de carga.
   */
  it('a confirmação recusa pedido que é entrega', () => {
    const i = acoes.indexOf('export async function confirmarRetirada')
    expect(acoes.slice(i)).toContain('ehRetirada(')
  })

  /** RETIRADO é terminal: a segunda baixa apagaria quem entregou na primeira. */
  it('a confirmação passa pela regra de domínio', () => {
    const i = acoes.indexOf('export async function confirmarRetirada')
    expect(acoes.slice(i)).toContain('podeConfirmarRetirada(')
  })
})

describe('o PCP empurra a produção, mas não fura o gate', () => {
  const pedidos = fonte('app/painel/pedidos/actions.ts')

  /**
   * 🔴 OVERRIDE É LIBERAÇÃO DISFARÇADA.
   *
   * `gerarOrdensProducao` com `override` carimba `liberado_em`/`liberado_por`
   * sozinha. Como `enviarParaProducao` era guardada só por
   * `exigirPapel('pcp','financeiro')`, o PCP mandava produzir pedido não pago,
   * com desconto ainda pendente de aprovação, sem o financeiro entrar. Era um
   * botão normal na tela dele — não um contorno. O comentário da própria
   * liberação diz o contrário: "PCP não libera, seria o mesmo setor conferindo
   * o próprio gate".
   *
   * Sem override o PCP continua empurrando pedido que já cumpriu os gates —
   * isso é trabalho dele. Furar o gate, não.
   */
  it('o override exige quem pode liberar', () => {
    const i = pedidos.indexOf('export async function enviarParaProducao')
    const corpo = pedidos.slice(i, i + 3000)
    expect(corpo).toContain('podeLiberarProducao(')
  })

  /** Desconto pendente barra os DOIS caminhos, senão a aprovação é decorativa. */
  it('desconto pendente barra o override também', () => {
    const i = pedidos.indexOf('export async function enviarParaProducao')
    expect(pedidos.slice(i, i + 3000)).toContain('bloqueiaLiberacao(')
  })
})

describe('liberar produção é permissão própria, e ela chega até a decisão', () => {
  const perfilSrc = fonte('lib/supabase/server.ts')
  const pedidos = fonte('app/painel/pedidos/actions.ts')

  /**
   * 🔴 A FLAG PRECISA VIR NO SELECT DO PERFIL.
   *
   * `libera_producao` nasceu em 11/08/2026 e o select de `usuarioAtual` não a
   * trazia. Campo ausente em JavaScript não dá erro: vira `undefined`, que vira
   * `false` no booleano — a permissão existiria no banco, a pessoa estaria
   * marcada, e o sistema diria "sem permissão" sem explicar por quê. É a mesma
   * família de "campo que o código lê e a query não traz" que já custou duas
   * vezes neste projeto.
   */
  it('o select do perfil traz a permissão', () => {
    expect(perfilSrc).toContain('libera_producao')
    const i = perfilSrc.indexOf('.select(')
    expect(perfilSrc.slice(i, perfilSrc.indexOf(')', i))).toContain('libera_producao')
  })

  /**
   * ⚠️ APROVAR DESCONTO NÃO DÁ CARONA PARA LIBERAR PRODUÇÃO.
   *
   * A primeira versão da liberação reusava `aprova_desconto` "porque as duas são
   * aprovação". São decisões diferentes: uma é comercial, sobre margem; a outra
   * é financeira, sobre o dinheiro ter entrado. Marcar alguém para aprovar preço
   * lhe daria, sem ninguém decidir, o poder de mandar a fábrica produzir.
   */
  it('a liberação usa a flag própria, não a do desconto', () => {
    expect(pedidos).toContain('podeLiberarProducao(')
    const i = pedidos.indexOf('podeLiberarProducao(')
    const perto = pedidos.slice(i - 400, i + 200)
    expect(perto).not.toContain('aprova_desconto')
  })
})

describe('o orçamento move o negócio, e só a liberação trava o funil', () => {
  const sincroniza = fonte('app/painel/crm/sincronizar-orcamento.ts')
  const actions = fonte('app/painel/crm/actions.ts')

  /**
   * 🔴 11/08/2026, relatado pelo Rodrigo: "a gente não consegue mudar ele da
   * etapa novo lead, e ele tá constando que é um novo pedido".
   *
   * Orçamento e pedido são a MESMA tabela — orçamento é o registro sem
   * `liberado_em`. Anexar produto com medida já cria o documento e grava
   * `negocio.pedido_id`, e a trava do funil lia a mera EXISTÊNCIA dele. O
   * negócio congelava em "Novo lead" com a mensagem "Venda já virou pedido".
   * Cinco negócios ficaram presos assim no banco, um de R$ 5,76 milhões.
   */
  it('a trava do funil olha a LIBERAÇÃO, não a existência do documento', () => {
    expect(actions).toContain('pedidoLiberado')
    // O sintoma exato: passar `Boolean(neg.pedido_id)` como se fosse pedido.
    expect(actions).not.toContain('podeMoverEtapa(neg.etapa as EtapaFunil, payload.para, Boolean(neg.pedido_id))')
  })

  /** O documento nasce e a etapa acompanha — senão o funil mente sobre a venda. */
  it('anexar orçamento com valor move a etapa', () => {
    expect(sincroniza).toContain('etapaAoOrcar(')
  })

  /**
   * ⚠️ Sem o evento, a passagem some do Relatório de Avanço: o negócio aparece
   * em "Em orçamento" sem nunca ter passado por lá, e a progressão do funil
   * mostra uma etapa que ninguém andou.
   */
  it('a passagem automática entra no histórico do funil', () => {
    const i = sincroniza.indexOf('etapaAoOrcar(')
    expect(sincroniza.slice(i, i + 1400)).toContain('registrarEventoStatus(')
  })
})

describe('quem retira na fábrica não vai para a fila do caminhão', () => {
  const auto = fonte('app/painel/logistica/auto.ts')

  /**
   * 🔴 11/08/2026: `alocarPedidoEmCarga` não lia campo de retirada NENHUM. Como
   * pedido de retirada não grava endereço, ele caía no balde `[AUTO:SEM CIDADE]`
   * em MONTANDO e ficava preso — a régua do romaneio não tem atalho para quem
   * não sai de caminhão. A trava anti-carga-duplicada então o mantinha lá.
   *
   * Reproduzido com escrita real no banco antes da correção.
   */
  it('a alocação automática consulta a retirada antes de montar carga', () => {
    expect(auto).toContain('ehRetirada(')
  })

  /**
   * ⚠️ A checagem tem que vir ANTES de criar ou reusar o romaneio. Depois não
   * adianta: o pedido já entrou na carga, e é justamente a entrada que prende.
   */
  it('a checagem vem antes de montar o romaneio', () => {
    expect(auto.indexOf('ehRetirada(')).toBeLessThan(auto.indexOf("from('toledo_romaneios')"))
  })

  /**
   * Os dois campos nascem dessincronizados — ler um só deixa metade dos casos
   * passar.
   *
   * ⚠️ Confere o SELECT literal, não uma janela de N caracteres antes da
   * chamada. A primeira versão desta guarda usava `slice(i - 500, i)` e quebrou
   * no dia seguinte, quando um comentário cresceu entre a consulta e o uso —
   * exatamente o defeito que o `selectsDe` de `select-completo.test.ts` teve com
   * a janela de 900 chars. Distância no arquivo não é relação entre as coisas.
   */
  it('o select traz os DOIS campos de retirada', () => {
    expect(auto).toContain("select('cliente_retira, retirada_cliente')")
  })

  /**
   * 🔴 FALHA FECHADO. Se a leitura da retirada errar, não se monta carga.
   * Deixar o erro passar reto recriaria — em silêncio — o bug do pedido preso
   * que esta checagem existe para corrigir.
   */
  it('leitura que falha não vira carga montada', () => {
    const i = auto.indexOf("select('cliente_retira, retirada_cliente')")
    const depois = auto.slice(i)
    expect(depois).toContain('erroRetira')
    // O `return` do erro vem antes de qualquer escrita de romaneio.
    expect(depois.indexOf('erroRetira')).toBeLessThan(depois.indexOf("from('toledo_romaneios')"))
  })
})

describe('trocar o produto descarta o preço do produto anterior', () => {
  const tela = fonte('app/painel/crm/[id]/painel-negocio.tsx')

  /**
   * 🔴 11/08/2026, reproduzido com escrita real: em EDIÇÃO o campo de preço
   * nunca está vazio (vem semeado com o praticado antigo), então a regra "só
   * preenche quando o campo está vazio" deixava o preço do produto velho colado
   * no produto novo. Termoacústica a R$ 116,52/m virou Telha Simples (ideal
   * R$ 51,37/m) e gravou R$ 116,52 — R$ 1.954,50 de sobrepreço em 30 m, sem
   * aviso, porque a trava do servidor só barra preço ABAIXO do mínimo.
   */
  it('a troca de produto limpa o preço para a cascata recalcular', () => {
    const i = tela.indexOf('function escolherProduto')
    expect(i).toBeGreaterThan(-1)
    const corpo = tela.slice(i, i + 2000)
    expect(corpo).toContain('trocouDeProduto')
    expect(corpo).toContain("setPreco('')")
  })
})

describe('o Painel Comercial não faz conta na tela', () => {
  // Fusão de 11/08/2026: a página passou a ser a de `dashboards/comercial`.
  // `comercial/painel` virou redirecionamento e não tem mais indicador nenhum.
  const pagina = fonte('app/painel/dashboards/comercial/page.tsx')
  const blocos = fonte('app/painel/comercial/painel/blocos.tsx')

  /**
   * 🔴 Três bugs de 08/08 foram de ligação solta: a função existia, estava
   * certa, e o caminho real não passava por ela. A tela chama o domínio.
   */
  it('a página chama as funções de domínio', () => {
    for (const f of [
      'faturamentoDoPeriodo(', 'cicloDeVenda(', 'saudeDoFunil(', 'desempenhoPorVendedora(',
      'perdasPorMotivo(', 'atividadesDoPeriodo(', 'progressaoDeNegocios(', 'negociosQueAvancaram(',
      'atividadesPorUsuarioEFunil(', 'valorPorAtividadeGlobal(', 'periodoDoIntervalo(',
    ]) {
      expect(pagina).toContain(f)
    }
  })

  /**
   * Divisão ou multiplicação em cima de dinheiro no `.tsx` é conta que escapou
   * do domínio — e conta em dois lugares é conta que vai divergir.
   *
   * ⚠️ `'reduce((a'` (versão anterior) só pegava `reduce` cujo PRIMEIRO
   * PARÂMETRO (o acumulador) começa com `a` — `reduce((soma, l) => ...)` e
   * `reduce((total, x) => ...)` passavam batido, porque o nome da variável é
   * escolha de quem escreve, não parte da sintaxe. `.reduce(` é genérico: pega
   * a chamada do método, não o nome de quem acumula. O bloco recebe número
   * pronto — não deve ter `reduce` nenhum, com qualquer nome de acumulador.
   */
  it('os blocos não dividem nem multiplicam nada', () => {
    for (const proibido of ['/ 100', '* 100', '.reduce(', '.toFixed(']) {
      expect(blocos).not.toContain(proibido)
    }
  })

  /**
   * 🔴 TELA FORA DO MENU É TELA QUE NÃO EXISTE.
   *
   * 10/08/2026: a tela subiu em produção, respondeu 307, o health deu ok — e o
   * Kaique não achou. Ela tinha entrado só como card dentro de "Cadências &
   * Vendedoras", e o item de menu chamado "Painel comercial" apontava para
   * `/painel/dashboards/comercial`, outra tela. Ele clicou no nome certo e
   * chegou no lugar errado.
   *
   * É a MESMA família dos bugs de ligação solta, um andar acima: a rota existia,
   * estava certa, estava testada, e o caminho real do usuário não passava por
   * ela. Deploy verde não prova que alguém consegue chegar na tela.
   */
  /**
   * 🔴 CALCULAR NÃO É RENDERIZAR.
   *
   * 11/08/2026: um `python` meu, removendo a duplicação do funil, cortou o grid
   * de blocos inteiro junto. A página continuou CHAMANDO as 11 funções de
   * domínio — o teste acima seguiu verde —, importando os 8 blocos e calculando
   * tudo. Só que nenhum deles ia para a tela. Foi para produção assim.
   *
   * Nenhum dos gates pegou: `tsc` não reclama de variável não usada, o build
   * compila, e teste de domínio não renderiza. O import não usado também passa,
   * porque o `noUnusedLocals` está desligado.
   *
   * É a família dos bugs de ligação solta de novo, um andar acima do outro
   * teste: lá o número não era calculado; aqui era, e não aparecia.
   */
  it('todo bloco importado é renderizado', () => {
    const importados = [...pagina.matchAll(/^\s{2}(Bloco\w+),$/gm)].map((m) => m[1])
    expect(importados.length).toBeGreaterThan(0)
    for (const nome of importados) {
      expect(pagina, `\`${nome}\` é importado e calculado mas nunca vai para a tela`).toContain(`<${nome} `)
    }
  })

  /**
   * 🔴 SERVIDOR NÃO CHAMA FUNÇÃO DE MÓDULO `'use client'`.
   *
   * 11/08/2026: `vendedorasDaUrl` foi exportada de `filtro-vendedora.tsx`, que
   * tem `'use client'`, e a página do servidor a chamou. O painel inteiro caiu
   * em produção com "Attempted to call vendedorasDaUrl() from the server but
   * vendedorasDaUrl is on the client".
   *
   * ⚠️ O `npm run build` PASSOU LIMPO. `tsc` também. Esta classe de erro só
   * aparece quando a página realmente renderiza — foi por isso que o HTTP 307
   * do curl não pegou: ele mede o redirect do login, não a renderização.
   *
   * A guarda: arquivo `'use client'` só exporta COMPONENTE (nome em maiúscula)
   * ou tipo. Função utilitária que os dois lados usam mora no domínio, que é
   * neutro.
   */
  it('arquivo client não exporta função que o servidor possa chamar', () => {
    for (const caminho of ['app/painel/dashboards/filtro-vendedora.tsx', 'components/filtro-periodo.tsx']) {
      const src = fonte(caminho)
      if (!src.includes("'use client'")) continue
      const exportados = [...src.matchAll(/export (?:async )?function (\w+)/g)].map((m) => m[1])
      for (const nome of exportados) {
        expect(nome[0], `${caminho} exporta a função \`${nome}\`; se o servidor chamar, quebra em runtime`).toBe(
          nome[0].toUpperCase(),
        )
      }
    }
  })

  it('a rota está no menu, e com nome que não colide com o painel antigo', () => {
    const nav = fonte('app/painel/nav.ts')
    expect(nav).toContain("href: '/painel/dashboards/comercial'")

    // Dois itens com o mesmo label mandariam o usuário para a tela errada — foi
    // exatamente o que aconteceu.
    const rotulos = [...nav.matchAll(/label: '([^']+)'/g)].map((m) => m[1])
    expect(new Set(rotulos).size).toBe(rotulos.length)
  })
})

describe('pedido liberado sem produção aparece no PCP', () => {
  const pcp = fonte('app/painel/pcp/page.tsx')

  /**
   * 🔴 13/08/2026: o pedido 10043 foi liberado pelo financeiro e não caiu no
   * PCP. O Kanban lê `toledo_ordens_producao` — pedido sem OP é invisível por
   * construção. O comercial achava que tinha mandado produzir; a fábrica não
   * sabia que existia venda.
   *
   * Rodrigo: "nenhuma etapa não pode falhar na lógica". Quando a corrente
   * arrebenta, ela tem que arrebentar À VISTA.
   */
  it('o PCP cruza liberados com ordens e mostra o que ficou de fora', () => {
    expect(pcp).toContain('pedidosSemProducao(')
    expect(pcp).toContain('sem ordem de produção')
  })

  /** Sem ler os liberados não há o que cruzar — o alerta seria sempre vazio. */
  it('a página lê os pedidos liberados, não só as OPs', () => {
    expect(pcp).toContain("from('toledo_pedidos')")
    expect(pcp).toContain("not('liberado_em', 'is', null)")
  })
})
