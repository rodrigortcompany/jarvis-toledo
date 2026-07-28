import { describe, it, expect } from 'vitest'
import { blocosNecessarios, casaMaterial, montarPlanoInterno, type ConsumoDeOP } from './producao-interna'

const c = (modelo: string, material_id: string, material: string, qtd: number): ConsumoDeOP => ({
  modelo,
  material_id,
  material,
  qtd,
})

describe('montarPlanoInterno — o relatório que hoje é feito na mão', () => {
  it('caso do Kaique: precisa 2.600, tem 1.000 em estoque → faltam 1.600', () => {
    const p = montarPlanoInterno([c('Trapézio 40', 'eps30', 'EPS 30 mm', 2600)], [{ material_id: 'eps30', saldo: 1000 }])
    expect(p.linhas[0]).toMatchObject({ necessario: 2600, em_estoque: 1000, falta: 1600, sobra: 0 })
  })

  it('estoque que cobre vira SOBRA, e falta zero (não precisa cortar)', () => {
    const p = montarPlanoInterno([c('Trapézio 40', 'eps30', 'EPS 30 mm', 800)], [{ material_id: 'eps30', saldo: 1000 }])
    expect(p.linhas[0]).toMatchObject({ falta: 0, sobra: 200 })
  })

  it('soma o mesmo material vindo de OPs diferentes', () => {
    const p = montarPlanoInterno(
      [c('Trapézio 25', 'eps30', 'EPS 30 mm', 500), c('Trapézio 40', 'eps30', 'EPS 30 mm', 300)],
      [],
    )
    expect(p.linhas[0].necessario).toBe(800)
  })

  it('separa EPS 30 de EPS 50 — são compras diferentes', () => {
    const p = montarPlanoInterno(
      [c('Trapézio 40', 'eps30', 'EPS 30 mm', 600), c('Trapézio 40', 'eps50', 'EPS 50 mm', 400)],
      [{ material_id: 'eps30', saldo: 100 }],
    )
    expect(p.linhas.map((l) => [l.material, l.falta])).toEqual([
      ['EPS 30 mm', 500],
      ['EPS 50 mm', 400],
    ])
  })

  it('material sem saldo cadastrado conta como estoque zero', () => {
    const p = montarPlanoInterno([c('X', 'novo', 'EPS novo', 100)], [])
    expect(p.linhas[0]).toMatchObject({ em_estoque: 0, falta: 100 })
  })

  it('ordena por quem falta mais — é a fila de compra', () => {
    const p = montarPlanoInterno(
      [c('A', 'm1', 'Pouco', 10), c('B', 'm2', 'Muito', 900)],
      [],
    )
    expect(p.linhas.map((l) => l.material)).toEqual(['Muito', 'Pouco'])
  })

  it('totais consolidados', () => {
    const p = montarPlanoInterno(
      [c('A', 'm1', 'EPS 30', 1000), c('B', 'm2', 'EPS 50', 500)],
      [{ material_id: 'm1', saldo: 400 }],
    )
    expect(p.totalNecessario).toBe(1500)
    expect(p.totalFalta).toBe(1100)
  })

  it('quantidade inválida ou negativa é ignorada, não corrompe o total', () => {
    const p = montarPlanoInterno(
      [c('A', 'm1', 'EPS', 100), c('A', 'm1', 'EPS', -50), c('A', 'm1', 'EPS', NaN)],
      [],
    )
    expect(p.linhas[0].necessario).toBe(100)
  })

  it('sem consumo nenhum devolve plano vazio, não quebra', () => {
    expect(montarPlanoInterno([], [])).toMatchObject({ linhas: [], grupos: [], totalNecessario: 0, totalFalta: 0 })
  })
})

describe('agrupamento por MODELO — a restrição de setup da máquina', () => {
  it('agrupa por modelo, não por pedido (evita as 40 min de regulagem)', () => {
    const p = montarPlanoInterno(
      [
        c('Trapézio 40', 'eps30', 'EPS 30', 300),
        c('Trapézio 25', 'eps30', 'EPS 30', 200),
        c('Trapézio 40', 'eps30', 'EPS 30', 100),
      ],
      [],
    )
    expect(p.grupos).toHaveLength(2)
    const t40 = p.grupos.find((g) => g.modelo === 'Trapézio 40')!
    expect(t40.itens[0].qtd).toBe(400) // 300 + 100 no MESMO setup
  })

  it('maior volume primeiro — começa pelo setup que rende mais', () => {
    const p = montarPlanoInterno(
      [c('Pequeno', 'm1', 'EPS', 50), c('Grande', 'm1', 'EPS', 900)],
      [],
    )
    expect(p.grupos.map((g) => g.modelo)).toEqual(['Grande', 'Pequeno'])
  })

  it('um modelo com dois materiais lista os dois no mesmo grupo', () => {
    const p = montarPlanoInterno(
      [c('Termo', 'eps30', 'EPS 30', 100), c('Termo', 'cola', 'Cola', 20)],
      [],
    )
    expect(p.grupos).toHaveLength(1)
    expect(p.grupos[0].total).toBe(120)
    expect(p.grupos[0].itens.map((i) => i.material)).toEqual(['EPS 30', 'Cola'])
  })
})

describe('blocosNecessarios', () => {
  it('arredonda para cima: meio bloco não se compra', () => {
    expect(blocosNecessarios(1600, 100)).toBe(16)
    expect(blocosNecessarios(1601, 100)).toBe(17)
  })

  it('nada faltando = nenhum bloco', () => {
    expect(blocosNecessarios(0, 100)).toBe(0)
    expect(blocosNecessarios(-5, 100)).toBe(0)
  })

  it('sem rendimento cadastrado devolve null — não inventa número', () => {
    expect(blocosNecessarios(1600, 0)).toBeNull()
    expect(blocosNecessarios(1600, NaN)).toBeNull()
  })
})

describe('casaMaterial — o jeito que a pessoa fala × o nome cadastrado', () => {
  const nome = 'EPS (isopor) Trapézio de 30'

  it('"EPS 30" acha "EPS (isopor) Trapézio de 30" — o caso que quebrou no teste real', () => {
    expect(casaMaterial(nome, 'EPS 30')).toBe(true)
  })

  it('a ordem das palavras não importa', () => {
    expect(casaMaterial(nome, '30 eps')).toBe(true)
  })

  it('ignora acento, caixa e parêntese', () => {
    expect(casaMaterial(nome, 'trapezio')).toBe(true)
    expect(casaMaterial(nome, 'ISOPOR')).toBe(true)
    expect(casaMaterial(nome, '(isopor)')).toBe(true)
  })

  it('não confunde 30 com 50 — são compras diferentes', () => {
    expect(casaMaterial(nome, 'EPS 50')).toBe(false)
    expect(casaMaterial('EPS (isopor) Trapézio de 50', 'EPS 30')).toBe(false)
  })

  it('não confunde Trapézio com Bandeja', () => {
    expect(casaMaterial(nome, 'bandeja 30')).toBe(false)
    expect(casaMaterial('EPS (isopor) Bandeja de 30', 'bandeja 30')).toBe(true)
  })

  it('busca vazia casa com tudo (sem filtro)', () => {
    expect(casaMaterial(nome, '')).toBe(true)
    expect(casaMaterial(nome, '   ')).toBe(true)
  })

  it('palavra que não existe derruba o casamento', () => {
    expect(casaMaterial(nome, 'EPS 30 vermelho')).toBe(false)
  })
})
