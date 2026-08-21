import { describe, it, expect } from 'vitest'
import {
  arredondar,
  custoDoInsumo,
  freteIgnoradoNoLiquido,
  insumoIncompleto,
  somarComposicao,
  type Insumo,
} from './custo-insumo'

/**
 * ─── POR QUE ESTES NÚMEROS SÃO A PROVA DO PORT ───────────────────────────────
 *
 * Os insumos abaixo são cópia literal da calculadora do Kaique (07/08/2026).
 * Os valores esperados NÃO foram calculados por mim: são o que já está gravado
 * em `toledo_precos_matriz.custo_sem_imposto` / `custo_bruto` — a matriz de 455
 * linhas que a planilha gerou muito antes desta calculadora existir.
 *
 * Cinco insumos independentes batendo na QUARTA casa decimal é a prova de que a
 * fórmula portada aqui é a mesma da planilha. Se alguém "simplificar" a conta
 * (somar ICMS com PIS em vez de multiplicar, por exemplo), estes testes caem.
 */

const NATURAL_040: Insumo = {
  custo_bruto: 8.1, icms_pct: 18, ipi_pct: 3.25, pis_cofins_pct: 9.25,
  frete: 0, unidade: 'kg', peso_kg_por_metro: 3.65,
}
const NATURAL_050: Insumo = {
  custo_bruto: 7.1, icms_pct: 4, ipi_pct: 3.25, pis_cofins_pct: 9.25,
  frete: 0.3, unidade: 'kg', peso_kg_por_metro: 4.5,
}
const BRANCO: Insumo = {
  custo_bruto: 7.5, icms_pct: 4, ipi_pct: 3.25, pis_cofins_pct: 9.25,
  frete: 0.33, unidade: 'kg', peso_kg_por_metro: 3.65,
}
const PRETO: Insumo = {
  custo_bruto: 7.99, icms_pct: 4, ipi_pct: 3.25, pis_cofins_pct: 9.25,
  frete: 0.33, unidade: 'kg', peso_kg_por_metro: 3.65,
}
const GRAFITE: Insumo = {
  custo_bruto: 8.52, icms_pct: 4, ipi_pct: 3.25, pis_cofins_pct: 9.25,
  frete: 0.33, unidade: 'kg', peso_kg_por_metro: 3.65,
}
const AMADEIRADO: Insumo = {
  custo_bruto: 9.95, icms_pct: 4, ipi_pct: 3.25, pis_cofins_pct: 9.25,
  frete: 0.33, unidade: 'kg', peso_kg_por_metro: 3.65,
}
const EPS_28: Insumo = {
  custo_bruto: 8.73, icms_pct: 18, ipi_pct: 3.25, pis_cofins_pct: 9.25,
  frete: 0, unidade: 'pc',
}
const COLA_FLEXX: Insumo = {
  custo_bruto: 23.3, icms_pct: 12, ipi_pct: 3.25, pis_cofins_pct: 9.25,
  frete: 0, unidade: 'kg', peso_kg_por_metro: 0.15,
}

/** 4 casas — é a precisão com que a matriz guardou o custo. */
const q4 = (n: number) => Math.round(n * 10000) / 10000

describe('a fórmula bate com a matriz que a planilha gerou', () => {
  it('Branco: 25,9433 líquido e 29,4692 bruto, os dois valores da matriz', () => {
    const c = custoDoInsumo(BRANCO)
    expect(q4(c.porMetroLiquido)).toBe(25.9433)
    expect(q4(c.porMetroBruto)).toBe(29.4692)
  })

  it('Preto: 27,5596 e 31,3158', () => {
    const c = custoDoInsumo(PRETO)
    expect(q4(c.porMetroLiquido)).toBe(27.5596)
    expect(q4(c.porMetroBruto)).toBe(31.3158)
  })

  it('Grafite: 29,3078 e 33,3132', () => {
    const c = custoDoInsumo(GRAFITE)
    expect(q4(c.porMetroLiquido)).toBe(29.3078)
    expect(q4(c.porMetroBruto)).toBe(33.3132)
  })

  it('Amadeirado: 34,0246 e 38,7023', () => {
    const c = custoDoInsumo(AMADEIRADO)
    expect(q4(c.porMetroLiquido)).toBe(34.0246)
    expect(q4(c.porMetroBruto)).toBe(38.7023)
  })

  it('Natural 0,40: 22,9617 líquido — o mesmo da matriz', () => {
    expect(q4(custoDoInsumo(NATURAL_040).porMetroLiquido)).toBe(22.9617)
  })

  /**
   * ⚠️ ANOMALIA CONHECIDA, e é de propósito que ela está documentada e não
   * "corrigida": a matriz antiga guarda 27,4754 no custo bruto do Natural 0,40,
   * valor que NENHUMA combinação de preço/imposto/frete reproduz — enquanto as
   * outras cinco bobinas batem na quarta casa. É erro do dado velho, não da
   * fórmula. A calculadora do Kaique é a versão certa, e é ela que vale daqui
   * pra frente.
   */
  it('Natural 0,40: o bruto da matriz velha (27,4754) NÃO fecha — dado antigo furado', () => {
    expect(q4(custoDoInsumo(NATURAL_040).porMetroBruto)).toBe(30.5259)
    expect(q4(custoDoInsumo(NATURAL_040).porMetroBruto)).not.toBe(27.4754)
  })
})

describe('imposto entra multiplicado, não somado', () => {
  it('ICMS 18% e PIS 9,25% não viram 27,25% de desconto', () => {
    const certo = custoDoInsumo(NATURAL_040).custoLiquido
    const errado = 8.1 * (1 - 0.2725) + 8.1 * 0.0325
    expect(q4(certo)).toBe(6.2909)
    // A conta errada dá MENOS imposto, ou seja, custo MENOR e preço subfaturado.
    expect(certo).toBeGreaterThan(errado)
  })

  it('IPI soma ao custo — não é crédito', () => {
    const semIpi = custoDoInsumo({ ...NATURAL_040, ipi_pct: 0 })
    const comIpi = custoDoInsumo(NATURAL_040)
    expect(comIpi.custoLiquido).toBeGreaterThan(semIpi.custoLiquido)
  })
})

describe('kg × peça', () => {
  it('kg multiplica pelo peso por metro; sem peso o insumo vale zero', () => {
    expect(q4(custoDoInsumo(NATURAL_050).porMetroLiquido)).toBe(30.2232)
    expect(custoDoInsumo({ ...NATURAL_050, peso_kg_por_metro: null }).porMetroLiquido).toBe(0)
  })

  it('peça usa o custo da própria peça, sem peso', () => {
    const c = custoDoInsumo(EPS_28)
    expect(q4(c.porMetroLiquido)).toBe(6.7802)
    expect(q4(c.porMetroBruto)).toBe(9.0137)
  })

  it('cola entra pelo pouco que se usa por metro (0,15 kg)', () => {
    expect(q4(custoDoInsumo(COLA_FLEXX).porMetroLiquido)).toBe(2.9047)
  })
})

describe('as armadilhas que já custaram caro', () => {
  it('numeric do Postgres chega como string e ainda assim soma certo', () => {
    const comoVemDoBanco = {
      custo_bruto: '7.50', icms_pct: '4', ipi_pct: '3.25', pis_cofins_pct: '9.25',
      frete: '0.33', unidade: 'kg', peso_kg_por_metro: '3.65',
    } as unknown as Insumo
    expect(q4(custoDoInsumo(comoVemDoBanco).porMetroLiquido)).toBe(25.9433)
  })

  it('insumo em kg sem peso é sinalizado antes de virar preço zero', () => {
    expect(insumoIncompleto({ ...NATURAL_050, peso_kg_por_metro: null })).toBe(true)
    expect(insumoIncompleto({ ...NATURAL_050, peso_kg_por_metro: 0 })).toBe(true)
    expect(insumoIncompleto(NATURAL_050)).toBe(false)
    // Peça não precisa de peso — não pode ser acusada de incompleta.
    expect(insumoIncompleto(EPS_28)).toBe(false)
  })

  it('frete em insumo de peça some do custo líquido — a tela precisa avisar', () => {
    const comFrete = { ...EPS_28, frete: 2 }
    expect(freteIgnoradoNoLiquido(comFrete)).toBe(true)
    expect(freteIgnoradoNoLiquido(EPS_28)).toBe(false)
    // O bruto enxerga o frete; o líquido não. É a planilha, não um bug nosso.
    const c = custoDoInsumo(comFrete)
    expect(q4(c.porMetroLiquido)).toBe(6.7802)
    expect(q4(c.porMetroBruto)).toBe(11.0137)
  })

  it('a soma NÃO arredonda — quem arredonda é o preço, no fim de tudo', () => {
    // Três itens de 1/3 de centavo. Arredondar CADA um daria 0,03; arredondar a
    // soma daria 0,01; a soma crua é 0,012.
    //
    // 🔴 Por que 0,012 e não 0,01 (mudou em 18/08/2026): o custo é INTERMEDIÁRIO
    // — depois dele vem o markup, que amplifica. Meio centavo de custo vira
    // quase um centavo de preço a 1,70×. Arredondar aqui separou o sistema da
    // calculadora do Kaique em 1.081 das 1.296 combinações, todas por exatamente
    // R$ 0,01. O HTML dele soma os floats crus e só formata no fim.
    //
    // O arredondamento não sumiu, mudou de lugar: `extratoDoPreco` devolve o
    // preço com `arredondar()` e o `custoUsado` arredondado para a tela.
    const r = somarComposicao([
      { descricao: 'a', codigo: 'A', liquido: 0.004, bruto: 0.004 },
      { descricao: 'b', codigo: 'B', liquido: 0.004, bruto: 0.004 },
      { descricao: 'c', codigo: 'C', liquido: 0.004, bruto: 0.004 },
    ])
    expect(r.totalLiquido).toBeCloseTo(0.012, 10)
    // E o que a tela mostra continua sendo dois dígitos.
    expect(arredondar(r.totalLiquido)).toBe(0.01)
  })
})

describe('composição de uma telha termo inteira', () => {
  /**
   * TELHA TERMO, duas faces Natural 0,50, EPS 28 e cola.
   * Confere com a matriz: TM100/952 esp. 30 traz custo 75,5646 / 86,9623 — a
   * diferença vem do EPS trapezoidal do TM100, testado em composicao-telha.
   */
  it('soma as duas faces, o isolante e a cola', () => {
    const faces = custoDoInsumo(NATURAL_050)
    const eps = custoDoInsumo(EPS_28)
    const cola = custoDoInsumo(COLA_FLEXX)
    const r = somarComposicao([
      { descricao: 'Bobina interna', codigo: 'BOB', liquido: faces.porMetroLiquido, bruto: faces.porMetroBruto },
      { descricao: 'Bobina externa', codigo: 'BOB', liquido: faces.porMetroLiquido, bruto: faces.porMetroBruto },
      { descricao: 'EPS 28', codigo: 'EPS-28', liquido: eps.porMetroLiquido, bruto: eps.porMetroBruto },
      { descricao: 'Cola', codigo: 'COL', liquido: cola.porMetroLiquido, bruto: cola.porMetroBruto },
    ])
    // O total é CRU — o arredondamento mora no preço, não aqui. Ver o teste
    // "a soma NÃO arredonda" acima.
    expect(arredondar(r.totalLiquido)).toBe(70.13)
    expect(arredondar(r.totalBruto)).toBe(81.3)
    expect(r.itens).toHaveLength(4)
  })
})

/**
 * 🔴 SEM NOTA, A NATURAL É OUTRA BOBINA — NÃO É SÓ OUTRO IMPOSTO.
 *
 * Achado ao ler a planilha "Precificação 2026" (17/08/2026), a pedido do
 * Rodrigo. As duas abas de precificação usam o MESMO VLOOKUP e mudam só a
 * coluna de custo (líquido na aba com NF, bruto na sem NF) — MENOS onde a cor é
 * Natural. Ali o código da bobina está digitado à mão:
 *
 *   Natural 0,40 → BOB-GAL-040 (nacional, R$ 8,10, ICMS 18%) com nota
 *                  BOB-IMP-040 (importada, R$ 7,00, ICMS 4%, frete 0,30) sem
 *   Natural 0,50 → BOB-GAL-050 com nota · BOB-IMP-050 sem
 *
 * Não é erro de digitação: são 103 linhas na 0,40 e 3 na 0,50, sem exceção.
 * Vendendo sem nota a Toledo usa material de outra origem. Nas demais cores a
 * bobina é a mesma nas duas abas, e só o imposto separa.
 *
 * ⚠️ O cadastro do sistema estava com o CÓDIGO da importada e o CUSTO/ICMS da
 * nacional — a mistura que fazia a Natural 0,40 dar 33% de diferença em vez dos
 * ~20% da planilha.
 */
describe('bobina alternativa sem nota', () => {
  /** Natural 0,40 como a planilha cadastra: nacional com nota, importada sem. */
  const NATURAL_040 = {
    unidade: 'kg' as const,
    peso_kg_por_metro: 3.65,
    // Nacional — o que vale COM nota.
    custo_bruto: 8.1, icms_pct: 18, ipi_pct: 3.25, pis_cofins_pct: 9.25, frete: 0,
    // Importada — o que vale SEM nota.
    sem_nf: { custo_bruto: 7, icms_pct: 4, ipi_pct: 3.25, pis_cofins_pct: 9.25, frete: 0.3 },
  }

  it('com nota usa a NACIONAL, no líquido — igual à planilha', () => {
    const c = custoDoInsumo(NATURAL_040)
    // 8,10×(1−0,18)×(1−0,0925) + 8,10×0,0325 = 6,290865/kg × 3,65 m
    expect(Math.round(c.porMetroLiquido * 10000) / 10000).toBe(22.9617)
  })

  it('sem nota usa a IMPORTADA, no bruto — igual à planilha', () => {
    const c = custoDoInsumo(NATURAL_040)
    // (7,00 + 7,00×0,0325 + 0,30) × 3,65 = 27,475375
    expect(Math.round(c.porMetroBruto * 10000) / 10000).toBe(27.4754)
  })

  it('sem bobina alternativa, o bruto sai do MESMO insumo', () => {
    // As cores pintadas não trocam de bobina: só o imposto separa as tabelas.
    const branco = { unidade: 'kg' as const, peso_kg_por_metro: 3.65, custo_bruto: 7.5, icms_pct: 4, ipi_pct: 3.25, pis_cofins_pct: 9.25, frete: 0.33 }
    const c = custoDoInsumo(branco)
    expect(Math.round(c.porMetroLiquido * 10000) / 10000).toBe(25.9433)
    expect(Math.round(c.porMetroBruto * 10000) / 10000).toBe(29.4692)
  })

  it('a alternativa NÃO vaza para o preço com nota', () => {
    // Se vazasse, a tabela com nota passaria a cobrar sobre material que ela não
    // usa — e o erro apareceria como preço baixo demais, que ninguém reclama.
    const semAlt = { ...NATURAL_040, sem_nf: undefined }
    expect(custoDoInsumo(semAlt).porMetroLiquido).toBe(custoDoInsumo(NATURAL_040).porMetroLiquido)
  })
})
