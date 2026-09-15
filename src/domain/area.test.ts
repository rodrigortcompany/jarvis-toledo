import { describe, it, expect } from 'vitest'
import {
  areaItem,
  areaMedida,
  comprimentoEfetivoM,
  comprimentoTotal,
  fmtComprimento,
  motivoDoComprimento,
  round2,
  totalTelhas,
  validarComprimento,
} from './area'

// Este módulo não tinha teste NENHUM — e é a base de tudo que vira dinheiro e
// material: metro linear (venda), área (produção/consumo/peso) e o arredondamento
// que todo o resto usa. Foi aqui que já saiu orçamento subfaturado uma vez.

describe('round2 — meio centavo sempre pra cima, em qualquer magnitude', () => {
  it('sobe o meio centavo independente do tamanho do número', () => {
    // 8,165 descia pra 8,16 com o EPSILON relativo: o erro dependia da magnitude.
    expect(round2(1.005)).toBe(1.01)
    expect(round2(2.675)).toBe(2.68)
    expect(round2(8.165)).toBe(8.17)
    expect(round2(1234.565)).toBe(1234.57)
    expect(round2(99999.005)).toBe(99999.01)
  })

  it('não sobe o que está abaixo do meio centavo', () => {
    expect(round2(1.0049999)).toBe(1)
    expect(round2(2.674)).toBe(2.67)
    expect(round2(0.004)).toBe(0)
  })

  it('trata negativo afastando do zero (Math.round sozinho puxa pro +∞)', () => {
    expect(round2(-1.005)).toBe(-1.01)
    expect(round2(-8.165)).toBe(-8.17)
    expect(round2(-2.674)).toBe(-2.67)
  })

  it('valor inválido vira 0 em vez de NaN contaminando a conta', () => {
    expect(round2(NaN)).toBe(0)
    expect(round2(Infinity)).toBe(0)
  })

  it('é idempotente — arredondar duas vezes não muda', () => {
    for (const v of [1.005, 8.165, 33.333, 0.015, 1234.565]) {
      expect(round2(round2(v))).toBe(round2(v))
    }
  })
})

describe('comprimentoTotal — a unidade de VENDA', () => {
  it('soma quantidade × comprimento, sem largura nenhuma', () => {
    // O caso que o Rodrigo conferiu na mão e pegou o erro:
    // "somei 12x 3,23 deu 38.76 + 2,44 + 9 = 50,20"
    expect(comprimentoTotal([
      { quantidade: 12, comprimento_m: 3.23 },
      { quantidade: 1, comprimento_m: 2.44 },
      { quantidade: 1, comprimento_m: 9 },
    ])).toBe(50.2)

    // E a soma com 2 peças de 2,44 fecha em 52,64 — confere na mão também.
    expect(comprimentoTotal([
      { quantidade: 12, comprimento_m: 3.23 },
      { quantidade: 2, comprimento_m: 2.44 },
      { quantidade: 1, comprimento_m: 9 },
    ])).toBe(52.64)
  })

  it('não acumula erro somando muitas medidas', () => {
    expect(comprimentoTotal(Array.from({ length: 300 }, () => ({ quantidade: 1, comprimento_m: 0.1 })))).toBe(30)
    expect(comprimentoTotal(Array.from({ length: 100 }, () => ({ quantidade: 3, comprimento_m: 1.11 })))).toBe(333)
  })

  it('ignora medida inválida em vez de devolver NaN', () => {
    expect(comprimentoTotal([
      { quantidade: 10, comprimento_m: 2 },
      { quantidade: 0, comprimento_m: 5 },
      { quantidade: -3, comprimento_m: 5 },
      { quantidade: 2, comprimento_m: Number.NaN },
    ])).toBe(20)
  })

  it('lista vazia é 0, não NaN', () => {
    expect(comprimentoTotal([])).toBe(0)
  })
})

describe('areaItem — a unidade de PRODUÇÃO', () => {
  it('golden test do plano: 6 × 4,85 com largura 1,00 = 29,10 m²', () => {
    expect(areaItem([{ quantidade: 6, comprimento_m: 4.85 }], 1)).toBe(29.1)
  })

  it('soma cru e arredonda UMA vez (não multiplica o erro por medida)', () => {
    // 10 medidas de 1,005 m²: somando arredondado dava 10,10; o certo é 10,05.
    const dez = Array.from({ length: 10 }, () => ({ quantidade: 1, comprimento_m: 1.005 }))
    expect(areaItem(dez, 1)).toBe(10.05)
  })

  it('largura especial (cm) vence a largura útil do produto', () => {
    expect(areaMedida({ quantidade: 2, comprimento_m: 3, largura_especial_cm: 50 }, 1)).toBe(3)
    expect(areaItem([{ quantidade: 2, comprimento_m: 3, largura_especial_cm: 50 }], 1)).toBe(3)
  })

  it('largura útil menor reduz a área proporcionalmente', () => {
    expect(areaItem([{ quantidade: 10, comprimento_m: 5 }], 0.98)).toBe(49)
  })

  it('metro linear NÃO muda com a largura, área MUDA — a distinção que já custou caro', () => {
    const medidas = [{ quantidade: 10, comprimento_m: 3 }]
    expect(comprimentoTotal(medidas)).toBe(30)
    expect(areaItem(medidas, 1)).toBe(30)
    expect(areaItem(medidas, 0.98)).toBe(29.4)
    expect(comprimentoTotal(medidas)).toBe(30) // segue 30 — largura não entra
  })
})

describe('totalTelhas', () => {
  it('soma as peças', () => {
    expect(totalTelhas([{ quantidade: 12, comprimento_m: 3 }, { quantidade: 2, comprimento_m: 2 }])).toBe(14)
  })
  it('vazio é 0', () => {
    expect(totalTelhas([])).toBe(0)
  })
})

describe('validarComprimento', () => {
  // 🔴 O TETO DA CASA É 10 m (Rodrigo, 19/08/2026). Estes testes mudaram junto:
  // antes o cadastro do produto mandava sozinho e 12 m passava. Não passa mais.

  it('passa dentro de todos os limites', () => {
    expect(validarComprimento(8, { comprimento_max_produto_m: 12, maior_carroceria_ativa_m: 9 })).toEqual({ ok: true })
  })

  it('🔴 barra acima de 10 m mesmo com o cadastro do produto autorizando 12', () => {
    // Os produtos ativos trazem 12 m no cadastro. O teto não pergunta.
    expect(validarComprimento(11, { comprimento_max_produto_m: 12 })).toEqual({
      ok: false, motivo: 'EXCEDE_MAXIMO', limite_m: 10,
    })
    expect(validarComprimento(5000, { comprimento_max_produto_m: 12 })).toMatchObject({ motivo: 'EXCEDE_MAXIMO' })
  })

  it('exatamente 10 passa — o teto é máximo, não exclusivo', () => {
    expect(validarComprimento(10, { comprimento_max_produto_m: 12 })).toEqual({ ok: true })
    expect(validarComprimento(10.01, { comprimento_max_produto_m: 12 })).toMatchObject({ motivo: 'EXCEDE_MAXIMO' })
  })

  it('barra acima do limite do PRODUTO quando ele é MAIS APERTADO que o teto', () => {
    // Termoforro vai a 8 m no cadastro; os 8 continuam valendo.
    expect(validarComprimento(9, { comprimento_max_produto_m: 8 })).toEqual({
      ok: false, motivo: 'EXCEDE_PRODUTO', limite_m: 8,
    })
  })

  it('barra o que não cabe na maior carroceria ATIVA', () => {
    expect(validarComprimento(10, { comprimento_max_produto_m: 12, maior_carroceria_ativa_m: 9 })).toEqual({
      ok: false, motivo: 'EXCEDE_FROTA', limite_m: 9,
    })
  })

  it('a ordem dos motivos é a ordem de quem manda: teto → produto → frota', () => {
    expect(validarComprimento(15, { comprimento_max_produto_m: 8, maior_carroceria_ativa_m: 6 })).toMatchObject({
      motivo: 'EXCEDE_MAXIMO',
    })
    expect(validarComprimento(9, { comprimento_max_produto_m: 8, maior_carroceria_ativa_m: 6 })).toMatchObject({
      motivo: 'EXCEDE_PRODUTO',
    })
    expect(validarComprimento(7, { comprimento_max_produto_m: 8, maior_carroceria_ativa_m: 6 })).toMatchObject({
      motivo: 'EXCEDE_FROTA',
    })
  })

  it('sem limite de produto, o teto da casa vale sozinho', () => {
    // É o caso do ITEM LIVRE do orçamento, que não vem do catálogo — e era
    // justamente por onde os 5000 m entraram.
    expect(validarComprimento(9.5)).toEqual({ ok: true })
    expect(validarComprimento(12)).toEqual({ ok: false, motivo: 'EXCEDE_MAXIMO', limite_m: 10 })
  })

  it('cada motivo tem a sua frase, e ela diz o número', () => {
    expect(motivoDoComprimento({ ok: false, motivo: 'EXCEDE_MAXIMO', limite_m: 10 })).toContain('10.000 mm')
    expect(motivoDoComprimento({ ok: false, motivo: 'EXCEDE_PRODUTO', limite_m: 8 })).toContain('8.000 mm')
    expect(motivoDoComprimento({ ok: false, motivo: 'EXCEDE_FROTA', limite_m: 9 })).toContain('9.000 mm')
  })
})

describe('fmtComprimento — o "5,40" que a produção precisa ver', () => {
  it('sempre 2 casas com vírgula', () => {
    expect(fmtComprimento(5.4)).toBe('5,40')
    expect(fmtComprimento(3)).toBe('3,00')
    expect(fmtComprimento(2.234)).toBe('2,23')
  })
  it('vazio quando não há número', () => {
    expect(fmtComprimento(null)).toBe('')
    expect(fmtComprimento(undefined)).toBe('')
    expect(fmtComprimento(Number.NaN)).toBe('')
  })
})

describe('pingadeira soma ao metro cobrado (Rodrigo, 31/07)', () => {
  it('5 m de telha + 3 cm de pingadeira = 5,03 m lineares — o exemplo do Rodrigo', () => {
    const m = { quantidade: 1, comprimento_m: 5, pingadeira: true, pingadeira_tamanho_cm: 3 }
    expect(comprimentoEfetivoM(m)).toBe(5.03)
    expect(comprimentoTotal([m])).toBe(5.03)
  })

  it('multiplica pela quantidade: 10 telhas de 5,00 + 3 cm = 50,30 m', () => {
    expect(comprimentoTotal([{ quantidade: 10, comprimento_m: 5, pingadeira: true, pingadeira_tamanho_cm: 3 }])).toBe(50.3)
  })

  it('SEM pingadeira não muda nada', () => {
    expect(comprimentoTotal([{ quantidade: 10, comprimento_m: 5, pingadeira: false, pingadeira_tamanho_cm: 3 }])).toBe(50)
    expect(comprimentoTotal([{ quantidade: 10, comprimento_m: 5 }])).toBe(50)
  })

  it('pingadeira marcada SEM tamanho não vira centímetro chutado', () => {
    expect(comprimentoEfetivoM({ quantidade: 1, comprimento_m: 5, pingadeira: true, pingadeira_tamanho_cm: null })).toBe(5)
    expect(comprimentoEfetivoM({ quantidade: 1, comprimento_m: 5, pingadeira: true })).toBe(5)
  })

  it('a ÁREA (material) também conta a chapa a mais', () => {
    // 1 telha de 5,00 + 3 cm, largura 1,00 → 5,03 m²
    expect(areaItem([{ quantidade: 1, comprimento_m: 5, pingadeira: true, pingadeira_tamanho_cm: 3 }], 1)).toBe(5.03)
  })

  it('o comprimento DIGITADO não muda — é o que a fábrica corta', () => {
    const m = { quantidade: 1, comprimento_m: 5, pingadeira: true, pingadeira_tamanho_cm: 3 }
    expect(m.comprimento_m).toBe(5)
  })
})
