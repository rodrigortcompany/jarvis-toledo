import { describe, it, expect } from 'vitest'
import {
  interpretarComprimento,
  interpretarDinheiro,
  interpretarIntencao,
  interpretarNumero,
  interpretarPeriodo,
  interpretarQuantidade,
  interpretarTelefone,
} from './linguagem'

describe('interpretarNumero — os jeitos de escrever número', () => {
  it('decimal brasileiro e americano', () => {
    expect(interpretarNumero('2,23')).toBe(2.23)
    expect(interpretarNumero('2.23')).toBe(2.23)
  })

  it('milhar nos dois formatos', () => {
    expect(interpretarNumero('1.234,56')).toBe(1234.56)
    expect(interpretarNumero('1,234.56')).toBe(1234.56)
    expect(interpretarNumero('1.500')).toBe(1500)
    expect(interpretarNumero('1,500')).toBe(1500)
  })

  it('por extenso, inclusive somando', () => {
    expect(interpretarNumero('dez')).toBe(10)
    expect(interpretarNumero('vinte e cinco')).toBe(25)
    expect(interpretarNumero('cento e dez')).toBe(110)
    expect(interpretarNumero('duas')).toBe(2)
  })

  it('ignora acento e caixa', () => {
    expect(interpretarNumero('TRÊS')).toBe(3)
    expect(interpretarNumero('Três')).toBe(3)
  })

  it('lê o número dentro da frase', () => {
    expect(interpretarNumero('10 telhas')).toBe(10)
    expect(interpretarNumero('R$ 1.234,56')).toBe(1234.56)
  })

  it('devolve null quando não dá pra ler — melhor null que chute', () => {
    expect(interpretarNumero('abacaxi')).toBeNull()
    expect(interpretarNumero('')).toBeNull()
    expect(interpretarNumero(null)).toBeNull()
  })
})

describe('interpretarComprimento — O CASO QUE MOTIVOU TUDO', () => {
  it('"2.23 cm" (exemplo do Rodrigo): telha assim não existe → entende 2,23 m e AVISA', () => {
    const r = interpretarComprimento('2.23 cm')
    expect(r?.metros).toBe(2.23)
    expect(r?.confianca).toBe('INTERPRETADA')
    expect(r?.aviso).toContain('não existe')
  })

  it('metros explícitos passam sem ressalva', () => {
    expect(interpretarComprimento('2,23 m')).toEqual({ metros: 2.23, confianca: 'CERTA' })
    expect(interpretarComprimento('6 metros')).toEqual({ metros: 6, confianca: 'CERTA' })
  })

  it('centímetro PLAUSÍVEL é aceito como está', () => {
    expect(interpretarComprimento('223 cm')).toEqual({ metros: 2.23, confianca: 'CERTA' })
    expect(interpretarComprimento('550cm')).toEqual({ metros: 5.5, confianca: 'CERTA' })
  })

  it('milímetro', () => {
    expect(interpretarComprimento('2230 mm')).toEqual({ metros: 2.23, confianca: 'CERTA' })
  })

  it('sem unidade: valor que cabe em metros é metros', () => {
    expect(interpretarComprimento('2,23')).toEqual({ metros: 2.23, confianca: 'CERTA' })
    expect(interpretarComprimento('12')).toEqual({ metros: 12, confianca: 'CERTA' })
  })

  it('sem unidade: valor grande demais para metros vira centímetros, avisando', () => {
    const r = interpretarComprimento('223')
    expect(r?.metros).toBe(2.23)
    expect(r?.confianca).toBe('INTERPRETADA')
  })

  it('por extenso funciona', () => {
    expect(interpretarComprimento('seis metros')?.metros).toBe(6)
  })

  it('fora de qualquer faixa plausível devolve null — não inventa', () => {
    expect(interpretarComprimento('900 m')).toBeNull()
    expect(interpretarComprimento('0')).toBeNull()
    expect(interpretarComprimento('abacaxi')).toBeNull()
  })
})

describe('interpretarQuantidade', () => {
  it('lê dígito e extenso', () => {
    expect(interpretarQuantidade('10 telhas')).toBe(10)
    expect(interpretarQuantidade('dez')).toBe(10)
    expect(interpretarQuantidade('12 un')).toBe(12)
    expect(interpretarQuantidade('3 peças')).toBe(3)
  })

  it('quantidade quebrada não é peça — devolve null', () => {
    expect(interpretarQuantidade('2,5')).toBeNull()
  })

  it('zero e negativo não são quantidade', () => {
    expect(interpretarQuantidade('0')).toBeNull()
    expect(interpretarQuantidade('-3')).toBeNull()
  })
})

describe('interpretarDinheiro', () => {
  it('aceita R$, milhar e extenso', () => {
    expect(interpretarDinheiro('R$ 1.234,56')).toBe(1234.56)
    expect(interpretarDinheiro('1234,56')).toBe(1234.56)
    expect(interpretarDinheiro('mil')).toBe(1000)
  })

  it('negativo não é preço', () => {
    expect(interpretarDinheiro('-10')).toBeNull()
  })
})

describe('interpretarIntencao — os jeitos de confirmar e de negar', () => {
  it('confirmações do dia a dia', () => {
    for (const t of ['sim', 'isso', 'isso mesmo', 'pode', 'manda', 'beleza', 'blz', 'ok', 'confirma', 'certo', 'perfeito', 'fechou', 'bora', 'é isso', 'aham', 'tá bom', 'pode mandar']) {
      expect(interpretarIntencao(t), t).toBe('CONFIRMA')
    }
  })

  it('negações do dia a dia', () => {
    for (const t of ['não', 'nao', 'errado', 'cancela', 'espera', 'peraí', 'muda', 'troca', 'esquece', 'negativo']) {
      expect(interpretarIntencao(t), t).toBe('NEGA')
    }
  })

  it('ignora pontuação e caixa', () => {
    expect(interpretarIntencao('SIM!')).toBe('CONFIRMA')
    expect(interpretarIntencao('Não.')).toBe('NEGA')
  })

  it('frase longa é INDEFINIDO — correção não é negação simples', () => {
    // Quem trata "não, muda o comprimento pra 3 metros" é o modelo, não este casador.
    expect(interpretarIntencao('não, muda o comprimento para 3 metros')).toBe('INDEFINIDO')
    expect(interpretarIntencao('sim mas troca a cor para branco')).toBe('INDEFINIDO')
  })

  it('vazio é INDEFINIDO', () => {
    expect(interpretarIntencao('')).toBe('INDEFINIDO')
    expect(interpretarIntencao(null)).toBe('INDEFINIDO')
  })
})

describe('interpretarPeriodo', () => {
  it('entende como a fábrica fala', () => {
    expect(interpretarPeriodo('semana que vem').dias).toBe(7)
    expect(interpretarPeriodo('próxima semana').dias).toBe(7)
    expect(interpretarPeriodo('hoje').dias).toBe(1)
    expect(interpretarPeriodo('amanhã').dias).toBe(2)
    expect(interpretarPeriodo('esse mês').dias).toBe(30)
    expect(interpretarPeriodo('quinzena').dias).toBe(15)
  })

  it('aceita número de dias explícito', () => {
    expect(interpretarPeriodo('próximos 10 dias').dias).toBe(10)
  })

  it('sem pista nenhuma cai no padrão da fábrica', () => {
    expect(interpretarPeriodo('').dias).toBe(7)
    expect(interpretarPeriodo('sei lá').dias).toBe(7)
  })
})

describe('interpretarTelefone', () => {
  it('aceita os formatos que a pessoa digita', () => {
    expect(interpretarTelefone('(19) 99909-0592')).toBe('19999090592')
    expect(interpretarTelefone('19 9 9909 0592')).toBe('19999090592')
    expect(interpretarTelefone('+55 19 99909-0592')).toBe('19999090592')
    expect(interpretarTelefone('1938431234')).toBe('1938431234')
  })

  it('número curto demais não é telefone', () => {
    expect(interpretarTelefone('99909')).toBeNull()
    expect(interpretarTelefone('')).toBeNull()
  })
})
