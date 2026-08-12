import { describe, it, expect } from 'vitest'
import { validarFechamento, podeLiberarProducao } from '@/domain/fechamento-venda'

describe('o que a vendedora precisa informar para marcar GANHO', () => {
  /**
   * Regra do Rodrigo (11/08/2026): "quando mover para a parte de Ganho vai pedir
   * qual é a forma de pagamento, quanto que é o valor de entrada".
   */
  it('forma de pagamento é obrigatória', () => {
    const r = validarFechamento({ forma_pagamento: '', entrada_valor: 0, valor_total: 10_000 })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.motivo).toContain('forma de pagamento')
  })

  it('com forma de pagamento e sem entrada, fecha', () => {
    // Entrada zero é resposta válida: tem venda que não tem entrada.
    expect(validarFechamento({ forma_pagamento: 'PIX', entrada_valor: 0, valor_total: 10_000 }).ok).toBe(true)
  })

  /**
   * ⚠️ ENTRADA MAIOR QUE O TOTAL é digitação, não negócio. Aceitar gravaria um
   * saldo negativo a receber, e o financeiro cobraria o cliente de um valor que
   * ele já pagou a mais.
   */
  it('entrada não pode passar do total da venda', () => {
    const r = validarFechamento({ forma_pagamento: 'PIX', entrada_valor: 15_000, valor_total: 10_000 })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.motivo).toContain('maior que o total')
  })

  it('entrada igual ao total é venda à vista, e vale', () => {
    expect(validarFechamento({ forma_pagamento: 'PIX', entrada_valor: 10_000, valor_total: 10_000 }).ok).toBe(true)
  })

  it('entrada negativa não existe', () => {
    expect(validarFechamento({ forma_pagamento: 'PIX', entrada_valor: -1, valor_total: 10_000 }).ok).toBe(false)
  })

  /** Sem documento não há total contra o que conferir a entrada. */
  it('venda sem orçamento não pode ser fechada', () => {
    const r = validarFechamento({ forma_pagamento: 'PIX', entrada_valor: 0, valor_total: null })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.motivo).toContain('orçamento')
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
