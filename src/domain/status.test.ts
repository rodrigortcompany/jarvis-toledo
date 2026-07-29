import { describe, it, expect } from 'vitest'
import { montarEvento, podeEntrarFilaPCP, podeTransicionarOP } from './status'

// Sem teste até agora — e é o gate que decide o que entra em produção.

describe('podeEntrarFilaPCP — ordem dos gates importa', () => {
  it('passa com receita + PAGO + liberado', () => {
    expect(podeEntrarFilaPCP({ status_pagamento: 'PAGO', receita_existe: true, liberado: true })).toEqual({ ok: true })
  })

  it('SEM RECEITA é bloqueio duro — não dá pra forçar produzir o que não sabe fabricar', () => {
    const r = podeEntrarFilaPCP({ status_pagamento: 'PAGO', receita_existe: false, liberado: true })
    expect(r).toMatchObject({ ok: false, permite_override: false })
  })

  it('receita é checada ANTES do pagamento — o motivo tem que ser o real', () => {
    // pedido sem receita E sem pagar: a pessoa precisa saber que falta cadastro,
    // senão vai atrás de cobrar o cliente pra destravar algo que não é dinheiro
    const r = podeEntrarFilaPCP({ status_pagamento: 'PENDENTE', receita_existe: false })
    expect(r).toMatchObject({ ok: false, permite_override: false })
    expect((r as { motivo: string }).motivo).toMatch(/receita/i)
  })

  it('não pago barra, mas admite override registrado', () => {
    for (const s of ['PENDENTE', 'PARCIAL'] as const) {
      const r = podeEntrarFilaPCP({ status_pagamento: s, receita_existe: true })
      expect(r).toMatchObject({ ok: false, permite_override: true })
      expect((r as { motivo: string }).motivo).toContain(s)
    }
  })

  it('PAGO mas NÃO liberado barra — pagar não basta, alguém confirma', () => {
    const r = podeEntrarFilaPCP({ status_pagamento: 'PAGO', receita_existe: true, liberado: false })
    expect(r).toMatchObject({ ok: false, permite_override: true })
    expect((r as { motivo: string }).motivo).toMatch(/liberação/i)
  })

  it('liberado ausente NÃO checa liberação (compatibilidade com chamador antigo)', () => {
    expect(podeEntrarFilaPCP({ status_pagamento: 'PAGO', receita_existe: true })).toEqual({ ok: true })
  })
})

describe('podeTransicionarOP', () => {
  it('PENDENTE só vai para EM_PRODUCAO', () => {
    expect(podeTransicionarOP('PENDENTE', 'EM_PRODUCAO')).toEqual({ ok: true })
    expect(podeTransicionarOP('PENDENTE', 'FINALIZADO').ok).toBe(false)
  })

  it('EM_PRODUCAO finaliza ou VOLTA pra fila (erro operacional acontece)', () => {
    expect(podeTransicionarOP('EM_PRODUCAO', 'FINALIZADO')).toEqual({ ok: true })
    expect(podeTransicionarOP('EM_PRODUCAO', 'PENDENTE')).toEqual({ ok: true })
  })

  it('FINALIZADO é terminal — não desfinaliza (já baixou estoque)', () => {
    for (const p of ['PENDENTE', 'EM_PRODUCAO', 'FINALIZADO'] as const) {
      expect(podeTransicionarOP('FINALIZADO', p).ok).toBe(false)
    }
  })

  it('nenhuma transição de OP admite override', () => {
    const r = podeTransicionarOP('FINALIZADO', 'PENDENTE')
    expect(r).toMatchObject({ ok: false, permite_override: false })
  })

  it('não permite ficar no mesmo status (clique duplo não vira evento)', () => {
    expect(podeTransicionarOP('PENDENTE', 'PENDENTE').ok).toBe(false)
    expect(podeTransicionarOP('EM_PRODUCAO', 'EM_PRODUCAO').ok).toBe(false)
  })
})

describe('montarEvento', () => {
  it('carimba a hora e preserva o resto', () => {
    const e = montarEvento({ entidade: 'pedido', entidade_id: 'x', de: 'A', para: 'B', usuario_id: 'u', motivo: 'porque sim', override_validacao: true })
    expect(e).toMatchObject({ entidade: 'pedido', de: 'A', para: 'B', usuario_id: 'u', motivo: 'porque sim', override_validacao: true })
    expect(Number.isFinite(Date.parse(e.ts))).toBe(true)
  })
})
