// QUAIS CAMINHOS DA PAREDE DA TV PASSAM SEM SESSÃO.
//
// 🔴 É a porta de uma rota que responde para qualquer um na internet. Um
// afrouxamento aqui (um `startsWith`, um alfabeto copiado à mão) não dá erro em
// lugar nenhum: só abre sem login uma rota que deveria mandar para o /login.

import { describe, it, expect } from 'vitest'
import { ehRotaDaParedeTv } from '@/middleware'

describe('a parede da TV passa sem sessão só com código plausível', () => {
  it('libera a parede e a rota de dados com um código de 6 caracteres do alfabeto', () => {
    expect(ehRotaDaParedeTv('/tv/ABC234')).toBe(true)
    expect(ehRotaDaParedeTv('/api/tv/ABC234')).toBe(true)
  })

  it('🔴 código fora do alfabeto do domínio não passa — L, 0, O, 1 e I foram tirados', () => {
    for (const torto of ['ABCL34', 'ABC0O4', 'AB1I34']) {
      expect(ehRotaDaParedeTv(`/tv/${torto}`)).toBe(false)
      expect(ehRotaDaParedeTv(`/api/tv/${torto}`)).toBe(false)
    }
  })

  it('🔴 tamanho errado, minúscula e sub-rota não passam', () => {
    for (const caminho of [
      '/tv',
      '/tv/',
      '/tv/ABC23',
      '/tv/ABC2345',
      '/tv/abc234',
      '/tv/ABC234/extra',
      '/api/tv/',
      '/api/tv/ABC234/extra',
      '/api/tv/qualquer-coisa',
      '/tvx/ABC234',
      '/painel/tv/ABC234',
    ]) {
      expect(ehRotaDaParedeTv(caminho), caminho).toBe(false)
    }
  })
})
