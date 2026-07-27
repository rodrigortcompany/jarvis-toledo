import { describe, it, expect } from 'vitest'
import { agruparFolhasProducao, chaveGrupoProducao, rotuloFolha, type ItemAgrupavel } from './folha-producao'

const item = (p: Partial<ItemAgrupavel> & { produto_id: string }): ItemAgrupavel => ({
  cor_superior: null,
  cor_inferior: null,
  acabamento_forro: null,
  pintura_face: null,
  pintura_cor: null,
  isolante_tipo: null,
  isolante_espessura_mm: null,
  ...p,
})

describe('chaveGrupoProducao', () => {
  it('mesmo produto e mesma cor = mesma chave', () => {
    const a = item({ produto_id: 'trapezio40', cor_superior: 'BRANCO' })
    const b = item({ produto_id: 'trapezio40', cor_superior: 'BRANCO' })
    expect(chaveGrupoProducao(a)).toBe(chaveGrupoProducao(b))
  })

  it('caixa e espaço não criam grupo novo (BRANCO = branco = " Branco ")', () => {
    const a = item({ produto_id: 'p1', cor_superior: 'BRANCO' })
    const b = item({ produto_id: 'p1', cor_superior: ' branco ' })
    expect(chaveGrupoProducao(a)).toBe(chaveGrupoProducao(b))
  })

  it('null e string vazia são o mesmo "sem valor"', () => {
    expect(chaveGrupoProducao(item({ produto_id: 'p1', cor_superior: null }))).toBe(
      chaveGrupoProducao(item({ produto_id: 'p1', cor_superior: '  ' })),
    )
  })

  it('EPS diferente separa (Kaique: "EPS também")', () => {
    const a = item({ produto_id: 'termo', isolante_tipo: 'EPS', isolante_espessura_mm: 30 })
    const b = item({ produto_id: 'termo', isolante_tipo: 'EPS', isolante_espessura_mm: 50 })
    expect(chaveGrupoProducao(a)).not.toBe(chaveGrupoProducao(b))
  })

  it('espessura numérica e textual não duplicam grupo (30 = "30")', () => {
    const a = item({ produto_id: 'termo', isolante_espessura_mm: 30 })
    const b = item({ produto_id: 'termo', isolante_espessura_mm: '30' })
    expect(chaveGrupoProducao(a)).toBe(chaveGrupoProducao(b))
  })
})

describe('agruparFolhasProducao — casos que o Kaique deu na call', () => {
  it('"Trapézio 40 metade branco e metade preto" → 2 folhas', () => {
    const folhas = agruparFolhasProducao([
      item({ produto_id: 'trapezio40', cor_superior: 'BRANCO' }),
      item({ produto_id: 'trapezio40', cor_superior: 'PRETO' }),
    ])
    expect(folhas).toHaveLength(2)
    expect(folhas.map((f) => f.numero)).toEqual([1, 2])
    expect(folhas.every((f) => f.total === 2)).toBe(true)
  })

  it('"forro amadeirado e forro branco: dois pedidos de produção"', () => {
    const folhas = agruparFolhasProducao([
      item({ produto_id: 'forro', acabamento_forro: 'AMADEIRADO' }),
      item({ produto_id: 'forro', acabamento_forro: 'BRANCO' }),
    ])
    expect(folhas).toHaveLength(2)
  })

  it('EXCEÇÃO: só as medidas diferentes → MESMA folha', () => {
    // medidas nem entram na chave; dois itens idênticos em produção viram 1 folha
    const folhas = agruparFolhasProducao([
      item({ produto_id: 'trapezio25', cor_superior: 'BRANCO' }),
      item({ produto_id: 'trapezio25', cor_superior: 'BRANCO' }),
    ])
    expect(folhas).toHaveLength(1)
    expect(folhas[0].itens).toHaveLength(2)
  })

  it('modelos diferentes separam (cada um vai pra uma máquina)', () => {
    const folhas = agruparFolhasProducao([item({ produto_id: 'trapezio25' }), item({ produto_id: 'trapezio40' })])
    expect(folhas).toHaveLength(2)
  })

  it('o caso real do Kaique: "tinha quatro tipos de telha no pedido" → 4 folhas', () => {
    const folhas = agruparFolhasProducao([
      item({ produto_id: 'trapezio25', cor_superior: 'BRANCO' }),
      item({ produto_id: 'trapezio40', cor_superior: 'BRANCO' }),
      item({ produto_id: 'termo', isolante_espessura_mm: 30 }),
      item({ produto_id: 'forro', acabamento_forro: 'AMADEIRADO' }),
    ])
    expect(folhas).toHaveLength(4)
    expect(folhas.map((f) => `${f.numero}/${f.total}`)).toEqual(['1/4', '2/4', '3/4', '4/4'])
  })

  it('pedido de um item só = 1 folha', () => {
    const folhas = agruparFolhasProducao([item({ produto_id: 'p1' })])
    expect(folhas).toHaveLength(1)
    expect(folhas[0].total).toBe(1)
  })

  it('pedido sem itens não gera folha', () => {
    expect(agruparFolhasProducao([])).toEqual([])
  })

  it('preserva a ordem de entrada dos grupos', () => {
    const folhas = agruparFolhasProducao([
      item({ produto_id: 'zz' }),
      item({ produto_id: 'aa' }),
      item({ produto_id: 'zz' }),
    ])
    expect(folhas.map((f) => f.itens[0].produto_id)).toEqual(['zz', 'aa'])
    expect(folhas[0].itens).toHaveLength(2)
  })

  it('pintura eletrostática de cores diferentes separa', () => {
    const folhas = agruparFolhasProducao([
      item({ produto_id: 'p1', pintura_face: 'ELETROSTATICA', pintura_cor: 'LARANJA' }),
      item({ produto_id: 'p1', pintura_face: 'ELETROSTATICA', pintura_cor: 'VERDE' }),
    ])
    expect(folhas).toHaveLength(2)
  })
})

describe('rotuloFolha', () => {
  it('mostra 1/4 quando há mais de uma folha', () => {
    expect(rotuloFolha(1, 4)).toBe('1/4')
    expect(rotuloFolha(4, 4)).toBe('4/4')
  })

  it('folha única não ganha rótulo (não há o que confundir)', () => {
    expect(rotuloFolha(1, 1)).toBeNull()
  })
})
