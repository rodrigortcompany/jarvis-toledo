import { describe, it, expect } from 'vitest'
import { ErroPeso, pesoItemKg, validarRomaneio } from './peso'

// Sem teste até agora. O peso decide se a carga cabe no caminhão — errar aqui
// manda telha demais pra estrada.

const pesos = new Map([
  ['aco', 5.5],
  ['eps', 0.35],
  ['cola', 0.02],
])

describe('pesoItemKg', () => {
  it('multiplica o consumo por metro pelo total de metros', () => {
    // 2 materiais: 5,5 kg/m + 0,35 kg/m = 5,85 kg por metro × 60 m
    expect(pesoItemKg(60, [
      { material_id: 'aco', qtd_por_metro: 1 },
      { material_id: 'eps', qtd_por_metro: 1 },
    ], pesos)).toBe(351)
  })

  it('respeita a quantidade por metro de cada material', () => {
    // aço 2 un/m × 5,5 = 11 · eps 3 un/m × 0,35 = 1,05 → 12,05 kg/m × 10 m
    expect(pesoItemKg(10, [
      { material_id: 'aco', qtd_por_metro: 2 },
      { material_id: 'eps', qtd_por_metro: 3 },
    ], pesos)).toBe(120.5)
  })

  it('usa a MESMA base do consumo — metro linear, não área', () => {
    const explodido = [{ material_id: 'aco', qtd_por_metro: 1 }]
    // dobrar os metros dobra o peso, e ponto: largura não entra
    expect(pesoItemKg(10, explodido, pesos)).toBe(55)
    expect(pesoItemKg(20, explodido, pesos)).toBe(110)
  })

  it('material SEM peso cadastrado é erro alto, não zero silencioso', () => {
    expect(() => pesoItemKg(10, [{ material_id: 'fantasma', qtd_por_metro: 1 }], pesos)).toThrow(ErroPeso)
    // o erro tem que dizer QUAL material, senão ninguém acha o cadastro furado
    try {
      pesoItemKg(10, [{ material_id: 'fantasma', qtd_por_metro: 1 }], pesos)
    } catch (e) {
      expect((e as ErroPeso).material_id).toBe('fantasma')
    }
  })

  it('zero metro é zero peso', () => {
    expect(pesoItemKg(0, [{ material_id: 'aco', qtd_por_metro: 1 }], pesos)).toBe(0)
  })

  it('arredonda em 2 casas', () => {
    expect(pesoItemKg(3, [{ material_id: 'cola', qtd_por_metro: 1 }], pesos)).toBe(0.06)
  })
})

describe('validarRomaneio', () => {
  const base = { total_kg: 1000, capacidade_kg: 5000, maior_peca_m: 6, comprimento_carroceria_m: 9 }

  it('carga folgada não acusa nada', () => {
    expect(validarRomaneio(base)).toEqual({ excede_peso: false, peca_maior_que_carroceria: false, excede_m2_pratico: false })
  })

  it('acusa peso acima da capacidade', () => {
    expect(validarRomaneio({ ...base, total_kg: 5001 }).excede_peso).toBe(true)
  })

  it('exatamente na capacidade NÃO acusa (o limite é atingível)', () => {
    expect(validarRomaneio({ ...base, total_kg: 5000 }).excede_peso).toBe(false)
  })

  it('acusa peça mais longa que a carroceria — é o bloqueio do plano', () => {
    expect(validarRomaneio({ ...base, maior_peca_m: 9.5 }).peca_maior_que_carroceria).toBe(true)
    expect(validarRomaneio({ ...base, maior_peca_m: 9 }).peca_maior_que_carroceria).toBe(false)
  })

  it('m² prático só entra na conta quando os DOIS valores existem', () => {
    expect(validarRomaneio({ ...base, total_m2: 500, capacidade_m2_pratica: 400 }).excede_m2_pratico).toBe(true)
    expect(validarRomaneio({ ...base, total_m2: 500, capacidade_m2_pratica: null }).excede_m2_pratico).toBe(false)
    expect(validarRomaneio({ ...base, total_m2: null, capacidade_m2_pratica: 400 }).excede_m2_pratico).toBe(false)
  })

  it('acusa os três ao mesmo tempo quando é o caso', () => {
    expect(validarRomaneio({
      total_kg: 9000, capacidade_kg: 5000, maior_peca_m: 12, comprimento_carroceria_m: 9,
      total_m2: 900, capacidade_m2_pratica: 400,
    })).toEqual({ excede_peso: true, peca_maior_que_carroceria: true, excede_m2_pratico: true })
  })
})
