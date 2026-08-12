import { describe, it, expect } from 'vitest'
import { podeConfirmarRetirada, situacaoRetirada, rotuloRetirada, type StatusRetirada } from '@/domain/retirada'

describe('a fila de quem busca na fábrica', () => {
  /**
   * Regra do Rodrigo (12/08/2026): "deixa em Romaneio (Cliente Retira) e uma
   * confirmação se retirou ou não".
   *
   * O pedido de retirada NÃO entra na régua do caminhão
   * (MONTANDO → CARREGANDO → EM_ROTA → ENTREGUE) — ele não sai de carro. Mas
   * também não pode sumir: até 12/08 ele ficava sem desfecho nenhum, e a
   * fábrica não tinha como dizer que o cliente veio buscar.
   */
  it('pedido pronto e não confirmado está AGUARDANDO', () => {
    expect(situacaoRetirada({ retirado_em: null, retirada_status: null })).toBe('AGUARDANDO')
  })

  it('confirmado vira RETIRADO', () => {
    expect(situacaoRetirada({ retirado_em: '2026-08-12T10:00:00Z', retirada_status: 'RETIRADO' })).toBe('RETIRADO')
  })

  /**
   * ⚠️ NÃO RETIROU É DESFECHO, não erro. O cliente que não apareceu precisa
   * aparecer em algum lugar — some da fila do dia mas continua pendente, senão
   * ninguém liga para ele.
   */
  it('não retirou fica registrado, e continua pendente', () => {
    const s = situacaoRetirada({ retirado_em: null, retirada_status: 'NAO_RETIRADO' })
    expect(s).toBe('NAO_RETIRADO')
  })

  /**
   * ⚠️ `retirada_status` sem data é dado meio gravado — trata como aguardando
   * em vez de dizer que saiu. Errar para "ainda está aqui" é recuperável;
   * errar para "o cliente levou" faz a fábrica procurar mercadoria que não saiu.
   */
  it('marcado como retirado SEM data não conta como saído', () => {
    expect(situacaoRetirada({ retirado_em: null, retirada_status: 'RETIRADO' })).toBe('AGUARDANDO')
  })
})

describe('quem pode confirmar, e quando', () => {
  it('logística e PCP confirmam', () => {
    expect(podeConfirmarRetirada({ papel: 'logistica' }, 'AGUARDANDO').ok).toBe(true)
    expect(podeConfirmarRetirada({ papel: 'pcp' }, 'AGUARDANDO').ok).toBe(true)
  })

  it('admin sempre pode', () => {
    expect(podeConfirmarRetirada({ papel: 'admin' }, 'AGUARDANDO').ok).toBe(true)
  })

  /** Quem não toca na expedição não dá baixa de mercadoria que saiu. */
  it('vendedora não confirma retirada', () => {
    const r = podeConfirmarRetirada({ papel: 'vendedor' }, 'AGUARDANDO')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.motivo).toContain('permissão')
  })

  /**
   * ⚠️ CONFIRMAR DUAS VEZES não é engano inofensivo: a segunda reescreveria a
   * data e a pessoa da primeira, apagando quem realmente entregou.
   */
  it('não confirma o que já foi retirado', () => {
    const r = podeConfirmarRetirada({ papel: 'logistica' }, 'RETIRADO')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.motivo).toContain('já')
  })

  /** Quem não veio buscar ontem pode vir hoje — esse volta para a fila. */
  it('quem não retirou pode retirar depois', () => {
    expect(podeConfirmarRetirada({ papel: 'logistica' }, 'NAO_RETIRADO').ok).toBe(true)
  })
})

describe('rótulos da fila', () => {
  it('cada estado tem nome que a expedição entende', () => {
    const estados: StatusRetirada[] = ['AGUARDANDO', 'RETIRADO', 'NAO_RETIRADO']
    for (const e of estados) {
      expect(rotuloRetirada(e).length).toBeGreaterThan(0)
    }
    expect(rotuloRetirada('AGUARDANDO').toLowerCase()).toContain('aguardando')
  })
})
