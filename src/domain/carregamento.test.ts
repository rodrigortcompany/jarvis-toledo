import { describe, it, expect } from 'vitest'
import { agruparPorVeiculo, excedeCapacidade, type PedidoPronto } from './carregamento'

const ped = (o: Partial<PedidoPronto> & { numero: number }): PedidoPronto => ({
  id: `p${o.numero}`, cliente: 'Cliente', cidade: null, peso_kg: 100, area_m2: 50,
  previsao_entrega: null, partes: 1, veiculoId: null, veiculoNome: null, ...o,
})

describe('agrupar o que está pronto por caminhão', () => {
  it('junta os pedidos do mesmo caminhão e soma peso e área', () => {
    const g = agruparPorVeiculo([
      ped({ numero: 10076, veiculoId: 'v1', veiculoNome: 'Caminhão 01', peso_kg: 640, area_m2: 190 }),
      ped({ numero: 10066, veiculoId: 'v1', veiculoNome: 'Caminhão 01', peso_kg: 1600, area_m2: 500 }),
    ])
    expect(g).toHaveLength(1)
    expect(g[0].veiculoNome).toBe('Caminhão 01')
    expect(g[0].totalPeso).toBe(2240)
    expect(g[0].totalArea).toBe(690)
    expect(g[0].pedidos.map((p) => p.numero)).toEqual([10066, 10076])
  })

  it('🔴 pedido SEM caminhão vira grupo próprio, e ele vem por último', () => {
    // Some da tela e vira telha parada no pátio que ninguém reclama.
    const g = agruparPorVeiculo([
      ped({ numero: 10080 }),
      ped({ numero: 10076, veiculoId: 'v1', veiculoNome: 'Caminhão 01' }),
    ])
    expect(g.map((x) => x.veiculoNome)).toEqual(['Caminhão 01', null])
    expect(g[1].veiculoId).toBeNull()
  })

  it('o sem-caminhão fica por último MESMO com entrega urgente — é pendência, não carga', () => {
    const g = agruparPorVeiculo([
      ped({ numero: 10080, previsao_entrega: '2026-08-20' }),
      ped({ numero: 10076, veiculoId: 'v1', veiculoNome: 'Caminhão 01', previsao_entrega: '2026-09-30' }),
    ])
    expect(g[0].veiculoNome).toBe('Caminhão 01')
    expect(g[1].veiculoId).toBeNull()
  })

  it('🔴 a ordem dos caminhões é pela entrega mais próxima, não pelo nome', () => {
    // Quem monta carga decide pelo que vence primeiro.
    const g = agruparPorVeiculo([
      ped({ numero: 1, veiculoId: 'vA', veiculoNome: 'Caminhão 01', previsao_entrega: '2026-09-10' }),
      ped({ numero: 2, veiculoId: 'vB', veiculoNome: 'Caminhão 02', previsao_entrega: '2026-08-28' }),
    ])
    expect(g.map((x) => x.veiculoNome)).toEqual(['Caminhão 02', 'Caminhão 01'])
  })

  it('dentro do grupo, o que vence primeiro carrega primeiro; sem data vai pro fim', () => {
    const g = agruparPorVeiculo([
      ped({ numero: 3, veiculoId: 'v1', veiculoNome: 'C1' }),
      ped({ numero: 1, veiculoId: 'v1', veiculoNome: 'C1', previsao_entrega: '2026-09-01' }),
      ped({ numero: 2, veiculoId: 'v1', veiculoNome: 'C1', previsao_entrega: '2026-08-25' }),
    ])
    expect(g[0].pedidos.map((p) => p.numero)).toEqual([2, 1, 3])
  })

  it('conta quantos pedidos do grupo estão partidos em lotes', () => {
    const g = agruparPorVeiculo([
      ped({ numero: 1, veiculoId: 'v1', veiculoNome: 'C1', partes: 2 }),
      ped({ numero: 2, veiculoId: 'v1', veiculoNome: 'C1', partes: 1 }),
      ped({ numero: 3, veiculoId: 'v1', veiculoNome: 'C1', partes: 3 }),
    ])
    expect(g[0].pedidosPartidos).toBe(2)
  })

  it('a entrega mais próxima do grupo é a MENOR data, não a primeira que apareceu', () => {
    const g = agruparPorVeiculo([
      ped({ numero: 1, veiculoId: 'v1', veiculoNome: 'C1', previsao_entrega: '2026-09-30' }),
      ped({ numero: 2, veiculoId: 'v1', veiculoNome: 'C1', previsao_entrega: '2026-08-28' }),
    ])
    expect(g[0].entregaMaisProxima).toBe('2026-08-28')
  })

  it('nada pronto devolve lista vazia, sem grupo fantasma', () => {
    expect(agruparPorVeiculo([])).toEqual([])
  })

  it('peso quebrado soma sem erro de ponto flutuante', () => {
    const g = agruparPorVeiculo([
      ped({ numero: 1, veiculoId: 'v1', veiculoNome: 'C1', peso_kg: 0.1 }),
      ped({ numero: 2, veiculoId: 'v1', veiculoNome: 'C1', peso_kg: 0.2 }),
    ])
    expect(g[0].totalPeso).toBe(0.3)
  })
})

describe('capacidade do caminhão', () => {
  it('acusa a carga que passa do limite', () => {
    expect(excedeCapacidade(5000, 4000)).toBe(true)
    expect(excedeCapacidade(3000, 4000)).toBe(false)
  })

  it('exatamente no limite cabe', () => {
    expect(excedeCapacidade(4000, 4000)).toBe(false)
  })

  it('🔴 sem capacidade cadastrada NÃO inventa veredito', () => {
    // "Cabe" sem saber a capacidade manda o pátio carregar e o problema
    // aparece com o caminhão cheio.
    expect(excedeCapacidade(5000, null)).toBeNull()
    expect(excedeCapacidade(5000, 0)).toBeNull()
    expect(excedeCapacidade(5000, undefined)).toBeNull()
  })
})
