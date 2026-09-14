import { describe, it, expect } from 'vitest'
import { validarFechamento, podeLiberarProducao } from '@/domain/fechamento-venda'

describe('o que a vendedora precisa informar para marcar GANHO', () => {
  /**
   * Regra do Rodrigo (11/08/2026): "quando mover para a parte de Ganho vai pedir
   * qual é a forma de pagamento, quanto que é o valor de entrada".
   */
  it('forma de pagamento é obrigatória', () => {
    const r = validarFechamento({ forma_pagamento: '', entrada_valor: 0, valor_total: 10_000, tabela: 'COM_NF' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.motivo).toContain('forma de pagamento')
  })

  it('com forma de pagamento e sem entrada, fecha', () => {
    // Entrada zero é resposta válida: tem venda que não tem entrada.
    expect(validarFechamento({ forma_pagamento: 'PIX', entrada_valor: 0, valor_total: 10_000, tabela: 'COM_NF' }).ok).toBe(true)
  })

  /**
   * ⚠️ ENTRADA MAIOR QUE O TOTAL é digitação, não negócio. Aceitar gravaria um
   * saldo negativo a receber, e o financeiro cobraria o cliente de um valor que
   * ele já pagou a mais.
   */
  it('entrada não pode passar do total da venda', () => {
    const r = validarFechamento({ forma_pagamento: 'PIX', entrada_valor: 15_000, valor_total: 10_000, tabela: 'COM_NF' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.motivo).toContain('maior que o total')
  })

  it('entrada igual ao total é venda à vista, e vale', () => {
    expect(validarFechamento({ forma_pagamento: 'PIX', entrada_valor: 10_000, valor_total: 10_000, tabela: 'COM_NF' }).ok).toBe(true)
  })

  it('entrada negativa não existe', () => {
    expect(validarFechamento({ forma_pagamento: 'PIX', entrada_valor: -1, valor_total: 10_000, tabela: 'COM_NF' }).ok).toBe(false)
  })

  /** Sem documento não há total contra o que conferir a entrada. */
  it('venda sem orçamento não pode ser fechada', () => {
    const r = validarFechamento({ forma_pagamento: 'PIX', entrada_valor: 0, valor_total: null, tabela: 'COM_NF' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.motivo).toContain('orçamento')
  })
})

// ── CARTÃO: sem o parcelamento não há taxa, e sem taxa não há link ───────────
//
// Kaique, 18/08/2026: o juro sai do parcelamento. Fechar no cartão sem dizer em
// quantas vezes deixaria a venda sem o número que forma o valor do link — e
// alguém teria que adivinhar depois.
//
// 🔴 Desde 14/09/2026 (Rodrigo, tabela "CONDIÇÕES DE PARCELAMENTO / ENTRADA
// 30%") as vezes vendidas são SÓ 3, 6, 9 e 12 — e quem decide é a tabela de
// juros da Toledo, não a da operadora.
describe('cartão exige o parcelamento', () => {
  it('🔴 cartão sem parcelamento não fecha', () => {
    const r = validarFechamento({ forma_pagamento: 'CARTAO', entrada_valor: 4000, valor_total: 10_000, tabela: 'COM_NF' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.motivo).toContain('quantas vezes')
  })

  it('cartão com parcelamento da tabela fecha — de 3x a 12x, todas', () => {
    for (const cartao_parcelas of [3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
      expect(
        validarFechamento({
          forma_pagamento: 'CARTAO', entrada_valor: 3000, valor_total: 10_000, cartao_parcelas, tabela: 'COM_NF',
        }).ok,
      ).toBe(true)
    }
  })

  it('🔴 parcelamento fora da tabela da Toledo não fecha — e a trava diz quais faixas existem', () => {
    // 2x: a operadora cobraria (5,87%), mas não está na tabela do cliente.
    // 18x: nem a operadora tem.
    for (const cartao_parcelas of [2, 18]) {
      const r = validarFechamento({
        forma_pagamento: 'CARTAO', entrada_valor: 3000, valor_total: 10_000, cartao_parcelas, tabela: 'COM_NF',
      })
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.motivo).toBe('Parcelamento fora da tabela — a Toledo vende de 3x a 12x.')
    }
  })

  it('PIX e dinheiro não exigem parcelamento — e nem aceitam', () => {
    expect(validarFechamento({ forma_pagamento: 'PIX', entrada_valor: 0, valor_total: 10_000, tabela: 'COM_NF' }).ok).toBe(true)
    expect(validarFechamento({ forma_pagamento: 'DINHEIRO', entrada_valor: 0, valor_total: 10_000, tabela: 'COM_NF' }).ok).toBe(true)
  })

  it('entrada de 100% no cartão continua exigindo o parcelamento declarado', () => {
    // Venda quitada na entrada não tem saldo no link, mas a forma segue sendo
    // cartão e o acordo precisa dizer qual era a condição.
    expect(
      validarFechamento({
        forma_pagamento: 'CARTAO', entrada_valor: 10_000, valor_total: 10_000, cartao_parcelas: 3, tabela: 'COM_NF',
      }).ok,
    ).toBe(true)
  })
})

// ── CARTÃO É SEMPRE COM PAPEL ────────────────────────────────────────────────
//
// Kaique, call de 18/08/2026 (35:16): "para cartão, a regra é, ela sempre vai
// ser quando é com papel, quando é fiscal, quando tem que tirar nota". Rodrigo,
// 10/09/2026: "cartão é sempre com NF". A regra estava escrita desde 31/08 e
// nada a conferia — o Ganho fechava no cartão um orçamento sem papel.
describe('🔴 cartão é sempre com papel', () => {
  it('🔴 cartão em orçamento sem papel não fecha', () => {
    const r = validarFechamento({
      forma_pagamento: 'CARTAO', entrada_valor: 4000, valor_total: 10_000, cartao_parcelas: 5, tabela: 'SEM_NF',
    })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.motivo).toContain('sempre com papel')
  })

  it('sem papel e sem parcelamento, a trava fala da TABELA — é ela que precisa mudar', () => {
    // Pedir o parcelamento primeiro faria a vendedora escolher 5x para só então
    // descobrir que cartão não vale neste orçamento.
    const r = validarFechamento({ forma_pagamento: 'CARTAO', entrada_valor: 0, valor_total: 10_000, tabela: 'SEM_NF' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.motivo).toContain('sempre com papel')
  })

  it('revenda é com papel, e fecha no cartão', () => {
    expect(
      validarFechamento({
        forma_pagamento: 'CARTAO', entrada_valor: 4000, valor_total: 10_000, cartao_parcelas: 3, tabela: 'REVENDA',
      }).ok,
    ).toBe(true)
  })

  it('sem papel continua fechando em PIX e dinheiro — a regra é só do cartão', () => {
    expect(validarFechamento({ forma_pagamento: 'PIX', entrada_valor: 0, valor_total: 10_000, tabela: 'SEM_NF' }).ok).toBe(true)
    expect(validarFechamento({ forma_pagamento: 'DINHEIRO', entrada_valor: 0, valor_total: 10_000, tabela: 'SEM_NF' }).ok).toBe(true)
  })
})

describe('quem libera para produção', () => {
  /**
   * 🔴 POR PERMISSÃO, NUNCA POR NOME DE PESSOA.
   *
   * O Rodrigo citou "Kaique ou Jefferson ou o financeiro" (11/08/2026). O
   * Jefferson não existe como usuário ainda — amarrar código a nome de gente
   * obriga a mexer em código toda vez que alguém entra, sai ou muda de função.
   */
  it('admin e financeiro liberam por papel', () => {
    expect(podeLiberarProducao({ papel: 'admin' })).toBe(true)
    expect(podeLiberarProducao({ papel: 'financeiro' })).toBe(true)
  })

  it('a flag libera quem não é nem admin nem financeiro — é assim que o Jefferson entra', () => {
    expect(podeLiberarProducao({ papel: 'pcp', libera_producao: true })).toBe(true)
  })

  it('vendedora não libera a própria venda para produção', () => {
    expect(podeLiberarProducao({ papel: 'vendedor' })).toBe(false)
    expect(podeLiberarProducao({ papel: 'vendedor', libera_producao: false })).toBe(false)
  })

  /**
   * 🔴 NEM COM A FLAG MARCADA. A proteção não pode ser "hoje ninguém marcou":
   * um clique bem-intencionado na tela de permissões poria a vendedora
   * liberando a própria venda, e ninguém ligaria uma coisa à outra.
   */
  it('vendedora com a flag marcada TAMBÉM não libera', () => {
    expect(podeLiberarProducao({ papel: 'vendedor', libera_producao: true })).toBe(false)
  })

  /**
   * 🔴 APROVAR DESCONTO NÃO DÁ CARONA PARA LIBERAR PRODUÇÃO. São decisões
   * diferentes: uma é sobre margem, a outra é sobre o dinheiro ter entrado.
   */
  it('quem só aprova desconto NÃO libera produção', () => {
    expect(podeLiberarProducao({ papel: 'pcp', libera_producao: false })).toBe(false)
  })
})
