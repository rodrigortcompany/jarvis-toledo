import { describe, it, expect } from 'vitest'
import { filtrarClientes, casaBusca } from './busca-cliente'

const base = [
  { id: '1', nome: 'Construtora Horizonte', telefones: ['(19) 99909-0592'] },
  { id: '2', nome: 'José Aparecido da Silva', telefones: ['19 3456-7890', '19998887777'] },
  { id: '3', nome: 'Agropecuária Sacramento', telefones: [] },
  { id: '4', nome: 'MS Metalúrgica', telefones: null },
]

describe('filtrarClientes — busca por nome ou celular (mapa mental 1.1)', () => {
  it('busca vazia devolve todos', () => {
    expect(filtrarClientes(base, '')).toHaveLength(4)
    expect(filtrarClientes(base, '   ')).toHaveLength(4)
  })

  it('casa por pedaço do nome, no meio da string', () => {
    expect(filtrarClientes(base, 'horizonte').map((c) => c.id)).toEqual(['1'])
    expect(filtrarClientes(base, 'silva').map((c) => c.id)).toEqual(['2'])
  })

  it('ignora acento e caixa', () => {
    expect(filtrarClientes(base, 'AGROPECUARIA').map((c) => c.id)).toEqual(['3'])
    expect(filtrarClientes(base, 'metalurgica').map((c) => c.id)).toEqual(['4'])
    expect(filtrarClientes(base, 'josé').map((c) => c.id)).toEqual(['2'])
  })

  it('casa por telefone ignorando máscara — o pedido do Kaique', () => {
    expect(filtrarClientes(base, '999090592').map((c) => c.id)).toEqual(['1'])
    expect(filtrarClientes(base, '(19) 99909').map((c) => c.id)).toEqual(['1'])
  })

  it('acha pelo segundo telefone do cliente', () => {
    expect(filtrarClientes(base, '99888').map((c) => c.id)).toEqual(['2'])
  })

  it('menos de 3 dígitos não dispara busca por telefone (evitaria casar quase tudo)', () => {
    expect(filtrarClientes(base, '19')).toHaveLength(0)
  })

  it('cliente sem telefone não quebra a busca numérica', () => {
    expect(() => filtrarClientes(base, '123')).not.toThrow()
    expect(filtrarClientes(base, '123')).toHaveLength(0)
  })

  it('termo sem correspondência devolve vazio', () => {
    expect(filtrarClientes(base, 'zzzz')).toHaveLength(0)
  })

  it('preserva a ordem original (a lista já vem ordenada por nome)', () => {
    expect(filtrarClientes(base, 'a').map((c) => c.id)).toEqual(['1', '2', '3', '4'])
  })
})

// ── casaBusca: telefone SEM máscara ──────────────────────────────────────
// Bug real (29/07/2026): a busca do funil comparava a string crua, então quem
// colava "999330003" do WhatsApp não achava "34 99933-0003".
describe('casaBusca', () => {
  it('acha pelo telefone digitado SEM máscara', () => {
    expect(casaBusca('Agropecuária Boa Vista', '34 99933-0003', '999330003')).toBe(true)
    expect(casaBusca('Agropecuária Boa Vista', '34 99933-0003', '34999330003')).toBe(true)
  })

  it('acha por um pedaço do meio do telefone', () => {
    expect(casaBusca('Depósito Aparecida', '(19) 99909-0592', '9909')).toBe(true)
  })

  it('continua achando por nome, com e sem acento', () => {
    expect(casaBusca('Agropecuária Boa Vista', null, 'agropecuaria')).toBe(true)
    expect(casaBusca('José Aparecido', null, 'JOSE')).toBe(true)
  })

  it('não casa telefone errado', () => {
    expect(casaBusca('Construtora Tibery', '34 99922-0002', '99933')).toBe(false)
  })

  it('1 a 2 dígitos não filtram por telefone (todo mundo tem "19")', () => {
    expect(casaBusca('Construtora Tibery', '19 99922-0002', '19')).toBe(false)
  })

  it('busca vazia casa com todo mundo', () => {
    expect(casaBusca('Qualquer', null, '')).toBe(true)
  })
})
