import { describe, it, expect } from 'vitest'
import {
  arvorePlanoContas,
  contasLancaveis,
  somarPorConta,
  somarPorGrupo,
  mapaContaGrupo,
  rotuloGrupo,
  sinalGrupo,
  type ContaPlano,
} from './plano-contas'

const conta = (o: Partial<ContaPlano> & Pick<ContaPlano, 'id' | 'nome' | 'grupo'>): ContaPlano => ({
  codigo: null,
  parent_id: null,
  tipo: 'ANALITICA',
  ordem: 0,
  ativo: true,
  ...o,
})

describe('plano-contas — árvore', () => {
  it('aninha filhos sob os pais e ordena por (ordem, nome)', () => {
    const contas = [
      conta({ id: 'c2', nome: 'Aço', grupo: 'CMV', parent_id: 'p', ordem: 2 }),
      conta({ id: 'c1', nome: 'Filme', grupo: 'CMV', parent_id: 'p', ordem: 1 }),
      conta({ id: 'p', nome: 'CMV', grupo: 'CMV', tipo: 'SINTETICA', ordem: 1 }),
    ]
    const arvore = arvorePlanoContas(contas)
    expect(arvore).toHaveLength(1)
    expect(arvore[0].id).toBe('p')
    expect(arvore[0].filhos.map((f) => f.id)).toEqual(['c1', 'c2'])
  })
  it('conta órfã (parent inexistente) vira raiz', () => {
    const arvore = arvorePlanoContas([conta({ id: 'x', nome: 'Solta', grupo: 'RECEITA', parent_id: 'zzz' })])
    expect(arvore.map((n) => n.id)).toEqual(['x'])
  })
  it('contasLancaveis = só analíticas ativas', () => {
    const contas = [
      conta({ id: 'p', nome: 'Pai', grupo: 'CMV', tipo: 'SINTETICA' }),
      conta({ id: 'a', nome: 'Ativa', grupo: 'CMV' }),
      conta({ id: 'i', nome: 'Inativa', grupo: 'CMV', ativo: false }),
    ]
    expect(contasLancaveis(contas).map((c) => c.id)).toEqual(['a'])
  })
})

describe('plano-contas — agregadores', () => {
  const contas = [
    conta({ id: 'r', nome: 'Venda', grupo: 'RECEITA' }),
    conta({ id: 'aco', nome: 'Aço', grupo: 'CMV' }),
    conta({ id: 'luz', nome: 'Energia', grupo: 'DESP_OPERACIONAL' }),
  ]
  it('somarPorConta agrupa por conta e ignora sem conta', () => {
    const m = somarPorConta([
      { conta_id: 'aco', valor: 100 },
      { conta_id: 'aco', valor: 50 },
      { conta_id: null, valor: 999 },
    ])
    expect(m.get('aco')).toBe(150)
    expect(m.has('null')).toBe(false)
  })
  it('somarPorGrupo consolida por grupo do DRE', () => {
    const g = somarPorGrupo(
      [
        { conta_id: 'r', valor: 1000 },
        { conta_id: 'aco', valor: 300 },
        { conta_id: 'luz', valor: 120 },
        { conta_id: 'luz', valor: 80 },
      ],
      mapaContaGrupo(contas),
    )
    expect(g.RECEITA).toBe(1000)
    expect(g.CMV).toBe(300)
    expect(g.DESP_OPERACIONAL).toBe(200)
    expect(g.DESP_FINANCEIRA).toBe(0)
  })
  it('rótulo e sinal dos grupos', () => {
    expect(rotuloGrupo('CMV')).toBe('Custo dos Produtos Vendidos')
    expect(sinalGrupo('RECEITA')).toBe(1)
    expect(sinalGrupo('CMV')).toBe(-1)
  })
})
