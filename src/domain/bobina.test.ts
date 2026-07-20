import { describe, it, expect } from 'vitest'
import { capacidadeProducao, ordenarPorCapacidade, type ProdutoBobinas } from './bobina'

describe('capacidadeProducao', () => {
  it('uma bobina: m² = estoque / kg-por-m²', () => {
    const p: ProdutoBobinas[] = [{ produtoId: 'a', nome: 'Trapézio 40', bobinas: [{ materialId: 'm1', materialNome: 'Bobina 0,43', qtdPorM2: 4, estoqueKg: 20000 }] }]
    const r = capacidadeProducao(p)
    expect(r[0].m2Produzivel).toBe(5000)
    expect(r[0].limitante?.materialNome).toBe('Bobina 0,43')
  })

  it('duas bobinas: a mais escassa (gargalo) limita', () => {
    const p: ProdutoBobinas[] = [{
      produtoId: 'a', nome: 'Sanduíche', bobinas: [
        { materialId: 'sup', materialNome: 'Bobina superior', qtdPorM2: 4, estoqueKg: 20000 }, // 5000 m²
        { materialId: 'inf', materialNome: 'Bobina inferior', qtdPorM2: 4, estoqueKg: 8000 }, // 2000 m² ← gargalo
      ],
    }]
    const r = capacidadeProducao(p)
    expect(r[0].m2Produzivel).toBe(2000)
    expect(r[0].limitante?.materialNome).toBe('Bobina inferior')
  })

  it('sem bobina na receita → semBobina, 0 m²', () => {
    const r = capacidadeProducao([{ produtoId: 'a', nome: 'X', bobinas: [] }])
    expect(r[0]).toMatchObject({ m2Produzivel: 0, semBobina: true, limitante: null })
  })

  it('estoque zerado → 0 m² (não infinito)', () => {
    const r = capacidadeProducao([{ produtoId: 'a', nome: 'X', bobinas: [{ materialId: 'm', materialNome: 'B', qtdPorM2: 4, estoqueKg: 0 }] }])
    expect(r[0].m2Produzivel).toBe(0)
    expect(r[0].semBobina).toBe(false)
  })

  it('ordenarPorCapacidade coloca o maior primeiro', () => {
    const rs = capacidadeProducao([
      { produtoId: 'a', nome: 'A', bobinas: [{ materialId: 'm', materialNome: 'B', qtdPorM2: 4, estoqueKg: 4000 }] }, // 1000
      { produtoId: 'b', nome: 'B', bobinas: [{ materialId: 'm', materialNome: 'B', qtdPorM2: 4, estoqueKg: 40000 }] }, // 10000
    ])
    expect(ordenarPorCapacidade(rs).map((r) => r.nome)).toEqual(['B', 'A'])
  })
})
