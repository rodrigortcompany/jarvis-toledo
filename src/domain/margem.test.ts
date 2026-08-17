import { describe, it, expect } from 'vitest'
import {
  compararComMatriz,
  espacoDeNegociacaoPct,
  MARGENS_DA_CALCULADORA,
  origemDe,
  precoCalculado,
  precosNaFaixa,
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
    expect(p.semPapel).toBe(87.66) // 70,13 × 1,25 — mesma base do com papel (17/08/2026)
  })

  it('de 50 a 100 m: 60% e 32%', () => {
    const p = precosNaFaixa(TERMO, M, 'ACIMA_50')
    expect(p.comPapel).toBe(112.21)
    expect(p.semPapel).toBe(92.57) // 70,13 × 1,32
  })

  it('abaixo de 50 m: 70% e 40%', () => {
    const p = precosNaFaixa(TERMO, M, 'ABAIXO_50')
    expect(p.comPapel).toBe(119.22)
    expect(p.semPapel).toBe(98.18) // 70,13 × 1,40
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
    // ⚠️ O PISO DESCEU JUNTO COM O SEM PAPEL (17/08/2026). Era 101,63 e virou
    // 87,66, porque o mínimo do com papel É o preço sem papel. Efeito colateral
    // REAL da correção: o espaço de desconto da vendedora foi de 3,4% para
    // 16,7%. Está aqui escrito para o Kaique decidir se é isso que ele quer —
    // se não for, o caminho é subir o markup do sem papel na tela de Margens,
    // não voltar a inverter a base.
    expect(p.piso).toBe(87.66)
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
    // O piso caiu mais que antes: ele agora sai do MESMO custo do cheio, com o
    // markup menor. Era 104,83 (-13,9%).
    expect(c.depoisPiso).toBe(90.08)
    expect(c.variacaoPisoPct).toBe(-26.01)
  })

  it('o espaço de negociação é a diferença dos dois markups', () => {
    // Era 3,39% enquanto o sem papel saía do custo bruto: a diferença de base
    // comia quase todos os 25 pontos de markup a menos. Agora que as duas
    // tabelas partem do mesmo custo, sobra o que a tela de Margens promete.
    expect(espacoDeNegociacaoPct(TERMO, M, 'ACIMA_100')).toBe(16.67)
    // Abaixo de 50 m: 70% contra 40% sobre a mesma base. Era 4,53%.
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
describe('sem papel nunca pode custar mais que com papel', () => {
  it('em TODAS as faixas, o sem papel sai abaixo', () => {
    for (const faixa of ['ACIMA_100', 'ACIMA_50', 'ABAIXO_50'] as const) {
      const p = precosNaFaixa(TERMO, M, faixa)
      expect(p.semPapel, `${faixa}: sem papel ficou >= com papel`).toBeLessThan(p.comPapel)
    }
  })

  it('vale para outra composição também — não é sorte de um produto', () => {
    for (const custo of [TERMO_TM100, TERMO_DO_PRINT]) {
      for (const faixa of ['ACIMA_100', 'ACIMA_50', 'ABAIXO_50'] as const) {
        const p = precosNaFaixa(custo, M, faixa)
        expect(p.semPapel, `${faixa}: sem papel ficou >= com papel`).toBeLessThan(p.comPapel)
      }
    }
  })

  it('o caso EXATO do print deixa de sair invertido', () => {
    // Antes: 83,42 com papel e 92,09 sem — o sem nota custava R$ 8,67 a mais
    // por metro, que num pedido de 300 m vira R$ 2.601 cobrados a mais de quem
    // pediu justamente a opção mais barata.
    const p = precosNaFaixa(TERMO_DO_PRINT, M, 'ACIMA_100')
    expect(p.comPapel).toBe(83.42)
    expect(p.semPapel).toBe(69.51)
  })

  it('o preço COM papel não muda — quem cai é o sem papel', () => {
    // A correção não podia reprecificar o que já está sendo vendido com nota.
    const p = precosNaFaixa(TERMO, M, 'ACIMA_100')
    expect(p.comPapel).toBe(105.2)
    expect(p.semPapel).toBe(87.66)
  })

  it('a diferença é exatamente a diferença dos markups', () => {
    // 50% contra 25% sobre a MESMA base: é isso que a tela de Margens promete.
    const p = precosNaFaixa(TERMO, M, 'ACIMA_100')
    expect(Math.round((p.comPapel / p.semPapel) * 1000) / 1000).toBe(1.2)
  })
})
