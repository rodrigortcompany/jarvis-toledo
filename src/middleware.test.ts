// QUAIS CAMINHOS DA PAREDE DA TV PASSAM SEM SESSÃO.
//
// 🔴 É a porta de uma rota que responde para qualquer um na internet. Um
// afrouxamento aqui (um `startsWith`, um alfabeto copiado à mão) não dá erro em
// lugar nenhum: só abre sem login uma rota que deveria mandar para o /login.

import { describe, it, expect } from 'vitest'
import { NextRequest } from 'next/server'
import { ehRotaDaParedeTv, middleware, paredeTvEmMaiuscula } from '@/middleware'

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

describe('🔴 código digitado em minúscula não manda a TV para o /login do ERP', () => {
  // Quem digita o link no controle remoto da TV quase sempre digita minúscula.
  // `/tv/abc234` não passava em `codigoPlausivel` e caía no redirect de login —
  // a TV da fábrica abrindo a tela de senha do sistema.
  it('minúsculo (ou misturado) plausível vira o mesmo caminho em maiúscula', () => {
    expect(paredeTvEmMaiuscula('/tv/abc234')).toBe('/tv/ABC234')
    expect(paredeTvEmMaiuscula('/tv/aBc234')).toBe('/tv/ABC234')
  })

  it('nada mais sob /tv muda: implausível, já maiúsculo, sub-rota e a rota de dados seguem o fluxo atual', () => {
    for (const caminho of ['/tv/abcl34', '/tv/abc0o4', '/tv/abc23', '/tv/ABC234', '/tv/abc234/x', '/tv/ABC234/x', '/api/tv/abc234', '/tv/', '/painel']) {
      expect(paredeTvEmMaiuscula(caminho), caminho).toBeNull()
    }
  })

  it('o middleware responde 308 para o caminho em maiúscula, antes de olhar sessão', async () => {
    const resposta = await middleware(new NextRequest('http://localhost/tv/abc234'))
    expect(resposta.status).toBe(308)
    expect(new URL(resposta.headers.get('location') ?? '').pathname).toBe('/tv/ABC234')
  })
})
