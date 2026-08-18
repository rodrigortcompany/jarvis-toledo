import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  compararComMatriz,
  espacoDeNegociacaoPct,
  MARGENS_DA_CALCULADORA,
  origemDe,
  precoCalculado,
  precosNaFaixa,
  margensDoTipo,
  margensDeFormulario,
  extratoDoPreco,
  ROTULO_ORIGEM,
  tabelaDeFaixas,
  type Margens,
} from '@/domain/margem'
import { validarPrecoPraticado, valorItemVenda } from '@/domain/precificacao'
import type { CustoComposicao } from '@/domain/custo-insumo'

/**
 * TELHA TERMO TM40/980, EPS 28, duas faces Natural 0,50 — a composição testada
 * em composicao-telha.test. Custo líquido 70,13 e bruto 81,30.
 */
const TERMO: CustoComposicao = { itens: [], pesoPorMetroKg: 0, totalLiquido: 70.13, totalBruto: 81.3 }
/** A mesma telha no TM100/952, que leva o EPS trapezoidal mais caro. */
const TERMO_TM100: CustoComposicao = { itens: [], pesoPorMetroKg: 0, totalLiquido: 72.06, totalBruto: 83.86 }
/**
 * O CASO DO PRINT (Rodrigo, 17/08/2026) — TM25/1020, EPS 30, faixa acima de
 * 100 m: saía R$ 83,42 com papel e R$ 92,09 sem.
 *
 * ⚠️ Este custo entra no teste de propósito: nos dois de cima o bruto é só ~16%
 * maior que o líquido, e o sem papel já saía abaixo por acidente — a guarda
 * passava sem provar nada. Aqui o bruto é 32% maior, que é onde a conta antiga
 * invertia de verdade.
 */
const TERMO_DO_PRINT: CustoComposicao = { itens: [], pesoPorMetroKg: 0, totalLiquido: 55.61, totalBruto: 73.67 }

const M = MARGENS_DA_CALCULADORA

describe('markup vira preço', () => {
  it('acima de 100 m: 50% com papel, 25% sem papel', () => {
    const p = precosNaFaixa(TERMO, M, 'ACIMA_100')
    expect(p.comPapel).toBe(105.2)
    expect(p.semPapel).toBe(101.63)
  })

  it('de 50 a 100 m: 60% e 32%', () => {
    const p = precosNaFaixa(TERMO, M, 'ACIMA_50')
    expect(p.comPapel).toBe(112.21)
    expect(p.semPapel).toBe(107.32)
  })

  it('abaixo de 50 m: 70% e 40%', () => {
    const p = precosNaFaixa(TERMO, M, 'ABAIXO_50')
    expect(p.comPapel).toBe(119.22)
    expect(p.semPapel).toBe(113.82)
  })

  it('quem compra menos paga mais por metro', () => {
    const [cem, cinquenta, pouco] = tabelaDeFaixas(TERMO, M)
    expect(cem.comPapel).toBeLessThan(cinquenta.comPapel)
    expect(cinquenta.comPapel).toBeLessThan(pouco.comPapel)
  })

  it('com papel sai mais caro que sem papel, apesar do custo menor', () => {
    const p = precosNaFaixa(TERMO, M, 'ACIMA_100')
    expect(TERMO.totalLiquido).toBeLessThan(TERMO.totalBruto)
    expect(p.comPapel).toBeGreaterThan(p.semPapel)
  })
})

describe('a faixa não pode ser aplicada duas vezes', () => {
  /**
   * ⚠️ O ERRO QUE ESTE TESTE IMPEDE.
   *
   * `precificacao.precoDoItem` multiplica o preço base por 1,15 ou 1,30 conforme
   * a metragem. O preço que sai daqui JÁ está na faixa — passar um pelo outro
   * faria o pedido pequeno sair 30% acima do que o Kaique configurou, e ninguém
   * perceberia porque os dois lados estariam "certos" sozinhos. Foi exatamente
   * assim que metro × preço e área × preço divergiram em julho.
   */
  it('10 metros custa o markup de abaixo de 50, e nada além disso', () => {
    const p = precoCalculado(TERMO, M, 10, 'COM_NF')
    expect(p.faixa).toBe('ABAIXO_50')
    expect(p.cheio).toBe(119.22)
    // 119,22 × 1,30 = 154,99 seria a faixa aplicada de novo.
    expect(p.cheio).not.toBeCloseTo(154.99, 1)
  })

  it('150 metros pega a faixa cheia', () => {
    expect(precoCalculado(TERMO, M, 150, 'COM_NF').cheio).toBe(105.2)
  })
})

describe('com papel × sem papel — o mínimo continua sendo o preço sem papel', () => {
  it('com papel: teto é o preço com papel, chão é o sem papel', () => {
    const p = precoCalculado(TERMO, M, 150, 'COM_NF')
    expect(p.cheio).toBe(105.2)
    expect(p.piso).toBe(101.63)
  })

  it('sem papel já parte do menor preço — não há segundo degrau abaixo', () => {
    const p = precoCalculado(TERMO, M, 150, 'SEM_NF')
    expect(p.cheio).toBe(101.63)
    expect(p.piso).toBe(101.63)
    expect(p.descontoMaximoPct).toBe(0)
  })

  it('a trava do mínimo continua funcionando com o preço calculado', () => {
    const p = precoCalculado(TERMO, M, 150, 'COM_NF')
    // O motor por insumo SEMPRE produz um piso — diferente da matriz, onde o
    // TERMOPIR vinha sem. Se um dia isto virar null, a trava fica muda.
    expect(p.piso).not.toBeNull()
    const piso = p.piso as number
    expect(validarPrecoPraticado(p.cheio, piso).ok).toBe(true)
    expect(validarPrecoPraticado(piso, piso).ok).toBe(true)
    expect(validarPrecoPraticado(piso - 0.5, piso).ok).toBe(false)
  })

  it('o valor do item sai da mesma fórmula de sempre', () => {
    const p = precoCalculado(TERMO, M, 150, 'COM_NF')
    expect(valorItemVenda(150, p.cheio, 0)).toBe(15780)
  })
})

describe('⚠️ o que muda ao virar a chave — os números que o Kaique precisa ver', () => {
  /**
   * A matriz tem TELHA TERMO TM100/952, EPS 30, Natural 0,50 nas duas faces por
   * R$ 142,82 (com papel) e R$ 121,75 (sem papel). O custo dessa telha é
   * praticamente o mesmo nos dois motores — a fórmula foi conferida contra a
   * própria matriz. O que muda é só a margem.
   */
  it('o preço de tabela cai 24% na telha termo', () => {
    const c = compararComMatriz(
      { preco_cheio_base: 142.82, preco_piso_base: 121.75 },
      precosNaFaixa(TERMO_TM100, M, 'ACIMA_100'),
    )
    expect(c.depoisCheio).toBe(108.09)
    expect(c.variacaoCheioPct).toBe(-24.32)
    expect(c.depoisPiso).toBe(104.83)
    expect(c.variacaoPisoPct).toBe(-13.9)
  })

  it('o espaço de negociação encolhe de ~22% para ~3%', () => {
    // Com as margens da calculadora sobra quase nada entre tabela e mínimo.
    expect(espacoDeNegociacaoPct(TERMO, M, 'ACIMA_100')).toBe(3.39)
    expect(espacoDeNegociacaoPct(TERMO, M, 'ABAIXO_50')).toBe(4.53)
  })

  it('margens maiores devolvem o espaço — a alavanca está na tela', () => {
    const maisFolga: Margens = {
      com_papel: { ACIMA_100: 89, ACIMA_50: 117, ABAIXO_50: 146 },
      sem_papel: { ACIMA_100: 40, ACIMA_50: 61, ABAIXO_50: 82 },
      adicional_limpeza: 12,
    }
    expect(espacoDeNegociacaoPct(TERMO, maisFolga, 'ACIMA_100')).toBeGreaterThan(14)
  })

  it('produto que só existia com nota não finge ter comparação de mínimo', () => {
    const c = compararComMatriz({ preco_cheio_base: 150.39, preco_piso_base: null }, precosNaFaixa(TERMO, M, 'ACIMA_100'))
    expect(c.antesPiso).toBeNull()
    expect(c.variacaoPisoPct).toBeNull()
  })
})

describe('pintura é insumo e leva margem', () => {
  /**
   * DECISÃO (Rodrigo, 07/08/2026): "faz tudo com insumos + margem de cada coisa".
   *
   * Antes o valor da cor era colado no preço já pronto — R$ 12 de tinta viravam
   * R$ 12 no orçamento. Agora ele entra na COMPOSIÇÃO e recebe o mesmo markup do
   * aço, como na calculadora do Kaique.
   *
   * TELHA SIMPLES Natural 0,40 pintada dos dois lados (Amarelo 17 em cima,
   * Branco 12 embaixo) + R$ 12 de limpeza: custo 22,96 + 41,00 = 63,96.
   */
  const SIMPLES_PINTADA: CustoComposicao = { itens: [], pesoPorMetroKg: 0, totalLiquido: 63.96, totalBruto: 71.53 }

  it('a tinta entra no markup, não depois dele', () => {
    expect(precosNaFaixa(SIMPLES_PINTADA, M, 'ACIMA_100').comPapel).toBe(95.94)
  })

  it('e isso é R$ 20,50/m a mais do que somar a tinta no fim', () => {
    const soAco: CustoComposicao = { itens: [], pesoPorMetroKg: 0, totalLiquido: 22.96, totalBruto: 30.53 }
    const comMargemNaTinta = precosNaFaixa(SIMPLES_PINTADA, M, 'ACIMA_100').comPapel
    const tintaColadaNoFim = precosNaFaixa(soAco, M, 'ACIMA_100').comPapel + 41
    expect(tintaColadaNoFim).toBe(75.44)
    expect(comMargemNaTinta - tintaColadaNoFim).toBeCloseTo(20.5, 2)
  })

  it('o mínimo sobe junto — tinta não vira brecha para furar o piso', () => {
    const p = precoCalculado(SIMPLES_PINTADA, M, 150, 'COM_NF')
    const semTinta = precoCalculado({ itens: [], pesoPorMetroKg: 0, totalLiquido: 22.96, totalBruto: 30.53 }, M, 150, 'COM_NF')
    expect(p.piso as number).toBeGreaterThan(semTinta.piso as number)
  })
})

describe('a chave da origem do preço', () => {
  it('o padrão é a matriz — virar a chave é ato consciente', () => {
    expect(origemDe(null)).toBe('MATRIZ')
    expect(origemDe('')).toBe('MATRIZ')
    expect(origemDe('qualquer coisa')).toBe('MATRIZ')
    expect(origemDe('INSUMOS')).toBe('INSUMOS')
    expect(origemDe('insumos')).toBe('INSUMOS')
  })

  it('tem rótulo para as duas', () => {
    expect(ROTULO_ORIGEM.MATRIZ).toBe('Tabela da planilha')
    expect(ROTULO_ORIGEM.INSUMOS).toBe('Calculado pelos insumos')
  })
})

/**
 * 🔴 SEM PAPEL É SEM NOTA, E SEM NOTA É MAIS BARATO.
 *
 * Rodrigo, 17/08/2026, com print das duas tabelas: "COM PAPEL está mais barato
 * que SEM PAPEL. Sendo que SEM PAPEL é SEM NF = MAIS BARATO."
 *
 * A conta antiga aplicava o markup do sem papel sobre o custo BRUTO (sem
 * crédito de imposto) e o do com papel sobre o LÍQUIDO. Fiscalmente a leitura
 * tinha lógica — sem saída documentada a empresa não compensa o crédito da
 * entrada — mas o efeito na ponta era o oposto do que a Toledo pratica: a telha
 * do print saía a R$ 83,42 com nota e R$ 92,09 sem.
 *
 * As duas tabelas passam a sair do MESMO custo, e quem as separa é o markup —
 * que o Kaique controla na tela de Margens. Assim a regra fica visível: sem
 * papel é mais barato porque a margem é menor, e não por uma conta fiscal
 * embutida que ninguém enxerga na tela.
 */
describe('sem papel × com papel — o que a planilha manda, e o que falta', () => {
  /**
   * O produto do print do Rodrigo com a bobina CERTA. O custo bruto caiu de
   * 73,67 (bobina nacional, ICMS 18% — o que o cadastro tinha por engano) para
   * 67,57 (importada, ICMS 4% — o que a planilha usa sem nota).
   */
  const PRINT_CORRIGIDO: CustoComposicao = { itens: [], pesoPorMetroKg: 0, totalLiquido: 55.61, totalBruto: 67.57 }

  /** Os multiplicadores que a planilha usa de verdade: 1,8 com nota, 1,4 sem. */
  const M_PLANILHA: Margens = {
    com_papel: { ACIMA_100: 80, ACIMA_50: 90, ABAIXO_50: 100 },
    sem_papel: { ACIMA_100: 40, ACIMA_50: 40, ABAIXO_50: 40 },
    adicional_limpeza: 12,
  }

  it('com os markups da PLANILHA, o sem papel sai abaixo', () => {
    const p = precosNaFaixa(PRINT_CORRIGIDO, M_PLANILHA, 'ACIMA_100')
    expect(p.comPapel).toBe(100.1) // 55,61 × 1,80
    expect(p.semPapel).toBe(94.6) // 67,57 × 1,40
    expect(p.semPapel).toBeLessThan(p.comPapel)
  })

  /**
   * 🔴 O ACHADO QUE FALTA RESOLVER (17/08/2026).
   *
   * Corrigir a bobina baixou o custo bruto de 73,67 para 67,57 — mas NÃO basta.
   * Com os markups que estão configurados hoje (50% com papel, 25% sem), o sem
   * papel ainda sai 1,2% ACIMA na faixa acima de 100 m.
   *
   * A razão está escrita em `precoCalculado`, desde a varredura de 08/08: o par
   * 50%/25% só funciona enquanto bruto/líquido fica abaixo de 1,20. Aqui a razão
   * é 1,215 — mesmo com a bobina certa.
   *
   * A planilha resolve com folga maior: 1,80 contra 1,40 (razão 1,286). Enquanto
   * os markups do sistema não subirem, o grampo de `precoCalculado`
   * (`Math.min`) segura o piso, mas o PREÇO DE TABELA sem papel continua
   * aparecendo acima em parte do catálogo.
   */
  it('com os markups de HOJE, a bobina certa ainda não basta', () => {
    const p = precosNaFaixa(PRINT_CORRIGIDO, M, 'ACIMA_100')
    expect(p.comPapel).toBe(83.42)
    expect(p.semPapel).toBe(84.46)
    expect(p.semPapel).toBeGreaterThan(p.comPapel)
    // A folga de markup precisa superar a razão bruto/líquido:
    const razaoCusto = PRINT_CORRIGIDO.totalBruto / PRINT_CORRIGIDO.totalLiquido
    const folgaHoje = 1.5 / 1.25
    const folgaPlanilha = 1.8 / 1.4
    expect(folgaHoje).toBeLessThan(razaoCusto) // 1,200 < 1,215 → inverte
    expect(folgaPlanilha).toBeGreaterThan(razaoCusto) // 1,286 > 1,215 → não inverte
  })

  it('o grampo do piso segura, mesmo com o preço de tabela invertido', () => {
    // `precoCalculado` faz `Math.min(semPapel, cheio)`: o mínimo nunca fica
    // acima do ideal, senão a trava barra a vendedora de vender pelo próprio
    // preço de tabela.
    const p = precoCalculado(PRINT_CORRIGIDO, M, 150, 'COM_NF')
    expect(p.piso).toBeLessThanOrEqual(p.cheio)
  })
})


/**
 * 🔴 CADA TIPO DE TELHA TEM A SUA MARGEM — como a planilha sempre teve.
 *
 * Rodrigo, 17/08/2026, depois da conferência: "precisa aplicar igual".
 *
 * A conferência mediu: a planilha usa multiplicador POR TIPO (1,80 Termo · 1,90
 * Termoforro · 1,95 Simples · 2,00 Semi Termo) e o sistema tinha um só,
 * calibrado no da Termo. A Termo batia 99,5%; a Telha Simples vendia 7,4%
 * abaixo da tabela da fábrica em todas as faixas, e nada na tela avisava.
 *
 * ⚠️ Tipo sem margem própria CAI NO PADRÃO. Não é conveniência: é o que impede
 * um tipo novo de nascer sem preço nenhum — melhor sair pelo padrão e alguém
 * corrigir do que não sair.
 */
describe('margem por tipo de telha', () => {
  const PADRAO: Margens = {
    com_papel: { ACIMA_100: 89, ACIMA_50: 117.35, ABAIXO_50: 145.7 },
    sem_papel: { ACIMA_100: 40, ACIMA_50: 61, ABAIXO_50: 82 },
    adicional_limpeza: 12,
  }
  const POR_TIPO = {
    'TELHA SIMPLES': {
      com_papel: { ACIMA_100: 104.75, ACIMA_50: 135.463, ABAIXO_50: 166.175 },
      sem_papel: { ACIMA_100: 40, ACIMA_50: 61, ABAIXO_50: 82 },
    },
    'TELHA SEMI TERMO': {
      com_papel: { ACIMA_100: 110, ACIMA_50: 141.5, ABAIXO_50: 173 },
      sem_papel: { ACIMA_100: 50, ACIMA_50: 72.5, ABAIXO_50: 95 },
    },
  }

  it('o tipo com margem própria usa a dele', () => {
    const m = margensDoTipo(PADRAO, POR_TIPO, 'TELHA SIMPLES')
    expect(m.com_papel.ACIMA_100).toBe(104.75)
  })

  it('o Semi Termo tem margem própria ATÉ sem nota — é o único assim', () => {
    // Os outros três tipos usam 1,40 sem nota; o Semi Termo usa 1,50. Passar
    // batido aqui faria o produto de maior margem vender pelo piso dos outros.
    const m = margensDoTipo(PADRAO, POR_TIPO, 'TELHA SEMI TERMO')
    expect(m.sem_papel.ACIMA_100).toBe(50)
  })

  it('tipo SEM margem própria cai no padrão, não em zero', () => {
    // Zero passaria em qualquer validação e venderia a telha pelo custo.
    const m = margensDoTipo(PADRAO, POR_TIPO, 'TELHA TERMOFORRO')
    expect(m.com_papel.ACIMA_100).toBe(89)
    expect(m.sem_papel.ACIMA_100).toBe(40)
  })

  it('tipo desconhecido não quebra a tela', () => {
    const m = margensDoTipo(PADRAO, POR_TIPO, 'TELHA QUE NAO EXISTE')
    expect(m.com_papel.ACIMA_100).toBe(89)
  })

  it('o adicional de limpeza vem sempre do padrão', () => {
    // Ele não é margem de produto: é o custo de limpar a chapa pintada dos dois
    // lados. Duplicar por tipo criaria quatro lugares para o mesmo número.
    expect(margensDoTipo(PADRAO, POR_TIPO, 'TELHA SIMPLES').adicional_limpeza).toBe(12)
  })

  it('a Telha Simples passa a bater com a planilha', () => {
    // O caso que o Rodrigo conferiu: TM25/1020 Branco, custo 25,9433.
    // Planilha: 25,9433 × 1,95 × 1,05 = R$ 53,12. Antes o sistema dava 49,03.
    const custo: CustoComposicao = { itens: [], pesoPorMetroKg: 0, totalLiquido: 25.9433, totalBruto: 29.4692 }
    const m = margensDoTipo(PADRAO, POR_TIPO, 'TELHA SIMPLES')
    expect(precosNaFaixa(custo, m, 'ACIMA_100').comPapel).toBe(53.12)
  })
})

/**
 * 🔴 A MARGEM POR TIPO TEM QUE ESTAR NO CAMINHO, NÃO SÓ EXISTIR.
 *
 * O modo de falha da casa: função certa, testada, e o caminho real não passa
 * por ela. Foi assim com a cadência (estrutura pronta em 07/08, motor escrito
 * só em 13/08) e com a bobina sem nota (campo criado, e o QA medindo sem ele).
 *
 * `precoDoItemPorInsumos` é por onde TODO preço do sistema sai. Se ele voltar a
 * passar `cat.margens` direto, toda telha volta a sair pelo markup da Termo — e
 * a Simples volta a vender 7,4% abaixo da tabela da fábrica, calada.
 */
describe('a margem por tipo está LIGADA no cálculo', () => {
  it('o preço do item sai pela margem DO TIPO, não pela global', () => {
    const src = readFileSync(join(__dirname, '..', 'lib/precificacao-insumos.ts'), 'utf8')
    const i = src.indexOf('export function precoPorInsumos')
    expect(i, 'precoPorInsumos sumiu de precificacao-insumos').toBeGreaterThan(-1)
    const bloco = src.slice(i, src.indexOf('\n}', i))
    expect(bloco).toContain('margensDoTipo(cat.margens, cat.margensPorTipo')
  })

  it('o catálogo carrega a tabela de margem por tipo', () => {
    const src = readFileSync(join(__dirname, '..', 'lib/precificacao-insumos.ts'), 'utf8')
    expect(src).toContain("from('toledo_margens_tipo')")
  })
})

/**
 * 🔴 A TELA TEM QUE MANDAR NO PREÇO. Se ela grava num lugar e o cálculo lê de
 * outro, ela vira enfeite — e pior: um enfeite que CONFIRMA o salvamento.
 *
 * Aconteceu (Rodrigo e Kaique, call de 18/08/2026): o Kaique zerou as margens
 * na tela para conferir se o preço cairia para o custo. A tela salvou, o preço
 * não mudou, e ele passou doze minutos da call tentando entender a conta.
 *
 * A causa fui eu: em 17/08 criei a margem POR TIPO (migration 058) e deixei a
 * tela editando a config global. Quatro tipos de telha passaram a ignorar o que
 * o Kaique digitava.
 *
 * ⚠️ E a conferência manual dele deu FALSO POSITIVO por coincidência numérica:
 * com papel a 80% daria 52,57 × 1,80 = R$ 94,63, e o sem papel a 40% dava
 * 67,57 × 1,40 = R$ 94,60. Três centavos. Ele validou a conta certa olhando
 * para o número errado, e concluiu que só o sem papel estava quebrado.
 *
 * `margensDeFormulario` é a tradução única entre o que a tela mostra e o que o
 * cálculo consome. Uma função só, nos dois sentidos, para não haver "o campo da
 * tela" e "o campo do banco" divergindo de novo.
 */
describe('a tela de margens manda no preço', () => {
  it('o que sai do formulário é exatamente o que o cálculo consome', () => {
    const doForm = margensDeFormulario({
      cp_100: 80, cp_50: 90, cp_0: 100,
      sp_100: 40, sp_50: 50, sp_0: 60,
    })
    expect(doForm.com_papel).toEqual({ ACIMA_100: 80, ACIMA_50: 90, ABAIXO_50: 100 })
    expect(doForm.sem_papel).toEqual({ ACIMA_100: 40, ACIMA_50: 50, ABAIXO_50: 60 })
  })

  it('ZERO é um valor, não "não preenchido"', () => {
    // Foi zerando que o Kaique descobriu o bug. Se `0` virasse `null` ou caísse
    // num padrão, zerar deixaria de ser uma forma de testar o sistema — e a
    // única ferramenta de conferência que ele tinha some.
    const zerado = margensDeFormulario({ cp_100: 0, cp_50: 0, cp_0: 0, sp_100: 0, sp_50: 0, sp_0: 0 })
    expect(zerado.com_papel.ACIMA_100).toBe(0)
    expect(zerado.sem_papel.ACIMA_100).toBe(0)
  })

  it('com markup zero, o preço É o custo — sem sobra escondida', () => {
    const custo: CustoComposicao = { itens: [], pesoPorMetroKg: 0, totalLiquido: 52.57, totalBruto: 67.57 }
    const m: Margens = { ...margensDeFormulario({ cp_100: 0, cp_50: 0, cp_0: 0, sp_100: 0, sp_50: 0, sp_0: 0 }), adicional_limpeza: 0 }
    const p = precosNaFaixa(custo, m, 'ACIMA_100')
    expect(p.comPapel).toBe(52.57)
    expect(p.semPapel).toBe(67.57)
  })
})

/**
 * 🔴 O EXTRATO DE CONFERÊNCIA — pedido do Kaique na call de 18/08/2026.
 *
 * "Um botãozinho só para administrador. Ao apertar, mostra o valor de cada
 *  insumo que está precificando, qual tabela está usando — se é acima de cem
 *  metros, de zero a cinquenta ou de cinquenta a cem — e também o multiplicador.
 *  Então por exemplo oitenta por cento, vai estar lá vezes um ponto oito, e daí
 *  o valor final para conferência."
 *
 * ⚠️ NASCEU DE UM ERRO DE CONFERÊNCIA, e é isso que ele resolve. Sem ver de onde
 * o número veio, o Kaique conferiu 52,57 × 1,80 = R$ 94,63 contra um R$ 94,60
 * na tela e deu por certo — mas aquele 94,60 era o preço SEM papel a 40%, outra
 * conta inteira. Três centavos separavam a validação do engano.
 *
 * Por isso o extrato mostra a ORIGEM, não só o resultado: a faixa, o
 * multiplicador e cada insumo. Um número sozinho pode ser confirmado por
 * acidente; a cadeia que o produziu, não.
 */
describe('extrato de conferência do preço', () => {
  const CUSTO: CustoComposicao = {
    itens: [
      { descricao: 'Bobina Natural 0,40 (interna)', codigo: 'BOB-GAL-040', liquido: 22.96, bruto: 27.48, pesoKg: 3.65 },
      { descricao: 'Bobina Natural 0,40 (externa)', codigo: 'BOB-GAL-040', liquido: 22.96, bruto: 27.48, pesoKg: 3.65 },
      { descricao: 'EPS Trapézio 30', codigo: 'EPS-28', liquido: 6.78, bruto: 9.01, pesoKg: 0.15 },
      { descricao: 'Cola PU', codigo: 'COL-FLEXX', liquido: 2.9, bruto: 3.6, pesoKg: 0.15 },
    ],
    pesoPorMetroKg: 7.45,
    // A soma dos itens TEM que fechar com o total — é a conferência do Kaique,
    // e foi ela que pegou a cola faltando na primeira versão deste teste.
    totalLiquido: 55.6,
    totalBruto: 67.57,
  }
  const M: Margens = {
    com_papel: { ACIMA_100: 89, ACIMA_50: 117.35, ABAIXO_50: 145.7 },
    sem_papel: { ACIMA_100: 40, ACIMA_50: 61, ABAIXO_50: 82 },
    adicional_limpeza: 12,
  }

  it('diz QUAL faixa está valendo, pela metragem', () => {
    expect(extratoDoPreco(CUSTO, M, 300, 'COM_NF').faixa).toBe('ACIMA_100')
    expect(extratoDoPreco(CUSTO, M, 60, 'COM_NF').faixa).toBe('ACIMA_50')
    expect(extratoDoPreco(CUSTO, M, 10, 'COM_NF').faixa).toBe('ABAIXO_50')
  })

  it('mostra o multiplicador do jeito que o Kaique pensa', () => {
    // Ele raciocina em 1,8 — não em 89%. O extrato traz os dois.
    const e = extratoDoPreco(CUSTO, M, 300, 'COM_NF')
    expect(e.markupPct).toBe(89)
    expect(e.multiplicador).toBe(1.89)
  })

  it('a conta fecha: custo × multiplicador = preço, sem sobra', () => {
    const e = extratoDoPreco(CUSTO, M, 300, 'COM_NF')
    expect(e.custoUsado).toBe(55.6)
    expect(Math.round(e.custoUsado * e.multiplicador * 100) / 100).toBe(e.preco)
  })

  it('COM papel usa o custo líquido; SEM papel usa o bruto — e o extrato diz qual', () => {
    // A troca de base é a origem da confusão de 17/08. Escrito, ela para de ser
    // implícita.
    const com = extratoDoPreco(CUSTO, M, 300, 'COM_NF')
    const sem = extratoDoPreco(CUSTO, M, 300, 'SEM_NF')
    expect(com.baseUsada).toBe('LIQUIDO')
    expect(sem.baseUsada).toBe('BRUTO')
    expect(com.custoUsado).toBe(55.6)
    expect(sem.custoUsado).toBe(67.57)
  })

  it('traz cada insumo com a coluna que ENTROU na conta', () => {
    // Mostrar líquido e bruto lado a lado, mas destacar o que valeu: senão o
    // conferente soma a coluna errada e chega no número errado com convicção.
    const sem = extratoDoPreco(CUSTO, M, 300, 'SEM_NF')
    expect(sem.itens).toHaveLength(4)
    expect(sem.itens[0].usado).toBe(27.48)
    expect(sem.itens[2].descricao).toBe('EPS Trapézio 30')
    // A soma dos insumos tem que dar o custo usado — é a conferência do Kaique.
    const soma = sem.itens.reduce((a, i) => a + i.usado, 0)
    expect(Math.round(soma * 100) / 100).toBe(sem.custoUsado)
  })

  it('markup zero aparece como ×1 e preço igual ao custo', () => {
    const zerado: Margens = { com_papel: { ACIMA_100: 0, ACIMA_50: 0, ABAIXO_50: 0 }, sem_papel: { ACIMA_100: 0, ACIMA_50: 0, ABAIXO_50: 0 }, adicional_limpeza: 0 }
    const e = extratoDoPreco(CUSTO, zerado, 300, 'COM_NF')
    expect(e.multiplicador).toBe(1)
    expect(e.preco).toBe(e.custoUsado)
  })
})
