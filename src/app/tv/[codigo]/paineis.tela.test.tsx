// OS PAINÉIS DA PAREDE, UM POR VEZ, COM A REGRA QUE CADA UM CARREGA.
//
// Cada teste aqui é uma frase que alguém na fábrica leria errado se a regra
// quebrasse: "0%" que é na verdade "ninguém cadastrou meta", "1 máquina fora"
// que não diz qual.

import { describe, it, expect, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import { PainelProducao, PainelVendasMes } from './paineis'

afterEach(cleanup)

describe('painel de vendas do mês', () => {
  it('🔴 sem meta cadastrada o painel diz que não sabe, não mostra 0%', () => {
    render(<PainelVendasMes d={{ realizado: 120_000, meta: null, percentual: null, noRitmo: null, frase: '' }} />)
    expect(document.body.textContent).toMatch(/sem meta/i)
    expect(document.body.textContent).not.toMatch(/0%/)
  })

  it('com meta mostra o vendido, a meta e o percentual', () => {
    render(<PainelVendasMes d={{ realizado: 120_000, meta: 200_000, percentual: 60, noRitmo: true, frase: 'Time no ritmo certo' }} />)
    expect(document.body.textContent).toMatch(/R\$\s?120\.000/)
    expect(document.body.textContent).toMatch(/R\$\s?200\.000/)
    expect(document.body.textContent).toMatch(/60%/)
    expect(document.body.textContent).toMatch(/Time no ritmo certo/)
  })
})

describe('painel de produção', () => {
  it('🔴 máquina parada aparece com o nome — "1 fora" não diz qual', () => {
    render(<PainelProducao d={{ emProducao: 3, naFila: 7, produzidoM2: 1200, maquinasFora: 1, maquinas: [{ nome: 'TM40/980', operando: false }] }} />)
    expect(document.body.textContent).toMatch(/TM40\/980/)
  })

  it('nenhuma máquina parada é dito com palavras, não com um "0" solto', () => {
    render(<PainelProducao d={{ emProducao: 3, naFila: 7, produzidoM2: 1200, maquinasFora: 0, maquinas: [] }} />)
    expect(document.body.textContent).toMatch(/nenhuma máquina parada/i)
  })
})
