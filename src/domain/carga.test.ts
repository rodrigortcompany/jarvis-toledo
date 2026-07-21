import { describe, it, expect } from 'vitest'
import { sugerirVeiculo, chaveCidade, type VeiculoCapacidade } from './carga'

const frota: VeiculoCapacidade[] = [
  { id: 'p', identificacao: 'Toco', capacidadeKg: 4000 },
  { id: 'm', identificacao: 'Truck', capacidadeKg: 12000 },
  { id: 'g', identificacao: 'Carreta', capacidadeKg: 27000 },
]

describe('sugerirVeiculo', () => {
  it('escolhe o MENOR que comporta o peso', () => {
    expect(sugerirVeiculo(3500, frota)?.veiculo.identificacao).toBe('Toco')
    expect(sugerirVeiculo(9000, frota)).toMatchObject({ veiculo: { identificacao: 'Truck' }, cabe: true })
  })
  it('se nada comporta, sugere o MAIOR (vai dividir)', () => {
    expect(sugerirVeiculo(30000, frota)).toMatchObject({ veiculo: { identificacao: 'Carreta' }, cabe: false })
  })
  it('sem capacidade cadastrada → 1º veículo, cabe=false', () => {
    const r = sugerirVeiculo(5000, [{ id: 'x', identificacao: 'Sem cap', capacidadeKg: null }])
    expect(r).toMatchObject({ veiculo: { identificacao: 'Sem cap' }, cabe: false })
  })
  it('sem frota → null', () => {
    expect(sugerirVeiculo(1000, [])).toBeNull()
  })
})

describe('chaveCidade', () => {
  it('normaliza e trata vazio', () => {
    expect(chaveCidade(' Ribeirão Preto ')).toBe('RIBEIRÃO PRETO')
    expect(chaveCidade(null)).toBe('SEM CIDADE')
    expect(chaveCidade('')).toBe('SEM CIDADE')
  })
})
