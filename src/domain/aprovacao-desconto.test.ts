import { describe, it, expect } from 'vitest'
import { podeLiberarProducao } from './fechamento-venda'
import {
  bloqueiaLiberacao,
  decidirAprovacao,
  motivoDosEstouros,
  podeAprovarDesconto,
  rotuloAprovacao,
  type EstouroPreco,
} from './aprovacao-desconto'

const ALCADA: EstouroPreco = { item: 'Telha Trapézio 25', tipo: 'ALCADA', desconto_pct: 12, teto_pct: 5 }
const PISO: EstouroPreco = { item: 'Telha TR100', tipo: 'PISO', desconto_pct: 8, preco_praticado: 38, piso: 42 }

describe('podeAprovarDesconto — Kaique e Jefferson', () => {
  it('admin sempre pode', () => {
    expect(podeAprovarDesconto({ papel: 'admin' })).toBe(true)
  })

  it('quem tem a flag pode, mesmo sem ser admin', () => {
    // É assim que o Jefferson entra sem migration nova.
    expect(podeAprovarDesconto({ papel: 'financeiro', aprova_desconto: true })).toBe(true)
  })

  it('vendedora não aprova', () => {
    expect(podeAprovarDesconto({ papel: 'vendedor' })).toBe(false)
    expect(podeAprovarDesconto({ papel: 'vendedor', aprova_desconto: false })).toBe(false)
  })
})

describe('decidirAprovacao', () => {
  it('sem estouro, nada a aprovar', () => {
    expect(decidirAprovacao([], false)).toEqual({ estado: 'NAO_REQUER' })
  })

  it('vendedora estourando a alçada gera PENDENTE', () => {
    const d = decidirAprovacao([ALCADA], false)
    expect(d.estado).toBe('PENDENTE')
    if (d.estado === 'PENDENTE') {
      expect(d.desconto_pct).toBe(12)
      expect(d.teto_pct).toBe(5)
      expect(d.motivo).toContain('Telha Trapézio 25')
    }
  })

  it('preço abaixo do mínimo também vai à mesa (gatilho de PISO)', () => {
    const d = decidirAprovacao([PISO], false)
    expect(d.estado).toBe('PENDENTE')
    if (d.estado === 'PENDENTE') expect(d.motivo).toMatch(/abaixo do mínimo/)
  })

  it('quem pode aprovar já salva APROVADO — não se auto-espera', () => {
    const d = decidirAprovacao([ALCADA, PISO], true)
    expect(d.estado).toBe('APROVADO')
  })

  it('com vários itens, representa o pedido pelo MAIOR desconto e MENOR teto', () => {
    // É o número que a gestão olha para decidir; o menor teto é o mais apertado
    // que foi furado.
    const d = decidirAprovacao([ALCADA, { ...ALCADA, item: 'Outra', desconto_pct: 20, teto_pct: 3 }], false)
    if (d.estado !== 'PENDENTE') throw new Error('esperava PENDENTE')
    expect(d.desconto_pct).toBe(20)
    expect(d.teto_pct).toBe(3)
  })

  it('estouro só de PISO não inventa teto', () => {
    const d = decidirAprovacao([PISO], false)
    if (d.estado !== 'PENDENTE') throw new Error('esperava PENDENTE')
    expect(d.teto_pct).toBeNull()
  })
})

describe('bloqueiaLiberacao — o que trava é virar pedido', () => {
  it('PENDENTE trava', () => {
    expect(bloqueiaLiberacao('PENDENTE')).toBe(true)
  })

  it('aprovado, recusado, não requer e nulo não travam', () => {
    // RECUSADO não trava de propósito: recusar o desconto não é recusar a venda.
    // Se travasse, um "não" deixaria o orçamento em limbo permanente.
    expect(bloqueiaLiberacao('APROVADO')).toBe(false)
    expect(bloqueiaLiberacao('RECUSADO')).toBe(false)
    expect(bloqueiaLiberacao('NAO_REQUER')).toBe(false)
    expect(bloqueiaLiberacao(null)).toBe(false)
    expect(bloqueiaLiberacao(undefined)).toBe(false)
  })
})

describe('mensagens', () => {
  it('junta os estouros numa frase só', () => {
    const txt = motivoDosEstouros([ALCADA, PISO])
    expect(txt).toContain('12% de desconto (alçada 5%)')
    expect(txt).toContain('R$ 38,00/m abaixo do mínimo de R$ 42,00/m')
  })

  it('rótulo de estado só existe quando há estado', () => {
    expect(rotuloAprovacao('PENDENTE')).toBe('Desconto aguardando aprovação')
    expect(rotuloAprovacao('NAO_REQUER')).toBeNull()
    expect(rotuloAprovacao(null)).toBeNull()
  })
})

/**
 * 🔴 VENDEDORA NÃO APROVA O PRÓPRIO DESCONTO, NEM COM A FLAG MARCADA.
 *
 * Auditoria de segurança de 17/08/2026, a pedido do Rodrigo ("não pode vazar
 * NADA"). `podeAprovarDesconto` aceitava `vendedor` desde que a flag
 * `aprova_desconto` estivesse ligada — e não conferia se o desconto era o que
 * ela mesma pediu. Uma vendedora com a flag furava a própria alçada, que é o
 * mecanismo inteiro de proteção da margem, e ainda destravava a liberação
 * (`bloqueiaLiberacao` para de barrar depois do APROVADO).
 *
 * ⚠️ Não era explorável no dia: nenhuma tela e nenhuma action escrevem essa
 * flag — ela só entra por SQL direto. Mas isso é exatamente o que a função
 * irmã, `podeLiberarProducao`, já recusava a aceitar como defesa:
 *
 *   "Sem esta linha, a proteção seria só a flag estar desmarcada hoje: um
 *    clique bem-intencionado na tela de permissões abriria o buraco, e ninguém
 *    ligaria uma coisa à outra. Segurança por configuração ausente não é
 *    segurança."
 *
 * O argumento vale igual aqui. Aprovar o próprio desconto é o vendedor
 * conferindo o próprio limite.
 */
describe('vendedora não aprova desconto', () => {
  it('nem com a flag ligada', () => {
    expect(podeAprovarDesconto({ papel: 'vendedor', aprova_desconto: true })).toBe(false)
  })

  it('e obviamente não sem a flag', () => {
    expect(podeAprovarDesconto({ papel: 'vendedor', aprova_desconto: false })).toBe(false)
  })

  it('admin continua aprovando', () => {
    expect(podeAprovarDesconto({ papel: 'admin' })).toBe(true)
  })

  it('quem tem a flag e NÃO é vendedora continua aprovando', () => {
    // O caso de uso real: o Kaique, ou alguém do financeiro, com a flag ligada.
    expect(podeAprovarDesconto({ papel: 'financeiro', aprova_desconto: true })).toBe(true)
    expect(podeAprovarDesconto({ papel: 'pcp', aprova_desconto: true })).toBe(true)
  })

  it('a mesma trava das duas funções irmãs — desconto e liberação', () => {
    // Se um dia alguém afrouxar uma das duas, esta linha mostra a assimetria.
    expect(podeAprovarDesconto({ papel: 'vendedor', aprova_desconto: true })).toBe(
      podeLiberarProducao({ papel: 'vendedor', libera_producao: true }),
    )
  })
})
