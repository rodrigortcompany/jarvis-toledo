import { describe, it, expect } from 'vitest'
import { filtrarClientes } from './busca-cliente'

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
