import { describe, it, expect } from 'vitest'
import {
  renderTemplate,
  validarTemplate,
  normalizarNumeroEnvio,
  eventoValido,
  eventoInfo,
  EVENTOS,
  VARIAVEIS,
  CHAVES_CONHECIDAS,
} from './notificacao'

describe('renderTemplate', () => {
  const dados = { cliente: 'João', pedido: '10023', previsao_entrega: '25/07/2026' }
  it('substitui variáveis conhecidas', () => {
    expect(renderTemplate('Olá {cliente}, pedido {pedido}!', dados)).toBe('Olá João, pedido 10023!')
  })
  it('substitui a mesma variável várias vezes', () => {
    expect(renderTemplate('{cliente} {cliente}', dados)).toBe('João João')
  })
  it('chave presente mas vazia vira string vazia', () => {
    expect(renderTemplate('Prev: {previsao}.', { previsao: '' })).toBe('Prev: .')
  })
  it('chave desconhecida fica literal (pra o admin perceber)', () => {
    expect(renderTemplate('Oi {xpto}', dados)).toBe('Oi {xpto}')
  })
})

describe('validarTemplate', () => {
  it('exige corpo', () => {
    expect(validarTemplate('   ')).toMatch(/mensagem/i)
    expect(validarTemplate('ok')).toBeNull()
  })
})

describe('normalizarNumeroEnvio', () => {
  it('garante DDI 55 e só dígitos', () => {
    expect(normalizarNumeroEnvio('(19) 99909-0592')).toBe('5519999090592')
    expect(normalizarNumeroEnvio('5519999090592')).toBe('5519999090592')
  })
  it('rejeita número curto', () => {
    expect(normalizarNumeroEnvio('123')).toBeNull()
    expect(normalizarNumeroEnvio(null)).toBeNull()
  })
})

describe('catálogo de eventos', () => {
  it('PRODUCAO é ATIVO; POS_ENTREGA_D7 tem offset 7', () => {
    expect(eventoValido('PRODUCAO')).toBe(true)
    expect(eventoInfo('PRODUCAO')?.fase).toBe('ATIVO')
    expect(eventoInfo('POS_ENTREGA_D7')?.offsetDias).toBe(7)
    expect(eventoValido('NAO_EXISTE')).toBe(false)
  })
})

// ─── VENDA CONFIRMADA + LINK DE CONTRATO (01/09/2026) ───────────────────────
//
// Rodrigo: "assim que fechar a venda, disparar uma mensagem pro lead... junto
// com a mensagem de pedido aprovado, o link de assinatura."

describe('o evento de venda confirmada', () => {
  it('existe, está ATIVO e dispara na liberação do financeiro', () => {
    const e = eventoInfo('VENDA_FECHADA')
    expect(e).toBeDefined()
    expect(e!.fase).toBe('ATIVO')
    expect(e!.gatilho).toMatch(/financeiro libera/i)
  })

  it('🔴 é o PRIMEIRO da régua — vem antes de entrar em produção', () => {
    // A ordem da lista é a ordem que o admin lê na tela de templates, e ela
    // precisa espelhar a ordem real dos fatos.
    expect(EVENTOS[0].valor).toBe('VENDA_FECHADA')
    expect(EVENTOS.findIndex((e) => e.valor === 'PRODUCAO')).toBeGreaterThan(0)
  })

  it('continua sendo evento válido para o resto do sistema', () => {
    expect(eventoValido('VENDA_FECHADA')).toBe(true)
  })
})

describe('🔴 o link de assinatura nunca vaza cru para o cliente', () => {
  it('com contrato, o link entra na mensagem', () => {
    const corpo = 'Compra confirmada! Assine em: {link_assinatura}'
    expect(renderTemplate(corpo, { link_assinatura: 'https://zap.sign/abc' })).toBe(
      'Compra confirmada! Assine em: https://zap.sign/abc',
    )
  })

  it('🔴 sem contrato, a variável some — e não aparece literal no WhatsApp', () => {
    // Enquanto a assinatura não está ligada, `contrato_url` é nulo e chega aqui
    // como string vazia. O que o cliente NÃO pode receber é "{link_assinatura}".
    const corpo = 'Compra confirmada! Assine em: {link_assinatura}'
    const saida = renderTemplate(corpo, { link_assinatura: '' })
    expect(saida).toBe('Compra confirmada! Assine em: ')
    expect(saida).not.toMatch(/\{link_assinatura\}/)
  })

  it('🔴 chave AUSENTE dos dados sai literal — é o modo de falha a evitar', () => {
    // Prova de que a diferença entre "vazia" e "ausente" importa: por isso
    // `montarDadosPedido` inclui a chave sempre, com '' quando não há contrato.
    const corpo = 'Assine: {link_assinatura}'
    expect(renderTemplate(corpo, {})).toBe('Assine: {link_assinatura}')
  })

  it('a variável está no catálogo, para o admin achar no editor', () => {
    expect(VARIAVEIS.some((v) => v.chave === '{link_assinatura}')).toBe(true)
    expect(CHAVES_CONHECIDAS).toContain('link_assinatura')
  })
})
