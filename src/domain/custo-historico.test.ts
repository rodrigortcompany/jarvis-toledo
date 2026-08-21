import { describe, it, expect } from 'vitest'
import { custoDoRelatorio, compararComOVendido } from './custo-historico'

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

  it('🔴 string só de espaços vira INDISPONIVEL, não custo zero — `Number("   ")` é 0', () => {
    // O guard testava `v === ''`, e `Number('   ')` dá 0 (finito) em vez de NaN.
    // Um campo em branco entraria na soma do DRE como custo zero e viraria
    // margem de 100%, contradizendo a regra logo acima: ausência é ausência.
    expect(custoDoRelatorio({ congelado: '   ', deHoje: null })).toEqual({
      valor: null,
      origem: 'INDISPONIVEL',
      confiavel: false,
    })
  })
})

describe('conferência: o vendido e a régua de hoje são coisas diferentes', () => {
  it('🔴 quando divergem, a tela precisa dos DOIS números', () => {
    // A margem mudou de 89% para 50% em 18/08. Um pedido de antes foi vendido a
    // 105,20; pela régua de hoje daria 83,41. Mostrar só o segundo faz o
    // conferente achar que o sistema errou.
    const r = compararComOVendido({ vendido: 105.2, peloCadastroDeHoje: 83.41 })
    expect(r.divergem).toBe(true)
    expect(r.vendido).toBe(105.2)
    expect(r.hoje).toBe(83.41)
  })

  it('quando batem, não há o que avisar', () => {
    expect(compararComOVendido({ vendido: 83.41, peloCadastroDeHoje: 83.41 }).divergem).toBe(false)
  })

  it('um centavo de arredondamento não conta como divergência', () => {
    expect(compararComOVendido({ vendido: 83.41, peloCadastroDeHoje: 83.42 }).divergem).toBe(false)
  })

  it('sem preço vendido gravado, não inventa comparação', () => {
    expect(compararComOVendido({ vendido: null, peloCadastroDeHoje: 83.41 }).divergem).toBe(false)
  })
})
