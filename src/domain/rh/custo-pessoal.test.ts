import { describe, it, expect } from 'vitest'
import { custoMensal, custoDaFolha, situacaoFerias, ENCARGOS_ZERADOS, type EncargosPct } from './custo-pessoal'

/** Lucro Real: INSS 20 + RAT 2 + terceiros 5,8 + FGTS 8 = 35,8%. */
const LUCRO_REAL: EncargosPct = { inssPatronal: 20, rat: 2, terceiros: 5.8, fgts: 8 }
/** Simples Nacional: sem INSS patronal nem terceiros; FGTS continua. */
const SIMPLES: EncargosPct = { inssPatronal: 0, rat: 0, terceiros: 0, fgts: 8 }

describe('as provisões que o Kaique pediu para o DRE', () => {
  it('1/12 do salário vira provisão de 13º', () => {
    const c = custoMensal({ salario: 3000, encargos: LUCRO_REAL })
    expect(c.provisao13).toBe(250) // 3000 ÷ 12
  })

  it('🔴 as férias provisionam 1/12 MAIS o terço constitucional', () => {
    // Art. 7º XVII: férias com pelo menos 1/3 a mais. Provisionar só 1/12
    // esconde o terço, que é 33% do custo de férias.
    const c = custoMensal({ salario: 3000, encargos: LUCRO_REAL })
    expect(c.provisaoFerias).toBe(333.33) // (3000/12) × 1,3333
    expect(c.provisaoFerias).toBeGreaterThan(c.provisao13)
  })

  it('🔴 o encargo incide sobre as PROVISÕES também, não só sobre o salário', () => {
    // FGTS e INSS pesam no 13º e nas férias. Calcular encargo só do salário
    // subestima o custo — e a fatia que some é justamente a do fim do ano.
    const c = custoMensal({ salario: 3000, encargos: LUCRO_REAL })
    const soSobreSalario = 3000 * 0.358
    expect(c.encargos).toBeGreaterThan(soSobreSalario)
    // base = 3000 + 250 + 333,33 = 3583,33 × 35,8%
    expect(c.encargos).toBe(1282.83)
  })

  it('o custo total é o que vai para o DRE', () => {
    const c = custoMensal({ salario: 3000, encargos: LUCRO_REAL })
    expect(c.custoTotal).toBe(4866.16) // 3000 + 250 + 333,33 + 1282,83
    expect(c.fatorSobreSalario).toBe(1.62)
  })

  it('benefícios entram no custo mas NÃO geram provisão nem encargo', () => {
    const semVale = custoMensal({ salario: 3000, encargos: LUCRO_REAL })
    const comVale = custoMensal({ salario: 3000, encargos: LUCRO_REAL, beneficios: 500 })
    expect(comVale.custoTotal).toBe(semVale.custoTotal + 500)
    expect(comVale.provisao13).toBe(semVale.provisao13)
    expect(comVale.encargos).toBe(semVale.encargos)
  })

  it('hora extra habitual ENTRA na base de provisão', () => {
    // Extra habitual compõe a média do 13º e das férias.
    const c = custoMensal({ salario: 3000, extras: 600, encargos: LUCRO_REAL })
    expect(c.provisao13).toBe(300) // (3000 + 600) ÷ 12
  })
})

describe('🔴 o regime muda o custo, e por isso o encargo é PARÂMETRO', () => {
  it('Simples custa bem menos que Lucro Real no mesmo salário', () => {
    const real = custoMensal({ salario: 3000, encargos: LUCRO_REAL })
    const simples = custoMensal({ salario: 3000, encargos: SIMPLES })
    expect(simples.custoTotal).toBeLessThan(real.custoTotal)
    expect(real.fatorSobreSalario).toBe(1.62)
    expect(simples.fatorSobreSalario).toBe(1.29)
  })

  it('🔴 sem encargo configurado, o custo sai subestimado E o módulo AVISA', () => {
    // O regime da Toledo é PEND-002 e não está confirmado. Zero é visível;
    // um "68% de encargos" chutado entraria no DRE com cara de apurado.
    const c = custoMensal({ salario: 3000 })
    expect(c.encargos).toBe(0)
    expect(c.encargosNaoConfigurados).toBe(true)
    expect(c.custoTotal).toBe(3583.33)
  })

  it('encargo configurado desliga o aviso', () => {
    expect(custoMensal({ salario: 3000, encargos: SIMPLES }).encargosNaoConfigurados).toBe(false)
  })

  it('a constante de encargos zerados é mesmo tudo zero', () => {
    expect(ENCARGOS_ZERADOS).toEqual({ inssPatronal: 0, rat: 0, terceiros: 0, fgts: 0 })
  })
})

describe('custo da folha inteira', () => {
  it('soma o time e propaga o aviso de encargo faltando', () => {
    const f = custoDaFolha([{ salario: 3000 }, { salario: 2000 }], LUCRO_REAL)
    expect(f.porPessoa.length).toBe(2)
    expect(f.total).toBe(f.porPessoa[0].custoTotal + f.porPessoa[1].custoTotal)
    expect(f.encargosNaoConfigurados).toBe(false)
  })

  it('🔴 UMA pessoa sem encargo já levanta a bandeira da folha toda', () => {
    const f = custoDaFolha([{ salario: 3000 }, { salario: 2000 }])
    expect(f.encargosNaoConfigurados).toBe(true)
  })

  it('folha vazia soma zero', () => {
    expect(custoDaFolha([], LUCRO_REAL).total).toBe(0)
  })
})

describe('férias — período aquisitivo e concessivo', () => {
  it('11 meses ainda não dão direito', () => {
    const s = situacaoFerias({ inicioAquisitivo: '2026-01-15', hoje: '2026-12-14' })!
    expect(s.mesesTrabalhados).toBe(10)
    expect(s.periodoCompleto).toBe(false)
    expect(s.diasAdquiridos).toBe(0)
  })

  it('12 meses completos dão 30 dias', () => {
    const s = situacaoFerias({ inicioAquisitivo: '2025-01-15', hoje: '2026-01-15' })!
    expect(s.mesesTrabalhados).toBe(12)
    expect(s.periodoCompleto).toBe(true)
    expect(s.diasAdquiridos).toBe(30)
    expect(s.vencidas).toBe(false)
  })

  it('🔴 passou do concessivo: férias VENCIDAS, e isso custa em dobro', () => {
    // Art. 134 + 137: concedidas nos 12 meses seguintes ao aquisitivo; fora
    // disso, pagamento em dobro. É o tipo de prazo que ninguém vê passar.
    const s = situacaoFerias({ inicioAquisitivo: '2024-01-15', hoje: '2026-03-01' })!
    expect(s.periodoCompleto).toBe(true)
    expect(s.vencidas).toBe(true)
    expect(s.diasAteVencer).toBeLessThan(0)
  })

  it('avisa quantos dias faltam para vencer', () => {
    const s = situacaoFerias({ inicioAquisitivo: '2025-01-15', hoje: '2026-11-15' })!
    expect(s.vencidas).toBe(false)
    expect(s.diasAteVencer).toBeGreaterThan(0)
    expect(s.diasAteVencer).toBeLessThan(90)
  })

  it('dois períodos completos acumulam 60 dias', () => {
    const s = situacaoFerias({ inicioAquisitivo: '2024-01-15', hoje: '2026-01-20' })!
    expect(s.diasAdquiridos).toBe(60)
  })

  it('data inválida devolve null, não uma situação inventada', () => {
    expect(situacaoFerias({ inicioAquisitivo: 'ontem', hoje: '2026-01-01' })).toBeNull()
  })
})
