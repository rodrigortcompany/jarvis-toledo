import { describe, it, expect } from 'vitest'
import { medidasDoDitado, montarRascunho, pediuSemPintura, resumoDoRascunho, tipoDoApelido } from './rascunho-orcamento'

describe('medidasDoDitado', () => {
  it('converte o ditado em medidas', () => {
    const r = medidasDoDitado([{ quantidade: '10 telhas', comprimento: '2,23 m' }])
    expect(r.medidas).toEqual([{ quantidade: 10, comprimento_m: 2.23, dito: '10 telhas × 2,23 m' }])
    expect(r.avisos).toEqual([])
  })

  it('O CASO DO RODRIGO: "2.23 cm" vira 2,23 m, MARCADO como interpretado', () => {
    const r = medidasDoDitado([{ quantidade: 10, comprimento: '2.23 cm' }])
    expect(r.medidas[0].comprimento_m).toBe(2.23)
    expect(r.medidas[0].interpretado).toBe(true)
    expect(r.avisos[0]).toContain('não existe')
  })

  it('linha ilegível NÃO entra — melhor faltar que entrar errado', () => {
    const r = medidasDoDitado([
      { quantidade: 10, comprimento: '2,23' },
      { quantidade: 'abacaxi', comprimento: 'sei lá' },
    ])
    expect(r.medidas).toHaveLength(1)
    expect(r.avisos.some((a) => /não consegui entender/i.test(a))).toBe(true)
  })

  it('aceita quantidade e comprimento por extenso', () => {
    const r = medidasDoDitado([{ quantidade: 'dez', comprimento: 'seis metros' }])
    expect(r.medidas[0]).toMatchObject({ quantidade: 10, comprimento_m: 6 })
  })

  it('lista vazia não quebra', () => {
    expect(medidasDoDitado([]).medidas).toEqual([])
  })
})

describe('tipoDoApelido — como o chão de fábrica fala', () => {
  it('sanduíche e termoacústica são TELHA TERMO', () => {
    expect(tipoDoApelido('sanduiche (termoacustica)')).toBe('TELHA TERMO')
    expect(tipoDoApelido('telha térmica')).toBe('TELHA TERMO')
  })

  it('SEMI sanduíche não vira sanduíche — o mais específico ganha', () => {
    expect(tipoDoApelido('semi sanduiche')).toBe('TELHA SEMI TERMO')
    expect(tipoDoApelido('semi termo')).toBe('TELHA SEMI TERMO')
  })

  it('reconhece os outros tipos', () => {
    expect(tipoDoApelido('termoforro')).toBe('TELHA TERMOFORRO')
    expect(tipoDoApelido('termopir')).toBe('TELHA TERMOPIR')
    expect(tipoDoApelido('telha simples')).toBe('TELHA SIMPLES')
  })

  it('ignora acento e caixa', () => {
    expect(tipoDoApelido('TERMOACÚSTICA')).toBe('TELHA TERMO')
  })

  it('não reconhecido devolve null — a tela pergunta, o sistema não escolhe', () => {
    expect(tipoDoApelido('telha voadora')).toBeNull()
    expect(tipoDoApelido('')).toBeNull()
  })
})

describe('pediuSemPintura', () => {
  it('entende os jeitos de dizer que não quer pintura', () => {
    expect(pediuSemPintura('sanduiche sem pintura')).toBe(true)
    expect(pediuSemPintura('sem pintar')).toBe(true)
    expect(pediuSemPintura('galvalume natural')).toBe(true)
  })

  it('não confunde com pedido COM pintura', () => {
    expect(pediuSemPintura('com pintura branca')).toBe(false)
  })
})

describe('montarRascunho — o ditado completo do Rodrigo', () => {
  const base = {
    nome: 'Construtora Boa Vista',
    telefone: '(19) 99909-0592',
    cidade: 'Itapira',
    descricaoProduto: 'sanduiche (termoacustica) sem pintura',
    itens: [{ quantidade: 10, comprimento: '2,23' }],
  }

  it('monta cliente, produto e medidas', () => {
    const r = montarRascunho(base)
    expect(r.cliente).toMatchObject({ nome: 'Construtora Boa Vista', telefone: '19999090592', cidade: 'Itapira' })
    expect(r.produto.tipo).toBe('TELHA TERMO')
    expect(r.medidas[0]).toMatchObject({ quantidade: 10, comprimento_m: 2.23 })
  })

  it('"sem pintura" evita pedir cor — ela já respondeu isso', () => {
    expect(montarRascunho(base).faltando).not.toContain('cores das faces')
  })

  it('sem dizer nada de cor, a tela pede', () => {
    const r = montarRascunho({ ...base, descricaoProduto: 'sanduiche termoacustica' })
    expect(r.faltando).toContain('cores das faces')
  })

  it('lista o que faltou em vez de inventar', () => {
    const r = montarRascunho({ itens: [] })
    expect(r.faltando).toEqual(
      expect.arrayContaining(['nome do cliente', 'medidas (quantidade × comprimento)', 'modelo da telha']),
    )
  })

  it('máquina sempre falta quando o tipo veio de apelido — o ditado não diz o perfil', () => {
    expect(montarRascunho(base).faltando).toContain('máquina/perfil')
  })

  it('telefone incompleto vira aviso, não some calado', () => {
    const r = montarRascunho({ ...base, telefone: '99909' })
    expect(r.cliente.telefone).toBeNull()
    expect(r.avisos.some((a) => /telefone/i.test(a))).toBe(true)
  })

  it('cliente já cadastrado dispensa o nome na lista de faltas', () => {
    const r = montarRascunho({ ...base, nome: null, cliente_id: 'abc-123' })
    expect(r.faltando).not.toContain('nome do cliente')
  })

  it('o rascunho NUNCA traz preço — quem precifica é a tela, com as travas', () => {
    const r = montarRascunho(base) as unknown as Record<string, unknown>
    expect(JSON.stringify(r)).not.toMatch(/preco|valor|desconto/i)
  })
})

describe('resumoDoRascunho', () => {
  it('monta a frase de confirmação em voz alta', () => {
    const r = montarRascunho({
      nome: 'João',
      cidade: 'Itapira',
      descricaoProduto: 'termoacustica',
      espessura_mm: 30,
      itens: [{ quantidade: 10, comprimento: '2,23' }],
    })
    expect(resumoDoRascunho(r)).toBe('João · Itapira · TELHA TERMO · 30mm · 10×2,23m')
  })

  it('rascunho vazio não vira frase quebrada', () => {
    expect(resumoDoRascunho(montarRascunho({}))).toBe('')
  })
})
