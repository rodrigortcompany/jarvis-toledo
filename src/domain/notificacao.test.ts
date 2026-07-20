import { describe, it, expect } from 'vitest'
import { renderTemplate, validarTemplate, normalizarNumeroEnvio, eventoValido, eventoInfo } from './notificacao'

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
