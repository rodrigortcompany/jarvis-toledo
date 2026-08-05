import { describe, it, expect } from 'vitest'
import { baseNaTabela, comNfDe, tabelaDe, tabelaDoFormulario, temPrecoNaTabela } from './tabela-preco'
import { precoDoItem } from './precificacao'

// Valores REAIS de docs/dados/precificacao_itens.csv (planilha do Kaique).
// TELHA SIMPLES,TM25/1020,,"Natural 0,40",…,22.9617,1.8,43.4,27.4754,1.4,38.47,1.3,35.72
const SIMPLES_NATURAL = { preco_cheio_base: 43.4, preco_piso_base: 38.47 }
// TELHA SEMI TERMO,TM25/1020,30,"Natural 0,40",…,32.6465,2,68.56,40.0977,1.5,60.15,1.4,56.14
const SEMI_TERMO = { preco_cheio_base: 68.56, preco_piso_base: 60.15 }
// TELHA TERMOPIR TM40/1100: existe SÓ com nota nas 455 linhas da matriz.
const TERMOPIR = { preco_cheio_base: 150.39, preco_piso_base: null }

describe('as duas tabelas da planilha', () => {
  it('COM PAPEL é o valor MAIOR (coluna preco_nf da planilha)', () => {
    expect(baseNaTabela(SIMPLES_NATURAL, 'COM_NF')?.preco_cheio_base).toBe(43.4)
  })

  it('SEM PAPEL é o valor MENOR (coluna preco_sem_nf da planilha)', () => {
    expect(baseNaTabela(SIMPLES_NATURAL, 'SEM_NF')?.preco_cheio_base).toBe(38.47)
  })

  it('sem papel é sempre mais barato que com papel', () => {
    for (const linha of [SIMPLES_NATURAL, SEMI_TERMO]) {
      const com = baseNaTabela(linha, 'COM_NF')!.preco_cheio_base
      const sem = baseNaTabela(linha, 'SEM_NF')!.preco_cheio_base
      expect(sem).toBeLessThan(com)
    }
  })
})

describe('o mínimo de cada tabela', () => {
  it('COM PAPEL mantém o valor sem nota como mínimo — comportamento que já estava no ar', () => {
    expect(baseNaTabela(SEMI_TERMO, 'COM_NF')).toEqual({ preco_cheio_base: 68.56, preco_piso_base: 60.15 })
  })

  it('SEM PAPEL não tem degrau abaixo: o mínimo é o próprio preço', () => {
    const b = baseNaTabela(SEMI_TERMO, 'SEM_NF')!
    expect(b.preco_cheio_base).toBe(60.15)
    expect(b.preco_piso_base).toBe(60.15)
  })

  it('desconto no SEM PAPEL cai abaixo do mínimo — vai para aprovação, não passa calado', () => {
    const b = baseNaTabela(SEMI_TERMO, 'SEM_NF')!
    const p = precoDoItem(b, 200)
    expect(p.descontoMaximoPct).toBe(0)
    // Qualquer centavo abaixo já é estouro de piso: quem decide é o Kaique.
    expect(p.piso).toBe(60.15)
  })
})

describe('produto que só existe com nota (TERMOPIR TM40/1100)', () => {
  it('não inventa preço sem papel — devolve null', () => {
    expect(baseNaTabela(TERMOPIR, 'SEM_NF')).toBeNull()
    expect(temPrecoNaTabela(TERMOPIR, 'SEM_NF')).toBe(false)
  })

  it('com papel continua funcionando normalmente, sem mínimo', () => {
    expect(baseNaTabela(TERMOPIR, 'COM_NF')).toEqual({ preco_cheio_base: 150.39, preco_piso_base: null })
  })
})

describe('a faixa de metragem vale nas duas tabelas', () => {
  it('abaixo de 50 m encarece 30% também no sem papel', () => {
    const sem = precoDoItem(baseNaTabela(SIMPLES_NATURAL, 'SEM_NF')!, 20)
    expect(sem.cheio).toBe(50.01) // 38,47 × 1,30
    const com = precoDoItem(baseNaTabela(SIMPLES_NATURAL, 'COM_NF')!, 20)
    expect(com.cheio).toBe(56.42) // 43,40 × 1,30 — o número que já saía antes
  })
})

describe('conversão com o banco e com o formulário', () => {
  it('com_nf true/null é COM PAPEL; false é SEM PAPEL', () => {
    expect(tabelaDe(true)).toBe('COM_NF')
    expect(tabelaDe(null)).toBe('COM_NF')
    expect(tabelaDe(undefined)).toBe('COM_NF')
    expect(tabelaDe(false)).toBe('SEM_NF')
  })

  it('a volta para o banco é fiel', () => {
    expect(comNfDe('COM_NF')).toBe(true)
    expect(comNfDe('SEM_NF')).toBe(false)
  })

  it('formulário: só a palavra exata vira SEM PAPEL — lixo cai no padrão com nota', () => {
    expect(tabelaDoFormulario('SEM_NF')).toBe('SEM_NF')
    expect(tabelaDoFormulario('sem_nf')).toBe('SEM_NF')
    expect(tabelaDoFormulario('')).toBe('COM_NF')
    expect(tabelaDoFormulario(null)).toBe('COM_NF')
    expect(tabelaDoFormulario('banana')).toBe('COM_NF')
  })
})

describe('trocar a tabela reprecifica o que JÁ ESTÁ salvo', () => {
  /**
   * PEDIDO (Rodrigo, 05/08/2026): "quero que mude o valor mesmo se já tiver
   * itens salvos lá, pra agilizar a vida da vendedora."
   *
   * Cenário real do orçamento ORC 10002/26 — Telha Semi Termo 30 mm,
   * Natural 0,40, TM25/1020, 50 m (faixa 50–100, fator 1,15):
   *   planilha "Com NF" ... 68,56  →  78,84/m  →  R$ 3.942,00
   *   planilha "sem NF" ... 60,15  →  69,17/m  →  R$ 3.458,50
   *
   * A vendedora não refaz nada: troca o check e o valor desce.
   */
  const LINHA = { preco_cheio_base: 68.56, preco_piso_base: 60.15 }
  const METROS = 50

  function precoDoMetro(tabela: 'COM_NF' | 'SEM_NF'): number {
    const base = baseNaTabela(LINHA, tabela)!
    return precoDoItem(base, METROS).cheio
  }

  it('C/ Papel usa a coluna com NF', () => {
    expect(precoDoMetro('COM_NF')).toBe(78.84)
    expect(Math.round(METROS * precoDoMetro('COM_NF') * 100) / 100).toBe(3942)
  })

  it('S/ Papel usa a coluna sem NF — mesmo item, mesmo metro', () => {
    expect(precoDoMetro('SEM_NF')).toBe(69.17)
    expect(Math.round(METROS * precoDoMetro('SEM_NF') * 100) / 100).toBe(3458.5)
  })

  it('a diferença é real e vem da planilha, não de um desconto inventado', () => {
    const dif = Math.round((METROS * precoDoMetro('COM_NF') - METROS * precoDoMetro('SEM_NF')) * 100) / 100
    expect(dif).toBe(483.5)
  })

  it('a faixa de metragem continua valendo dentro de cada tabela', () => {
    // 30 m cai na faixa de menor volume (fator 1,3) nas DUAS tabelas.
    const c = precoDoItem(baseNaTabela(LINHA, 'COM_NF')!, 30)
    const s = precoDoItem(baseNaTabela(LINHA, 'SEM_NF')!, 30)
    expect(c.faixa).toBe('ABAIXO_50')
    expect(s.faixa).toBe('ABAIXO_50')
    expect(s.cheio).toBeLessThan(c.cheio)
  })
})
