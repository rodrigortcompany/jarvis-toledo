import { describe, it, expect } from 'vitest'
import {
  CONDICOES_FALLBACK,
  condicoesDoOrcamento,
  diasValidade,
  observacoesDoImpresso,
  observacoesDoOrcamento,
  quantasAlteradas,
} from './condicoes-orcamento'

const PADRAO = { ...CONDICOES_FALLBACK }

describe('condições: padrão da empresa, exceção da venda', () => {
  it('sem override, sai o padrão da casa', () => {
    const c = condicoesDoOrcamento(PADRAO, {})
    expect(c.map((x) => x.rotulo)).toEqual(['Forma de pagamento', 'Prazo de entrega', 'Frete'])
    expect(c.every((x) => !x.alterada)).toBe(true)
  })

  it('a vendedora muda SÓ o frete e as outras seguem o padrão', () => {
    // É o caso comum — e é onde copiar-e-colar as três introduziria erro.
    const c = condicoesDoOrcamento(PADRAO, { orc_frete: 'Frete grátis até Itapira.' })
    expect(c[2]).toEqual({ rotulo: 'Frete', texto: 'Frete grátis até Itapira.', alterada: true })
    expect(c[0].alterada).toBe(false)
    expect(c[1].alterada).toBe(false)
  })

  it('espaço em branco NÃO apaga a condição da empresa', () => {
    // Senão um Enter sem querer no campo tiraria a garantia do papel.
    const c = condicoesDoOrcamento(PADRAO, { orc_prazo_entrega: '   ' })
    expect(c[1].texto).toBe(PADRAO.prazo_entrega)
    expect(c[1].alterada).toBe(false)
  })

  it('condição sem texto some do papel', () => {
    const c = condicoesDoOrcamento({ ...PADRAO, frete: '' }, {})
    expect(c).toHaveLength(2)
    expect(c.map((x) => x.rotulo)).not.toContain('Frete')
  })

  it('conta quantas fugiram do padrão — a tela precisa avisar', () => {
    expect(quantasAlteradas(PADRAO, {})).toBe(0)
    expect(quantasAlteradas(PADRAO, { orc_frete: 'x', orc_prazo_entrega: 'y' })).toBe(2)
  })
})

describe('observações ACRESCENTAM, não substituem', () => {
  it('a obs da venda não apaga condição nenhuma', () => {
    const venda = { orc_obs: 'Entrega no galpão dos fundos.' }
    expect(condicoesDoOrcamento(PADRAO, venda)).toHaveLength(3)
    expect(observacoesDoOrcamento(PADRAO, venda)).toEqual(['Entrega no galpão dos fundos.'])
  })

  it('a obs específica vem DEPOIS da padrão — é o que o cliente procura', () => {
    const obs = observacoesDoOrcamento({ ...PADRAO, observacao_padrao: 'Medidas conferidas na obra.' }, { orc_obs: 'Cliente retira dia 12.' })
    expect(obs).toEqual(['Medidas conferidas na obra.', 'Cliente retira dia 12.'])
  })

  it('sem observação nenhuma, nada aparece', () => {
    expect(observacoesDoOrcamento(PADRAO, {})).toEqual([])
    expect(observacoesDoOrcamento(PADRAO, { orc_obs: '  ' })).toEqual([])
  })
})

describe('validade', () => {
  it('usa o que está cadastrado', () => {
    expect(diasValidade({ ...PADRAO, dias_validade: 30 })).toBe(30)
  })

  it('valor impossível cai no padrão de 15 em vez de virar data maluca', () => {
    for (const v of [0, -5, 999, Number.NaN]) {
      expect(diasValidade({ ...PADRAO, dias_validade: v as number })).toBe(15)
    }
  })
})

describe('🔴 observacoesDoImpresso — o que sai no orçamento (Rodrigo, 15/09/2026)', () => {
  const padrao = { forma_pagamento: 'x', prazo_entrega: 'y', frete: 'z', dias_validade: 15, observacao_padrao: 'Preços válidos para pagamento conforme condições.' }
  it('padrão, a do negócio e a do pedido — nessa ordem, só as preenchidas', () => {
    expect(observacoesDoImpresso(padrao, { orc_obs: 'Entrega pela manhã.' } as never, 'Cliente retira as calhas.')).toEqual([
      'Preços válidos para pagamento conforme condições.',
      'Entrega pela manhã.',
      'Cliente retira as calhas.',
    ])
  })
  it('observação do pedido vazia ou só espaço não vira linha em branco', () => {
    expect(observacoesDoImpresso({ ...padrao, observacao_padrao: null }, { orc_obs: null } as never, '   ')).toEqual([])
  })
  it('texto igual no negócio e no pedido sai uma vez só', () => {
    expect(observacoesDoImpresso({ ...padrao, observacao_padrao: null }, { orc_obs: 'Entrega pela manhã.' } as never, ' Entrega pela manhã. ')).toEqual([
      'Entrega pela manhã.',
    ])
  })
})
