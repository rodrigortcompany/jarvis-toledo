import { describe, it, expect } from 'vitest'
import { nomeParaApi4com, PRIMEIRO_RAMAL, proximoRamalLivre, senhaDeRamal } from './ramal'

describe('próximo ramal livre', () => {
  it('a primeira vendedora pega o 1000', () => {
    expect(proximoRamalLivre([])).toBe('1000')
    expect(PRIMEIRO_RAMAL).toBe(1000)
  })

  it('com a equipe de hoje (1000–1004), sugere 1005', () => {
    expect(proximoRamalLivre(['1000', '1001', '1002', '1003', '1004'])).toBe('1005')
  })

  it('🔴 PREENCHE BURACO: quem saiu liberou o número', () => {
    // 1000, 1001 e 1003 usados → o próximo é 1002, não 1004.
    expect(proximoRamalLivre(['1000', '1001', '1003'])).toBe('1002')
  })

  it('aceita número ou texto, e ignora vazio e lixo', () => {
    expect(proximoRamalLivre([1000, '1001', null, undefined, '', '  ', 'abc'])).toBe('1002')
  })

  it('não colide com ramal criado à mão no painel da API4COM', () => {
    // O que EXISTE manda, não um contador nosso.
    expect(proximoRamalLivre(['1000', '1005'])).toBe('1001')
  })

  it('devolve null quando a faixa acabou, em vez de inventar 2000', () => {
    const todos = Array.from({ length: 1000 }, (_, i) => String(1000 + i))
    expect(proximoRamalLivre(todos)).toBeNull()
  })
})

describe('senha do ramal', () => {
  it('🔴 não usa caractere ambíguo — ela é lida em voz alta', () => {
    // 0/O e 1/l/I viram chamado de suporte quando alguém configura o softphone
    // do celular pelo telefone.
    const s = senhaDeRamal()
    expect(s).toHaveLength(12)
    expect(s).not.toMatch(/[0O1lI]/)
  })

  it('duas senhas seguidas não saem iguais', () => {
    expect(senhaDeRamal()).not.toBe(senhaDeRamal())
  })

  it('usa a fonte de aleatoriedade que recebe (para o teste ser determinístico)', () => {
    expect(senhaDeRamal(() => 0)).toBe('AAAAAAAAAAAA')
  })
})

describe('nome para a API4COM', () => {
  it('separa primeiro nome do resto', () => {
    expect(nomeParaApi4com('Maria Aparecida Souza')).toEqual({ first_name: 'Maria', last_name: 'Aparecida Souza' })
  })

  it('nome único vai sem sobrenome', () => {
    expect(nomeParaApi4com('Kaique')).toEqual({ first_name: 'Kaique', last_name: '' })
  })

  it('espaço sobrando não vira sobrenome vazio', () => {
    expect(nomeParaApi4com('  Ana   Paula  ')).toEqual({ first_name: 'Ana', last_name: 'Paula' })
  })

  it('nome vazio não quebra a chamada da API', () => {
    expect(nomeParaApi4com('')).toEqual({ first_name: 'Usuario', last_name: '' })
  })
})
