import { describe, it, expect } from 'vitest'
import { linhasOuFalha } from '@/domain/leitura'

describe('linhasOuFalha — leitura que tem que ter dado certo', () => {
  it('🔴 erro do banco LANÇA — não vira lista vazia', () => {
    // `{ data: null, error }` é como o PostgREST devolve uma falha: nada é
    // lançado. Tratado como `?? []`, vira "0 ordens" e "nenhuma máquina parada".
    expect(() => linhasOuFalha({ data: null, error: { message: 'timeout' } }, 'máquinas')).toThrow(/máquinas.*timeout/)
  })

  it('erro vence mesmo quando veio algum dado junto', () => {
    expect(() => linhasOuFalha({ data: [{ id: 1 }], error: { message: 'parcial' } }, 'ordens')).toThrow(/parcial/)
  })

  it('sem erro devolve as linhas, e consulta vazia é lista vazia de verdade', () => {
    expect(linhasOuFalha({ data: [{ id: 1 }], error: null }, 'ordens')).toEqual([{ id: 1 }])
    expect(linhasOuFalha({ data: [], error: null }, 'ordens')).toEqual([])
    expect(linhasOuFalha({ data: null, error: null }, 'ordens')).toEqual([])
  })
})
