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
  tetoDoMarkupSemPapel,
  piorRazaoDeCusto,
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

describe('markup vira preço — cada tabela na sua base de custo', () => {
  // 🔴 25/08/2026, Rodrigo: "sem nota fiscal tem que puxar do valor BRUTO".
  // Com nota sai do líquido (há crédito de imposto), sem nota sai do bruto (não
  // há). Ver `precosNaFaixa` — e o histórico de eu ter feito errado duas vezes.
  // Os números são conferíveis de cabeça, que é o ponto:
  //     com nota  70,13 × 1,50 = 105,20
  //     sem nota  81,30 × 1,25 = 101,63   ← BRUTO, não líquido

  it('acima de 100 m: líquido × 1,50 com nota, BRUTO × 1,25 sem nota', () => {
    const p = precosNaFaixa(TERMO, M, 'ACIMA_100')
    expect(p.comPapel).toBe(105.2)    // 70,13 × 1,50
    expect(p.semPapel).toBe(101.63)   // 81,30 × 1,25
  })

  it('de 50 a 100 m: 60% e 32%', () => {
    const p = precosNaFaixa(TERMO, M, 'ACIMA_50')
    expect(p.comPapel).toBe(112.21)   // 70,13 × 1,60
    expect(p.semPapel).toBe(107.32)   // 81,30 × 1,32
  })

  it('abaixo de 50 m: 70% e 40%', () => {
    const p = precosNaFaixa(TERMO, M, 'ABAIXO_50')
    expect(p.comPapel).toBe(119.22)   // 70,13 × 1,70
    expect(p.semPapel).toBe(113.82)   // 81,30 × 1,40
  })

  it('quem compra menos paga mais por metro', () => {
    const [cem, cinquenta, pouco] = tabelaDeFaixas(TERMO, M)
    expect(cem.comPapel).toBeLessThan(cinquenta.comPapel)
    expect(cinquenta.comPapel).toBeLessThan(pouco.comPapel)
  })

  // ⚠️ AQUI HAVIA UM TESTE CHAMADO "SEM PAPEL É SEMPRE MAIS BARATO — SEM
  // EXCEÇÃO". Ele passava porque eu tinha feito as duas tabelas saírem do mesmo
  // custo, o que torna a ordem uma propriedade aritmética. Com bases diferentes
  // a garantia NÃO existe mais, e apagar o teste sem dizer isso esconderia o
  // problema. Os dois testes abaixo dizem a verdade inteira: quando dá certo, e
  // exatamente quando não dá.

  it('sem nota sai mais barato ENQUANTO a folga de markup cobrir o imposto', () => {
    // A conta: inverte quando  bruto/líquido  >  (1+markupCom)/(1+markupSem).
    // Acima de 100 m a folga é 1,50/1,25 = 1,20. TERMO tem razão 1,159 e TM100
    // 1,164 — os dois cabem, e o sem nota fica abaixo nas três faixas.
    for (const custo of [TERMO, TERMO_TM100]) {
      expect(custo.totalBruto / custo.totalLiquido).toBeLessThan(1.2)
      for (const p of tabelaDeFaixas(custo, M)) {
        expect(p.semPapel, `${p.faixa}: sem ${p.semPapel} × com ${p.comPapel}`).toBeLessThan(p.comPapel)
      }
    }
  })

  it('🔴 E INVERTE quando o imposto passa da folga — o caso do print de 17/08', () => {
    // TM25/1020, EPS 30, Natural 0,40 nas duas faces: razão 1,3248 contra folga
    // de 1,20. O sem nota sai R$ 92,09 contra R$ 83,42 do com nota — 10% MAIS
    // CARO, que é o que o Rodrigo viu na tela e chamou de sem sentido.
    //
    // Isto NÃO é bug de conta: é a régua de margem não comportando a diferença
    // de imposto. Some no dia em que o markup sem papel cair para ~13% (acima de
    // 100 m), ~20% (50–100) e ~28% (até 50) — os tetos medidos no catálogo
    // inteiro em 25/08. Enquanto isso, fica aqui declarado em vez de escondido.
    expect(TERMO_DO_PRINT.totalBruto / TERMO_DO_PRINT.totalLiquido).toBeGreaterThan(1.2)
    const p = precosNaFaixa(TERMO_DO_PRINT, M, 'ACIMA_100')
    expect(p.comPapel).toBe(83.42)
    expect(p.semPapel).toBe(92.09)
    expect(p.semPapel).toBeGreaterThan(p.comPapel)
  })

  it('o custo BRUTO manda no preço sem nota — é o que o Kaique confere na mão', () => {
    expect(TERMO.totalLiquido).toBeLessThan(TERMO.totalBruto)
    expect(precosNaFaixa(TERMO, M, 'ACIMA_100').semPapel).toBe(
      Math.round(TERMO.totalBruto * 1.25 * 100) / 100,
    )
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

// ─── O MÍNIMO É O DEGRAU DE BAIXO DA MESMA TABELA ──────────────────────────
//
// 🔴 Rodrigo, 20/09/2026, com o print do quadro de faixas: "o valor mínimo que
// pode ser colocado pode ser o acima de 100 m, no caso R$ 31,34. NUNCA abaixo
// disso."
//
// Até aqui o piso era o preço SEM PAPEL — outra tabela, outra base de custo —, e
// o espaço de negociação virava um resíduo que mudava a cada telha (3,39% numa,
// zero na seguinte). Agora é a própria escada de volume que a vendedora lê na
// tela: ela pode descer até o preço de +100 m, e nunca abaixo dele.
describe('🔴 o mínimo é o preço da faixa de +100 m', () => {
  it('com papel: 60 m vende a 112,21 e desce até 105,20 — o preço de +100 m', () => {
    const p = precoCalculado(TERMO, M, 60, 'COM_NF')
    expect(p.faixa).toBe('ACIMA_50')
    expect(p.cheio).toBe(112.21) // líquido 70,13 × 1,60
    expect(p.piso).toBe(105.2) // líquido 70,13 × 1,50 — a faixa de +100 m
    expect(p.descontoMaximoPct).toBe(6.25)
  })

  it('até 50 m o espaço é maior, porque o degrau de baixo está mais longe', () => {
    const p = precoCalculado(TERMO, M, 10, 'COM_NF')
    expect(p.cheio).toBe(119.22) // × 1,70
    expect(p.piso).toBe(105.2)
    expect(p.descontoMaximoPct).toBe(11.76)
  })

  it('🔴 na faixa de +100 m não há degrau abaixo: mínimo = preço, 0% de desconto', () => {
    const p = precoCalculado(TERMO, M, 150, 'COM_NF')
    expect(p.cheio).toBe(105.2)
    expect(p.piso).toBe(105.2)
    expect(p.descontoMaximoPct).toBe(0)
  })

  it('cada tabela desce até o SEU +100 m — sem papel não vira piso do com papel', () => {
    const sem = precoCalculado(TERMO, M, 60, 'SEM_NF')
    expect(sem.cheio).toBe(107.32) // bruto 81,30 × 1,32
    expect(sem.piso).toBe(101.63) // bruto 81,30 × 1,25
    // O piso do com papel é o com papel de +100 m (105,20), não os 101,63 daqui.
    expect(precoCalculado(TERMO, M, 60, 'COM_NF').piso).not.toBe(sem.piso)
  })

  it('revenda tem markup único nas três faixas — logo mínimo = preço', () => {
    const comRevenda: Margens = { ...M, revenda: { ACIMA_100: 25, ACIMA_50: 25, ABAIXO_50: 25 } }
    const p = precoCalculado(TERMO, comRevenda, 10, 'REVENDA')
    expect(p.cheio).toBe(101.63) // bruto 81,30 × 1,25
    expect(p.piso).toBe(101.63)
    expect(p.descontoMaximoPct).toBe(0)
  })

  it('a trava do mínimo continua funcionando com o preço calculado', () => {
    const p = precoCalculado(TERMO, M, 60, 'COM_NF')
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
    // O piso cai MENOS que o teto (−13,9% contra −24,3%) porque ele sai do custo
    // BRUTO. É o mesmo motivo pelo qual o espaço de negociação é estreito — ver
    // o teste abaixo.
    expect(c.depoisPiso).toBe(104.83)
    expect(c.variacaoPisoPct).toBe(-13.9)
  })

  it('🔴 o espaço de negociação é ESTREITO e varia por produto — 3,39% aqui', () => {
    // Com bases diferentes, a distância entre tabela e mínimo é o RESÍDUO de
    // duas contas: 1 − (bruto×1,25)/(líquido×1,50). Ela muda com o insumo, e no
    // caso do print chega a ZERO (o grampo segura o piso no próprio teto).
    //
    // Ou seja: a vendedora não tem um número fixo para saber quanto pode dar de
    // desconto — ele depende da telha. É consequência direta de sem-nota sair do
    // bruto, e some quando as margens sem papel caírem para os tetos medidos.
    expect(espacoDeNegociacaoPct(TERMO, M, 'ACIMA_100')).toBe(3.39)
    expect(espacoDeNegociacaoPct(TERMO, M, 'ABAIXO_50')).toBe(4.53)
    // No pior caso não sobra desconto nenhum.
    expect(precoCalculado(TERMO_DO_PRINT, M, 150, 'COM_NF').descontoMaximoPct).toBe(0)
  })

  it('margens maiores devolvem o espaço — a alavanca está na tela', () => {
    const maisFolga: Margens = {
      com_papel: { ACIMA_100: 89, ACIMA_50: 117, ABAIXO_50: 146 },
      sem_papel: { ACIMA_100: 40, ACIMA_50: 61, ABAIXO_50: 82 },
      revenda: null,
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
describe('🔴 a ordem entre as tabelas NÃO é garantida — é uma escolha de margem', () => {
  const PRINT: CustoComposicao = { itens: [], pesoPorMetroKg: 0, totalLiquido: 55.61, totalBruto: 73.67 }

  it('a telha do print continua invertida: 83,42 com nota, 92,09 sem nota', () => {
    const p = precosNaFaixa(PRINT, M, 'ACIMA_100')
    expect(p.comPapel).toBe(83.42) // líquido 55,61 × 1,50
    expect(p.semPapel).toBe(92.09) // BRUTO   73,67 × 1,25
    expect(p.semPapel).toBeGreaterThan(p.comPapel)
  })

  it('o pior custo do catálogo é onde a inversão é maior', () => {
    // TELHA SIMPLES Natural 0,40: razão 1,3294, a pior medida na matriz inteira.
    const PIOR: CustoComposicao = { itens: [], pesoPorMetroKg: 0, totalLiquido: 22.96, totalBruto: 30.53 }
    expect(PIOR.totalBruto / PIOR.totalLiquido).toBeGreaterThan(1.32)
    for (const p of tabelaDeFaixas(PIOR, M)) {
      expect(p.semPapel, `${p.faixa}`).toBeGreaterThan(p.comPapel)
    }
  })

  it('e é a MARGEM que resolve, não a base — com os tetos medidos, some', () => {
    // Os tetos vêm da varredura de 25/08 no catálogo inteiro: markup sem papel
    // abaixo de ~28% / ~20% / ~13% mantém o sem nota abaixo do com nota em TODO
    // produto, inclusive no pior. Este teste é a prova de que o conserto está no
    // número da tela de Margens, e não em mexer de novo na base do custo.
    const tetos: Margens = {
      com_papel: { ACIMA_100: 50, ACIMA_50: 60, ABAIXO_50: 70 },
      sem_papel: { ACIMA_100: 12, ACIMA_50: 20, ABAIXO_50: 27 },
      revenda: null,
      adicional_limpeza: 12,
    }
    const PIOR: CustoComposicao = { itens: [], pesoPorMetroKg: 0, totalLiquido: 22.96, totalBruto: 30.53 }
    for (const custo of [TERMO, TERMO_TM100, PRINT, PIOR]) {
      for (const p of tabelaDeFaixas(custo, tetos)) {
        expect(p.semPapel, `${p.faixa}: sem ${p.semPapel} × com ${p.comPapel}`).toBeLessThan(p.comPapel)
      }
    }
  })

  it('🔴 o grampo do piso segura o estrago enquanto a margem não muda', () => {
    // `precoCalculado` faz `Math.min(semPapel, cheio)`. Deixou de ser redundante:
    // é ele que impede a trava do mínimo de barrar a vendedora de vender pelo
    // PRÓPRIO preço de tabela, que foi o sintoma de 08/08 (mínimo R$ 42,74 com
    // ideal R$ 39,03). O preço da tabela sem nota continua alto — isso é da
    // margem —, mas o com nota não fica impossível de vender.
    const p = precoCalculado(PRINT, M, 150, 'COM_NF')
    expect(p.piso).toBeLessThanOrEqual(p.cheio)
    expect(p.piso).toBe(83.42)
    expect(p.descontoMaximoPct).toBe(0)
  })

  it('e continua valendo se alguém configurar markup sem papel MAIOR', () => {
    const invertidoDeProposito: Margens = {
      com_papel: { ACIMA_100: 20, ACIMA_50: 20, ABAIXO_50: 20 },
      sem_papel: { ACIMA_100: 90, ACIMA_50: 90, ABAIXO_50: 90 },
      revenda: null,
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
    // Cada uma cai para a SUA base — markup zero significa "não somei margem",
    // não "as duas viraram o mesmo número". Com nota para no líquido, sem nota
    // no bruto: a diferença que sobra é imposto, não sobra escondida.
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
    revenda: null,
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

  it('🔴 CADA tabela mostra a base que REALMENTE usou', () => {
    // 25/08: sem nota voltou a sair do bruto. A conferência é onde o Kaique
    // confere na mão — se ela somasse líquido enquanto o preço cobra bruto, o
    // botão viraria armadilha em vez de prova. Foi por não ver a origem que ele
    // validou 52,57 × 1,80 contra um número de outra conta, na call de 18/08.
    const com = extratoDoPreco(CUSTO, M, 300, 'COM_NF')
    const sem = extratoDoPreco(CUSTO, M, 300, 'SEM_NF')
    expect(com.baseUsada).toBe('LIQUIDO')
    expect(sem.baseUsada).toBe('BRUTO')
    expect(com.custoUsado).toBe(55.6)
    expect(sem.custoUsado).toBeGreaterThan(com.custoUsado)
    // E a soma dos insumos tem que fechar com a base declarada, nas duas.
    const somaCom = com.itens.reduce((a, i) => a + i.usado, 0)
    const somaSem = sem.itens.reduce((a, i) => a + i.usado, 0)
    expect(Math.round(somaCom * 100) / 100).toBe(com.custoUsado)
    expect(Math.round(somaSem * 100) / 100).toBe(sem.custoUsado)
  })

  it('traz cada insumo com a coluna que ENTROU na conta', () => {
    // Líquido e bruto aparecem lado a lado — a diferença de imposto continua
    // visível para quem confere —, mas `usado` marca o que valeu no preço.
    const sem = extratoDoPreco(CUSTO, M, 300, 'SEM_NF')
    const com = extratoDoPreco(CUSTO, M, 300, 'COM_NF')
    expect(sem.itens).toHaveLength(4)
    // Sem nota: a coluna que entrou é a BRUTA. Com nota: a líquida.
    expect(sem.itens[0].usado).toBe(sem.itens[0].bruto)
    expect(com.itens[0].usado).toBe(com.itens[0].liquido)
    expect(sem.itens[0].bruto).toBeGreaterThan(sem.itens[0].liquido)
    expect(sem.itens[2].descricao).toBe('EPS Trapézio 30')
    // A soma dos insumos tem que dar o custo usado — é a conferência do Kaique.
    const soma = sem.itens.reduce((a, i) => a + i.usado, 0)
    expect(Math.round(soma * 100) / 100).toBe(sem.custoUsado)
  })

  it('markup zero aparece como ×1 e preço igual ao custo', () => {
    const zerado: Margens = { com_papel: { ACIMA_100: 0, ACIMA_50: 0, ABAIXO_50: 0 }, sem_papel: { ACIMA_100: 0, ACIMA_50: 0, ABAIXO_50: 0 }, revenda: null, adicional_limpeza: 0 }
    const e = extratoDoPreco(CUSTO, zerado, 300, 'COM_NF')
    expect(e.multiplicador).toBe(1)
    expect(e.preco).toBe(e.custoUsado)
  })
})

// ── A ALAVANCA DA TELA DE MARGENS ───────────────────────────────────────────
//
// 🔴 25/08/2026, Rodrigo: "deixa que o próprio Kaique ajusta lá em margens".
// Se ele ajusta sozinho, a tela tem que responder QUAL número resolve — não só
// acusar que 684 preços estão invertidos. `tetoDoMarkupSemPapel` é essa resposta.
describe('tetoDoMarkupSemPapel', () => {
  it('o teto é o markup com papel dividido pela pior razão de custo', () => {
    // com 50% e razão 1,25:  1,50/1,25 = 1,20  →  20%
    expect(tetoDoMarkupSemPapel(50, 1.25)).toBe(20)
    // com 70% e razão 1,25:  1,70/1,25 = 1,36  →  36%
    expect(tetoDoMarkupSemPapel(70, 1.25)).toBe(36)
  })

  it('🔴 arredonda PARA BAIXO — o teto é exclusivo, empate ainda é empate', () => {
    // 1,50/1,3294 = 1,12833…  →  12,8%, nunca 12,9%
    expect(tetoDoMarkupSemPapel(50, 1.3294)).toBe(12.8)
  })

  it('no teto os preços EMPATAM (e empate não é inversão); um passo acima inverte', () => {
    const custo: CustoComposicao = { itens: [], pesoPorMetroKg: 0, totalLiquido: 22.96, totalBruto: 30.53 }
    const razao = custo.totalBruto / custo.totalLiquido
    const teto = tetoDoMarkupSemPapel(50, razao)
    const com = (m: number) => ({ com_papel: { ACIMA_100: 50, ACIMA_50: 60, ABAIXO_50: 70 }, sem_papel: { ACIMA_100: m, ACIMA_50: m, ABAIXO_50: m }, revenda: null, adicional_limpeza: 0 })
    const noTeto = precosNaFaixa(custo, com(teto), 'ACIMA_100')
    expect(noTeto.semPapel).toBeLessThanOrEqual(noTeto.comPapel)
    expect(precosNaFaixa(custo, com(teto + 1), 'ACIMA_100').semPapel).toBeGreaterThan(
      precosNaFaixa(custo, com(teto + 1), 'ACIMA_100').comPapel,
    )
  })

  it('razão inválida não vira teto absurdo — devolve o próprio com papel', () => {
    expect(tetoDoMarkupSemPapel(50, 0)).toBe(50)
    expect(tetoDoMarkupSemPapel(50, Number.NaN)).toBe(50)
  })
})

describe('piorRazaoDeCusto', () => {
  it('reconstrói a razão de custo a partir dos preços invertidos', () => {
    const custo: CustoComposicao = { itens: [], pesoPorMetroKg: 0, totalLiquido: 22.96, totalBruto: 30.53 }
    const p = precosNaFaixa(custo, M, 'ACIMA_100')
    const razao = piorRazaoDeCusto([{ comPapel: p.comPapel, semPapel: p.semPapel }], M)
    expect(razao).toBeCloseTo(custo.totalBruto / custo.totalLiquido, 3)
  })

  it('pega a PIOR, não a primeira', () => {
    const leve: CustoComposicao = { itens: [], pesoPorMetroKg: 0, totalLiquido: 70.13, totalBruto: 81.3 }
    const pesado: CustoComposicao = { itens: [], pesoPorMetroKg: 0, totalLiquido: 22.96, totalBruto: 30.53 }
    const par = (c: CustoComposicao) => {
      const p = precosNaFaixa(c, M, 'ACIMA_100')
      return { comPapel: p.comPapel, semPapel: p.semPapel }
    }
    expect(piorRazaoDeCusto([par(leve), par(pesado)], M)).toBeCloseTo(30.53 / 22.96, 3)
  })

  it('sem invertidos não há razão a reportar', () => {
    expect(piorRazaoDeCusto([], M)).toBe(0)
    // …e a tela não desenha o bloco nesse caso — o teto viraria ruído.
    expect(tetoDoMarkupSemPapel(50, piorRazaoDeCusto([], M))).toBe(50)
  })
})

// ─── A TERCEIRA TABELA: REVENDA (migration 067) ─────────────────────────────
//
// Rodrigo, 31/08/2026: "crie o markup para REVENDA, a 3ª tabela."
//
// O que estes testes protegem é a decisão de que revenda NÃO CONFIGURADA é
// `null` e não zero — zero é markup válido e venderia a telha pelo custo.

describe('markup de revenda', () => {
  const CUSTO_REV = { totalLiquido: 20, totalBruto: 26, itens: [], custoUsado: 20 } as never
  const COM_REVENDA: Margens = {
    com_papel: { ACIMA_100: 50, ACIMA_50: 60, ABAIXO_50: 70 },
    sem_papel: { ACIMA_100: 25, ACIMA_50: 32, ABAIXO_50: 40 },
    revenda: { ACIMA_100: 30, ACIMA_50: 33, ABAIXO_50: 35 },
    adicional_limpeza: 0,
  }
  const SEM_REVENDA: Margens = { ...COM_REVENDA, revenda: null }

  it('🔴 a revenda sai do custo BRUTO — a planilha do Kaique manda (17/09/2026)', () => {
    // 26 × 1,30 = 33,80. Nasceu saindo do líquido (daria 26,00) por raciocínio
    // fiscal; a planilha "PREÇO 17-09-26 vendedores" mostrou que a casa faz pelo
    // bruto — 353 dos 358 produtos batem em `bruto × 1,25`, na vírgula.
    const p = precosNaFaixa(CUSTO_REV, COM_REVENDA, 'ACIMA_100')
    expect(p.revenda).toBe(33.8)
    expect(p.revenda).not.toBe(26)
  })

  it('cada faixa usa o seu markup', () => {
    expect(precosNaFaixa(CUSTO_REV, COM_REVENDA, 'ACIMA_100').revenda).toBe(33.8) // 26 × 1,30
    expect(precosNaFaixa(CUSTO_REV, COM_REVENDA, 'ACIMA_50').revenda).toBe(34.58) // 26 × 1,33
    expect(precosNaFaixa(CUSTO_REV, COM_REVENDA, 'ABAIXO_50').revenda).toBe(35.1) // 26 × 1,35
  })

  it('a ordem entre revenda e varejo é decidida pelo MARKUP, não por esta função', () => {
    // Com o markup da planilha (25% sobre o bruto) a revenda fica abaixo do
    // com papel; com um markup alto, acima. Quem escolhe é a tela de Margens.
    const planilha: Margens = { ...COM_REVENDA, revenda: { ACIMA_100: 25, ACIMA_50: 25, ABAIXO_50: 25 } }
    expect(precosNaFaixa(CUSTO_REV, planilha, 'ACIMA_100').revenda).toBe(32.5) // 26 × 1,25
  })

  it('⚠️ contra o SEM PAPEL a ordem não é garantida — e o motivo é conhecido', () => {
    // Neste custo o bruto é 1,30× o líquido, e 1,25 × 1,30 > 1,30: o sem papel
    // (32,50) passa a revenda (26,00) e até o com papel (30,00).
    //
    // NÃO É BUG DESTE MÓDULO. É a mesma inversão que atinge 98 dos 371 produtos
    // do catálogo, documentada em `precoCalculado` e em
    // docs/PRECO_COM_E_SEM_NOTA.md, e que só se resolve quando o Kaique ajustar
    // as margens. Este teste existe para que ninguém "conserte" a revenda
    // tentando forçar uma ordem que as margens de hoje não produzem.
    const p = precosNaFaixa(CUSTO_REV, COM_REVENDA, 'ACIMA_100')
    expect(p.semPapel).toBe(32.5)
    expect(p.semPapel).toBeGreaterThan(p.comPapel)
  })

  it('🔴 sem configuração, a revenda é NULL — nunca zero', () => {
    const p = precosNaFaixa(CUSTO_REV, SEM_REVENDA, 'ACIMA_100')
    expect(p.revenda).toBeNull()
    // Zero teria virado preço = custo, sem nada avisar.
    expect(p.revenda).not.toBe(0)
    expect(p.revenda).not.toBe(20)
  })

  it('🔴 escolher REVENDA sem ela configurada cai no COM PAPEL, não no custo', () => {
    // Erra para o lado que alguém percebe: o cliente reclama do preço alto.
    const p = precoCalculado(CUSTO_REV, SEM_REVENDA, 300, 'REVENDA')
    expect(p.cheio).toBe(30) // = com papel (20 × 1,50)
    expect(p.cheio).not.toBe(20)
  })

  it('com revenda configurada, precoCalculado usa ela', () => {
    // 26 (bruto) × 1,30 — a revenda passou a sair do bruto em 17/09/2026.
    const p = precoCalculado(CUSTO_REV, COM_REVENDA, 300, 'REVENDA')
    expect(p.cheio).toBe(33.8)
  })

  it('a margem do TIPO herda a revenda do padrão quando o tipo não tem', () => {
    const doTipo = margensDoTipo(COM_REVENDA, {
      TERMO: {
        com_papel: { ACIMA_100: 40, ACIMA_50: 40, ABAIXO_50: 40 },
        sem_papel: { ACIMA_100: 20, ACIMA_50: 20, ABAIXO_50: 20 },
        revenda: null,
      },
    }, 'TERMO')
    // O tipo mandou nas duas primeiras; a revenda veio do padrão da casa.
    expect(doTipo.com_papel.ACIMA_100).toBe(40)
    expect(doTipo.revenda).toEqual({ ACIMA_100: 30, ACIMA_50: 33, ABAIXO_50: 35 })
  })

  it('o tipo pode ter revenda PRÓPRIA, e ela vence', () => {
    const doTipo = margensDoTipo(COM_REVENDA, {
      TERMO: {
        com_papel: { ACIMA_100: 40, ACIMA_50: 40, ABAIXO_50: 40 },
        sem_papel: { ACIMA_100: 20, ACIMA_50: 20, ABAIXO_50: 20 },
        revenda: { ACIMA_100: 28, ACIMA_50: 28, ABAIXO_50: 28 },
      },
    }, 'TERMO')
    expect(doTipo.revenda!.ACIMA_100).toBe(28)
  })
})

describe('🔴 o formulário só liga a revenda com as TRÊS faixas preenchidas', () => {
  const base = { cp_100: 50, cp_50: 60, cp_0: 70, sp_100: 25, sp_50: 32, sp_0: 40 }

  it('as três preenchidas viram a tabela', () => {
    const m = margensDeFormulario({ ...base, rv_100: 30, rv_50: 33, rv_0: 35 })
    expect(m.revenda).toEqual({ ACIMA_100: 30, ACIMA_50: 33, ABAIXO_50: 35 })
  })

  it('🔴 uma faixa faltando desliga a tabela inteira — meio preenchido é não preenchido', () => {
    // Sem esta regra, a faixa vazia viraria 0 e aquela metragem sairia pelo custo.
    expect(margensDeFormulario({ ...base, rv_100: 30, rv_50: 33, rv_0: null }).revenda).toBeNull()
    expect(margensDeFormulario({ ...base, rv_100: null, rv_50: 33, rv_0: 35 }).revenda).toBeNull()
  })

  it('nenhuma preenchida, tabela desligada', () => {
    expect(margensDeFormulario(base).revenda).toBeNull()
  })

  it('🔴 zero nas três é CONFIGURAÇÃO, não ausência — o Kaique zera para testar', () => {
    // Mesma razão da nota em `margensDeFormulario`: foi zerando os campos que
    // ele descobriu o bug de 17/08. Zero tem que continuar sendo um valor.
    const m = margensDeFormulario({ ...base, rv_100: 0, rv_50: 0, rv_0: 0 })
    expect(m.revenda).toEqual({ ACIMA_100: 0, ACIMA_50: 0, ABAIXO_50: 0 })
  })
})

// ─── O PREÇO É O DA TABELA ESCOLHIDA ────────────────────────────────────────
//
// 🔴 A PLANILHA MANDA (Rodrigo, 17/09/2026): "tem que ficar igual ela"
// (PREÇO 17-09-26 vendedores.xlsx).
//
// Entre 09/09 e 17/09 houve aqui um grampo que rebaixava o sem papel até o com
// papel, posto por uma frase dele ("SEM NF precisa ser mais barato"). O efeito
// medido em 17/09: nos 18 produtos onde a razão bruto/líquido é alta (chapa
// Natural 0,40, alguns Termoforro), as duas tabelas mostravam o MESMO número e
// trocar C/ Papel ↔ S/ Papel não mudava o preço na tela da vendedora.
//
// A planilha da casa tem esses produtos com o sem nota ACIMA do com nota. Não é
// descuido: é o preço que a Toledo pratica. A ordem entre as tabelas é
// consequência do markup (tela de Margens, que lista os invertidos e o teto por
// faixa), nunca de um teto escondido no cálculo.
describe('🔴 o preço sai igual à planilha da casa', () => {
  // Telha Simples TM25/1020 Natural 0,40 — a linha 2 da aba ITENS, e o item que
  // abriu o caso (ORC 10013). Custo conferido contra o cadastro e contra a aba
  // INSUMOS_CUSTOS da planilha.
  const SIMPLES_040: CustoComposicao = { itens: [], pesoPorMetroKg: 3.65, totalLiquido: 18.99297575, totalBruto: 25.2497875 }
  // Os multiplicadores da planilha: 1,65 · 1,8975 · 2,145 (com nota, sobre o
  // líquido) e 1,30 · 1,495 · 1,69 (sem nota, sobre o bruto); revenda 1,25.
  const DA_PLANILHA: Margens = {
    com_papel: { ACIMA_100: 65, ACIMA_50: 89.75, ABAIXO_50: 114.5 },
    sem_papel: { ACIMA_100: 30, ACIMA_50: 49.5, ABAIXO_50: 69 },
    revenda: { ACIMA_100: 25, ACIMA_50: 25, ABAIXO_50: 25 },
    adicional_limpeza: 12,
  }

  it('com nota, sem nota e revenda batem com as células da planilha', () => {
    const faixas = [
      ['ACIMA_100', 31.34, 32.82, 31.56],
      ['ACIMA_50', 36.04, 37.75, 31.56],
      ['ABAIXO_50', 40.74, 42.67, 31.56],
    ] as const
    for (const [faixa, comNota, semNota, revenda] of faixas) {
      const p = precosNaFaixa(SIMPLES_040, DA_PLANILHA, faixa)
      expect(p.comPapel, `com nota ${faixa}`).toBe(comNota)
      expect(p.semPapel, `sem nota ${faixa}`).toBe(semNota)
      expect(p.revenda, `revenda ${faixa}`).toBe(revenda)
    }
  })

  it('🔴 sem nota ACIMA do com nota não é rebaixado — é o que a planilha pratica', () => {
    const sem = precoCalculado(SIMPLES_040, DA_PLANILHA, 57.2, 'SEM_NF')
    const com = precoCalculado(SIMPLES_040, DA_PLANILHA, 57.2, 'COM_NF')
    expect(com.cheio).toBe(36.04)
    expect(sem.cheio).toBe(37.75)
    expect(sem.cheio).toBeGreaterThan(com.cheio)
  })

  it('🔴 e por isso trocar C/ Papel ↔ S/ Papel MUDA o preço — o defeito de 17/09', () => {
    for (const metros of [10, 57.2, 300]) {
      const sem = precoCalculado(SIMPLES_040, DA_PLANILHA, metros, 'SEM_NF')
      const com = precoCalculado(SIMPLES_040, DA_PLANILHA, metros, 'COM_NF')
      expect(sem.cheio, `${metros} m`).not.toBe(com.cheio)
    }
  })

  it('quando o markup manda, o sem nota sai mais barato — a ordem é da margem', () => {
    const semPapelBaixo: Margens = { ...DA_PLANILHA, sem_papel: { ACIMA_100: 20, ACIMA_50: 30, ABAIXO_50: 40 } }
    const sem = precoCalculado(SIMPLES_040, semPapelBaixo, 57.2, 'SEM_NF')
    const com = precoCalculado(SIMPLES_040, semPapelBaixo, 57.2, 'COM_NF')
    expect(sem.cheio).toBeLessThan(com.cheio)
  })
})
