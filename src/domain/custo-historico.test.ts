import { describe, it, expect } from 'vitest'
import { custoDoRelatorio } from './custo-historico'

describe('qual custo vale num relatório', () => {
  it('🔴 o custo CONGELADO na venda manda, mesmo com o cadastro mudado', () => {
    // Kaique, 18/08: "se alterar, o sistema tem que manter o que foi para trás
    // daquela data. Senão distorce todo o período."
    expect(custoDoRelatorio({ congelado: 52.57, deHoje: 61.03 })).toEqual({
      valor: 52.57,
      origem: 'CONGELADO',
      confiavel: true,
    })
  })

  it('sem custo congelado, usa o de hoje mas MARCA que é estimativa', () => {
    // Venda anterior à migration. O número aparece, mas o relatório tem que
    // poder dizer "esta linha é estimada" — senão o total mistura fato e chute.
    expect(custoDoRelatorio({ congelado: null, deHoje: 61.03 })).toEqual({
      valor: 61.03,
      origem: 'CADASTRO_HOJE',
      confiavel: false,
    })
  })

  it('🔴 sem nenhum dos dois devolve INDISPONIVEL, não zero', () => {
    // Zero é um número: entra na soma e vira margem de 100%. Ausência tem que
    // ser ausência.
    expect(custoDoRelatorio({ congelado: null, deHoje: null })).toEqual({
      valor: null,
      origem: 'INDISPONIVEL',
      confiavel: false,
    })
  })

  it('custo congelado ZERO é um valor legítimo, não ausência', () => {
    // Item de brinde, amostra. Zero congelado é decisão; null é falta de dado.
    expect(custoDoRelatorio({ congelado: 0, deHoje: 61.03 })).toEqual({
      valor: 0,
      origem: 'CONGELADO',
      confiavel: true,
    })
  })

  it('aceita o numeric do Postgres, que chega como string', () => {
    // ⚠️ Objeto INTEIRO, não só o valor: a string é como o custo chega do banco
    // em produção, e é justamente esse caminho que precisa provar que continua
    // classificado como CONGELADO/confiável.
    expect(custoDoRelatorio({ congelado: '52.57', deHoje: null })).toEqual({
      valor: 52.57,
      origem: 'CONGELADO',
      confiavel: true,
    })
  })

  it('string que não é número vira INDISPONIVEL, não NaN', () => {
    expect(custoDoRelatorio({ congelado: 'abc', deHoje: null })).toEqual({
      valor: null,
      origem: 'INDISPONIVEL',
      confiavel: false,
    })
  })
})
