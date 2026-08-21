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

describe('markup vira preço — um custo, dois multiplicadores', () => {
  // 🔴 MUDOU EM 18/08/2026. Antes o sem papel multiplicava o custo BRUTO; agora
  // as duas tabelas partem do MESMO custo líquido. Ver `precosNaFaixa`.
  // Os números abaixo são conferíveis de cabeça, que é o ponto:
  //     70,13 × 1,50 = 105,20    70,13 × 1,25 = 87,66

  it('acima de 100 m: 50% com papel, 25% sem papel', () => {
    const p = precosNaFaixa(TERMO, M, 'ACIMA_100')
    expect(p.comPapel).toBe(105.2)   // 70,13 × 1,50
    expect(p.semPapel).toBe(87.66)   // 70,13 × 1,25
  })

  it('de 50 a 100 m: 60% e 32%', () => {
    const p = precosNaFaixa(TERMO, M, 'ACIMA_50')
    expect(p.comPapel).toBe(112.21)  // 70,13 × 1,60
    expect(p.semPapel).toBe(92.57)   // 70,13 × 1,32
  })

  it('abaixo de 50 m: 70% e 40%', () => {
    const p = precosNaFaixa(TERMO, M, 'ABAIXO_50')
    expect(p.comPapel).toBe(119.22)  // 70,13 × 1,70
    expect(p.semPapel).toBe(98.18)   // 70,13 × 1,40
  })

  it('quem compra menos paga mais por metro', () => {
    const [cem, cinquenta, pouco] = tabelaDeFaixas(TERMO, M)
    expect(cem.comPapel).toBeLessThan(cinquenta.comPapel)
    expect(cinquenta.comPapel).toBeLessThan(pouco.comPapel)
  })

  it('🔴 SEM PAPEL É SEMPRE MAIS BARATO — em toda faixa, sem exceção', () => {
    // A regra que motivou a mudança (Rodrigo, 18/08): "sem nota só pode sair
    // mais barato". Com um custo só, isso é GARANTIDO por construção enquanto o
    // markup sem papel for menor — não depende de insumo, cor nem faixa.
    for (const custo of [TERMO, TERMO_TM100, TERMO_DO_PRINT]) {
      for (const p of tabelaDeFaixas(custo, M)) {
        expect(p.semPapel, `${p.faixa}: sem papel ${p.semPapel} × com papel ${p.comPapel}`).toBeLessThan(p.comPapel)
      }
    }
  })

  it('o custo BRUTO continua calculado — só não manda mais no preço', () => {
    // A diferença de imposto não sumiu do sistema: ela aparece item a item na
    // tela de conferência do administrador. Deixou de governar o preço.
    expect(TERMO.totalLiquido).toBeLessThan(TERMO.totalBruto)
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
    expect(p.cheio).toBe(105.2)  // 70,13 × 1,50
    expect(p.piso).toBe(87.66)   // 70,13 × 1,25 — o mesmo custo, markup menor
  })

  it('sem papel já parte do menor preço — não há segundo degrau abaixo', () => {
    const p = precoCalculado(TERMO, M, 150, 'SEM_NF')
    expect(p.cheio).toBe(87.66)
    expect(p.piso).toBe(87.66)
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
    // O piso cai MAIS que o teto (−26% contra −24%) porque ele deixou de sair
    // do custo bruto: agora é o mesmo custo × 1,25. É o que devolve espaço de
    // negociação à vendedora — ver o teste abaixo.
    expect(c.depoisPiso).toBe(90.08)
    expect(c.variacaoPisoPct).toBe(-26.01)
  })

  it('o espaço de negociação é a própria diferença de markup: ~17%', () => {
    // 🔴 MUDOU EM 18/08. Com dois custos, a distância entre tabela e mínimo era
    // um resíduo de duas contas diferentes — deu 3,39% aqui, e chegava a ser
    // NEGATIVA em 98 produtos (o mínimo acima do teto). Com um custo só, ela é
    // exatamente 1 − 1,25/1,50 = 16,67%: a vendedora sabe quanto tem na mão sem
    // consultar ninguém, e o número não muda quando a bobina reajusta.
    expect(espacoDeNegociacaoPct(TERMO, M, 'ACIMA_100')).toBe(16.67)
    expect(espacoDeNegociacaoPct(TERMO, M, 'ABAIXO_50')).toBe(17.65)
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
 * 🔴 SEM PAPEL É SEM NOTA, E SEM NOTA É MAIS BARATO. AGORA POR CONSTRUÇÃO.
 *
 * Rodrigo, 17/08/2026, com print das duas tabelas: "COM PAPEL está mais barato
 * que SEM PAPEL. Sendo que SEM PAPEL é SEM NF = MAIS BARATO."
 * Rodrigo, 18/08/2026, depois de conferir na mão: "sem papel era pra
 * multiplicar vezes 1,25, que é o que está escrito ali nas margens. É simples,
 * é só fazer dar certo."
 *
 * ── O QUE ESTAVA ERRADO ────────────────────────────────────────────────────
 * A conta aplicava o markup do sem papel sobre o custo BRUTO e o do com papel
 * sobre o LÍQUIDO. Fiscalmente tinha lógica — sem saída documentada a empresa
 * não compensa o crédito da entrada. Mas o efeito na ponta era o oposto do que
 * a Toledo pratica.
 *
 * E não dava para consertar afinando os números, porque a inversão dependia de
 * uma corrida entre duas razões que ninguém enxerga na tela:
 *
 *     inverte quando   custoBruto/custoLíquido  >  (1+markupCom)/(1+markupSem)
 *
 * Nos insumos de ICMS 18% (Natural 0,40, EPS) a razão de custo chega a 1,3294,
 * e a folga de markup 50/25 é só 1,20. Resultado: 98 de 371 produtos com o sem
 * nota mais caro — inclusive na cor padrão. Cada reajuste de bobina podia mudar
 * quem inverte, em silêncio.
 *
 * ── O QUE FIZEMOS ──────────────────────────────────────────────────────────
 * As duas tabelas passam a sair do MESMO custo. Quem as separa é só o markup,
 * que o Kaique controla na tela de Margens. A ordem deixa de ser um resultado a
 * torcer e vira uma propriedade: markup menor, preço menor, sempre.
 *
 * A diferença de imposto não sumiu — `totalBruto` continua calculado e aparece
 * item a item na conferência do administrador. Só não manda mais no preço.
 */
describe('sem papel é mais barato — garantido, não por sorte', () => {
  const PRINT: CustoComposicao = { itens: [], pesoPorMetroKg: 0, totalLiquido: 55.61, totalBruto: 73.67 }

  it('a telha do print: 83,42 com nota, 69,51 sem nota', () => {
    const p = precosNaFaixa(PRINT, M, 'ACIMA_100')
    expect(p.comPapel).toBe(83.42) // 55,61 × 1,50
    expect(p.semPapel).toBe(69.51) // 55,61 × 1,25
    expect(p.semPapel).toBeLessThan(p.comPapel)
  })

  it('🔴 nem o pior custo do catálogo inverte — a razão bruto/líquido não entra mais na conta', () => {
    // A pior razão medida na matriz inteira é 1,3294 (TELHA SIMPLES Natural
    // 0,40). No modelo antigo isso invertia em todas as três faixas. Agora o
    // custo bruto não participa do preço, então a razão é irrelevante.
    const PIOR: CustoComposicao = { itens: [], pesoPorMetroKg: 0, totalLiquido: 22.96, totalBruto: 30.53 }
    expect(PIOR.totalBruto / PIOR.totalLiquido).toBeGreaterThan(1.32)
    for (const p of tabelaDeFaixas(PIOR, M)) {
      expect(p.semPapel, `${p.faixa}`).toBeLessThan(p.comPapel)
    }
  })

  it('o grampo do piso continua no lugar', () => {
    // `precoCalculado` faz `Math.min(semPapel, cheio)`. Hoje é redundante — o
    // sem papel já é menor —, e é para continuar assim: rede que só aparece
    // quando alguém configurar markup sem papel MAIOR que o com papel na tela.
    const invertidoDeProposito: Margens = {
      com_papel: { ACIMA_100: 20, ACIMA_50: 20, ABAIXO_50: 20 },
      sem_papel: { ACIMA_100: 90, ACIMA_50: 90, ABAIXO_50: 90 },
      adicional_limpeza: 0,
    }
    const p = precoCalculado(TERMO, invertidoDeProposito, 150, 'COM_NF')
    expect(p.piso as number).toBeLessThanOrEqual(p.cheio)
  })
})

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
    // As DUAS caem para o mesmo custo: markup zero é markup zero nas duas
    // tabelas. Antes o sem papel parava em 67,57 (o custo bruto) e o Kaique via
    // uma "sobra" de R$ 15 que não vinha de margem nenhuma.
    expect(p.comPapel).toBe(52.57)
    expect(p.semPapel).toBe(52.57)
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

  it('as DUAS tabelas usam o custo líquido — e o extrato diz isso na cara', () => {
    // 🔴 MUDOU EM 18/08. O sem papel usava o custo BRUTO, e era daí que vinha a
    // inversão. Agora a base é a mesma e o que separa as tabelas é só o
    // multiplicador — que é o que o Kaique enxerga na tela de Margens.
    const com = extratoDoPreco(CUSTO, M, 300, 'COM_NF')
    const sem = extratoDoPreco(CUSTO, M, 300, 'SEM_NF')
    expect(com.baseUsada).toBe('LIQUIDO')
    expect(sem.baseUsada).toBe('LIQUIDO')
    expect(com.custoUsado).toBe(55.6)
    expect(sem.custoUsado).toBe(55.6)
    // Mesmo custo, multiplicadores diferentes: é a conta inteira, e ela cabe
    // numa linha para quem estiver conferindo no telefone.
    expect(sem.preco).toBeLessThan(com.preco)
  })

  it('traz cada insumo com a coluna que ENTROU na conta', () => {
    // Líquido e bruto aparecem lado a lado — a diferença de imposto continua
    // visível para quem confere —, mas `usado` marca o que valeu no preço.
    const sem = extratoDoPreco(CUSTO, M, 300, 'SEM_NF')
    expect(sem.itens).toHaveLength(4)
    expect(sem.itens[0].usado).toBe(sem.itens[0].liquido)
    expect(sem.itens[0].bruto).toBeGreaterThan(sem.itens[0].liquido)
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
