// OS PAINÉIS DA PAREDE, UM POR VEZ, COM A REGRA QUE CADA UM CARREGA.
//
// Cada teste aqui é uma frase que alguém na fábrica leria errado se a regra
// quebrasse: "0%" que é na verdade "ninguém cadastrou meta", "1 máquina fora"
// que não diz qual.

import { describe, it, expect, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import {
  PainelEntregas,
  PainelEstoque,
  PainelFinanceiro,
  PainelFunil,
  PainelProducao,
  PainelVendasMes,
} from './paineis'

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

describe('painel de entregas', () => {
  it('dia sem entrega prevista diz isso com palavras — "0" sozinho parece defeito', () => {
    render(<PainelEntregas d={{ emRota: 2, entreguesNoMes: 14, aguardandoCarga: 5, previstasHoje: 0 }} />)
    expect(document.body.textContent).toMatch(/nenhuma prevista para hoje/i)
    expect(document.body.textContent).toMatch(/em rota/i)
  })

  it('com carga prevista para hoje mostra quantas, e cada número diz de quando é', () => {
    render(<PainelEntregas d={{ emRota: 2, entreguesNoMes: 14, aguardandoCarga: 5, previstasHoje: 3 }} />)
    const texto = document.body.textContent ?? ''
    expect(texto).not.toMatch(/nenhuma prevista/i)
    expect(texto).toMatch(/prevista?s? para hoje/i)
    expect(texto).toMatch(/em rota agora/i)
    expect(texto).toMatch(/entregues no mês/i)
    expect(texto).toMatch(/14/)
  })
})

describe('painel do funil', () => {
  it('🔴 etapa sem negócio continua no funil — sumir com ela muda a forma do funil', () => {
    render(<PainelFunil d={[{ etapa: 'Novo lead', valor: 50_000, quantidade: 10 }, { etapa: 'Negociação', valor: 0, quantidade: 0 }]} />)
    expect(document.body.textContent).toMatch(/Negociação/)
  })

  it('mostra quantos e quanto em cada etapa, e diz que é foto de agora', () => {
    render(<PainelFunil d={[{ etapa: 'Novo lead', valor: 50_000, quantidade: 10 }, { etapa: 'Em orçamento', valor: 120_000, quantidade: 3 }]} />)
    const texto = document.body.textContent ?? ''
    expect(texto).toMatch(/R\$\s?50\.000/)
    expect(texto).toMatch(/R\$\s?120\.000/)
    expect(texto).toMatch(/agora/i)
  })

  it('🔴 etapa zerada não estampa "R$ 0" — lê como negócio de valor zero', () => {
    render(<PainelFunil d={[{ etapa: 'Novo lead', valor: 50_000, quantidade: 10 }, { etapa: 'Negociação', valor: 0, quantidade: 0 }]} />)
    expect(document.body.textContent).not.toMatch(/R\$\s?0(?![\d.])/)
  })
})

describe('painel financeiro', () => {
  it('🔴 valor vencido aparece em reais e com o nome "vencido"', () => {
    render(<PainelFinanceiro d={{ aReceber: 80_000, vencido: 12_345, recebidoNoMes: 40_000 }} />)
    expect(document.body.textContent).toMatch(/vencido/i)
    expect(document.body.textContent).toMatch(/R\$\s?12\.345/)
  })

  it('nada vencido é dito com palavras, não com "R$ 0" que parece número faltando', () => {
    render(<PainelFinanceiro d={{ aReceber: 80_000, vencido: 0, recebidoNoMes: 40_000 }} />)
    expect(document.body.textContent).toMatch(/nada vencido/i)
    expect(document.body.textContent).not.toMatch(/R\$\s?0(?![\d.])/)
  })

  it('cada número diz de quando é: a receber agora, recebido no mês', () => {
    render(<PainelFinanceiro d={{ aReceber: 80_000, vencido: 12_345, recebidoNoMes: 40_000 }} />)
    expect(document.body.textContent).toMatch(/a receber agora/i)
    expect(document.body.textContent).toMatch(/recebido no mês/i)
    expect(document.body.textContent).toMatch(/R\$\s?80\.000/)
    expect(document.body.textContent).toMatch(/R\$\s?40\.000/)
  })
})

describe('painel de estoque', () => {
  it('estoque sem item abaixo do mínimo comemora em vez de mostrar lista vazia', () => {
    render(<PainelEstoque d={{ abaixoDoMinimo: 0, itens: [] }} />)
    expect(document.body.textContent).toMatch(/tudo acima do mínimo/i)
  })

  it('🔴 item abaixo do mínimo aparece com o nome, o que tem e o mínimo', () => {
    render(<PainelEstoque d={{ abaixoDoMinimo: 1, itens: [{ nome: 'Bobina aço galvalume', atual: 1_200, minimo: 20_000 }] }} />)
    const texto = document.body.textContent ?? ''
    expect(texto).toMatch(/Bobina aço galvalume/)
    expect(texto).toMatch(/1\.200/)
    expect(texto).toMatch(/20\.000/)
    expect(texto).not.toMatch(/tudo acima/i)
  })

  it('🔴 lista longa mostra as primeiras e conta o resto — a parede não esconde material faltando', () => {
    const itens = Array.from({ length: 9 }, (_, i) => ({ nome: `Material ${i + 1}`, atual: 0, minimo: 1000 }))
    render(<PainelEstoque d={{ abaixoDoMinimo: 9, itens }} />)
    const texto = document.body.textContent ?? ''
    expect(texto).toMatch(/Material 6/)
    expect(texto).not.toMatch(/Material 7/)
    expect(texto).toMatch(/\+3/)
  })
})
