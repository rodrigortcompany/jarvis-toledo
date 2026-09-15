import { describe, it, expect } from 'vitest'
import { rotuloDocumento, numeroComAno, tipoDocumento, palavraDocumento, hrefDocumento, hrefVoltar } from './numeracao'

describe('hrefDocumento — a rota diz o que o documento é', () => {
  it('orçamento abre em /painel/orcamentos', () => {
    // Bug do Rodrigo (04/08/2026): clicar no ORC abria em Pedidos, acendia a aba
    // errada no menu e o "Voltar" caía na lista onde ele nem aparece.
    expect(hrefDocumento({ id: 'abc', numero: 10001, liberado_em: null })).toBe('/painel/orcamentos/abc')
  })

  it('depois de liberado, o MESMO id abre em /painel/pedidos', () => {
    expect(hrefDocumento({ id: 'abc', numero: 10001, liberado_em: '2026-08-04T10:00:00Z' })).toBe('/painel/pedidos/abc')
  })
})

describe('rotuloDocumento — ORC até liberar, PEDIDO depois', () => {
  it('sem liberação é ORC com o ano', () => {
    expect(rotuloDocumento({ numero: 10007, criado_em: '2026-07-23T10:00:00Z', liberado_em: null })).toBe('ORC 10007/26')
  })

  it('liberado vira PEDIDO, com o MESMO número', () => {
    expect(
      rotuloDocumento({ numero: 10007, criado_em: '2026-07-23T10:00:00Z', liberado_em: '2026-07-31T09:00:00Z' }),
    ).toBe('PEDIDO 10007/26')
  })

  it('o ano é o de CRIAÇÃO, não o da liberação', () => {
    // criado em dez/2026, liberado em jan/2027 → continua /2026
    expect(
      rotuloDocumento({ numero: 10500, criado_em: '2026-12-28T10:00:00Z', liberado_em: '2027-01-05T10:00:00Z' }),
    ).toBe('PEDIDO 10500/26')
  })

  it('aceita data em YYYY-MM-DD', () => {
    expect(rotuloDocumento({ numero: 1, criado_em: '2025-03-04' })).toBe('ORC 1/25')
  })

  it('sem número não inventa nada', () => {
    expect(rotuloDocumento({ numero: null })).toBe('—')
    expect(rotuloDocumento({ numero: undefined })).toBe('—')
    expect(rotuloDocumento({ numero: '' })).toBe('—')
  })

  it('sem data de criação não quebra — usa o ano corrente', () => {
    const r = rotuloDocumento({ numero: 99 })
    expect(r).toMatch(/^ORC 99\/\d{2}$/)
  })

  it('data inválida também não quebra', () => {
    expect(rotuloDocumento({ numero: 5, criado_em: 'banana' })).toMatch(/^ORC 5\/\d{2}$/)
  })
})

describe('numeroComAno — sem prefixo, quando o contexto já diz o que é', () => {
  it('devolve só número e ano', () => {
    expect(numeroComAno({ numero: 10007, criado_em: '2026-07-23T10:00:00Z' })).toBe('10007/26')
  })
})

describe('tipoDocumento e palavraDocumento', () => {
  it('liberação é o único sinal', () => {
    expect(tipoDocumento(null)).toBe('ORC')
    expect(tipoDocumento('2026-07-31T09:00:00Z')).toBe('PEDIDO')
  })

  it('palavra por extenso, para frase', () => {
    expect(palavraDocumento(null)).toBe('Orçamento')
    expect(palavraDocumento('2026-07-31T09:00:00Z')).toBe('Pedido')
  })
})

describe('Voltar devolve para onde a pessoa veio', () => {
  // 🔴 Rodrigo (05/08/2026): "quando clico num Lead GANHO no CRM ele abre a
  // tela, e quando clico em VOLTAR deveria voltar de onde VEIO, no caso a tela
  // do CRM. E ele vai para pedidos."
  it('veio do funil, volta pro funil — mesmo sendo pedido', () => {
    expect(hrefVoltar('2026-08-04T10:00:00Z', 'funil')).toBe('/painel/crm')
    expect(hrefVoltar(null, 'funil')).toBe('/painel/crm')
    // Aberto do histórico do cliente, volta para a aba Clientes.
    expect(hrefVoltar('2026-08-04T10:00:00Z', 'clientes')).toBe('/painel/crm/clientes')
  })

  it('sem origem, cai na lista do tipo do documento', () => {
    expect(hrefVoltar('2026-08-04T10:00:00Z')).toBe('/painel/pedidos')
    expect(hrefVoltar(null)).toBe('/painel/orcamentos')
  })

  it('origem desconhecida não vira link quebrado', () => {
    expect(hrefVoltar(null, 'banana')).toBe('/painel/orcamentos')
    expect(hrefVoltar(null, '')).toBe('/painel/orcamentos')
  })

  it('o href do documento carrega a origem', () => {
    expect(hrefDocumento({ id: 'abc', numero: 10001, liberado_em: null }, 'funil')).toBe(
      '/painel/orcamentos/abc?de=funil',
    )
    // Liberado abre direto em /pedidos — sem passar pelo redirect de correção.
    expect(hrefDocumento({ id: 'abc', numero: 10001, liberado_em: '2026-08-04T10:00:00Z' }, 'funil')).toBe(
      '/painel/pedidos/abc?de=funil',
    )
  })

  it('sem origem o href continua limpo, como antes', () => {
    expect(hrefDocumento({ id: 'abc', numero: 1, liberado_em: null })).toBe('/painel/orcamentos/abc')
  })
})
