import { describe, it, expect } from 'vitest'
import { avancoFunil, etapaMaxima, ORDEM_FUNIL, type EventoAvanco, type NegocioAvanco } from './funil-avanco'

const semEventos: EventoAvanco[] = []

describe('etapaMaxima — até onde o negócio chegou', () => {
  it('usa a etapa atual quando não há histórico', () => {
    expect(etapaMaxima({ id: 'a', etapa: 'NEGOCIACAO' }, semEventos)).toBe(4)
    expect(etapaMaxima({ id: 'a', etapa: 'LEAD' }, semEventos)).toBe(0)
  })

  it('PERDIDO: a etapa atual não diz nada, quem diz é o histórico', () => {
    // perdeu em orçamento — tem que contar como tendo chegado ao orçamento
    expect(
      etapaMaxima({ id: 'a', etapa: 'PERDIDO' }, [
        { entidade_id: 'a', para: 'BRIEFING' },
        { entidade_id: 'a', para: 'ORCAMENTO' },
      ]),
    ).toBe(3)
  })

  it('perdido sem histórico nenhum não some do relatório — fica no começo', () => {
    expect(etapaMaxima({ id: 'a', etapa: 'PERDIDO' }, semEventos)).toBe(-1)
  })

  it('voltar de etapa não reduz o alcance (já tinha chegado lá)', () => {
    expect(
      etapaMaxima({ id: 'a', etapa: 'BRIEFING' }, [
        { entidade_id: 'a', para: 'ORCAMENTO' },
        { entidade_id: 'a', para: 'BRIEFING' },
      ]),
    ).toBe(3)
  })

  it('pular etapa conta como ter passado — arrastar LEAD direto pra VENDIDO acontece', () => {
    expect(etapaMaxima({ id: 'a', etapa: 'VENDIDO' }, [{ entidade_id: 'a', para: 'VENDIDO' }])).toBe(6)
  })
})

describe('avancoFunil', () => {
  it('conta quantos chegaram em cada etapa, acumulando pra trás', () => {
    const negocios: NegocioAvanco[] = [
      { id: '1', etapa: 'LEAD' },
      { id: '2', etapa: 'BRIEFING' },
      { id: '3', etapa: 'NEGOCIACAO' },
      { id: '4', etapa: 'VENDIDO' },
    ]
    const r = avancoFunil(negocios, [])
    expect(r.etapas.map((e) => e.alcancaram)).toEqual([4, 3, 3, 2, 2, 1, 1])
  })

  it('a conversão é sempre sobre a etapa anterior', () => {
    const negocios: NegocioAvanco[] = [
      ...Array.from({ length: 10 }, (_, i) => ({ id: `l${i}`, etapa: 'LEAD' })),
      ...Array.from({ length: 5 }, (_, i) => ({ id: `a${i}`, etapa: 'BRIEFING' })),
    ]
    const r = avancoFunil(negocios, [])
    expect(r.etapas[0].conversaoPct).toBeNull() // a primeira não tem de onde converter
    expect(r.etapas[1].alcancaram).toBe(5)
    expect(r.etapas[1].conversaoPct).toBe(33.3) // 5 de 15
  })

  it('taxa de ganho é sobre quem ENTROU, não sobre quem está aberto', () => {
    const negocios: NegocioAvanco[] = [
      ...Array.from({ length: 87 }, (_, i) => ({ id: `x${i}`, etapa: 'PERDIDO' })),
      ...Array.from({ length: 13 }, (_, i) => ({ id: `g${i}`, etapa: 'VENDIDO' })),
    ]
    const r = avancoFunil(negocios, [])
    expect(r.total).toBe(100)
    expect(r.ganhos).toBe(13)
    expect(r.perdidos).toBe(87)
    expect(r.emAberto).toBe(0)
    expect(r.taxaGanhoPct).toBe(13)
  })

  it('o perdido entra na contagem das etapas por onde passou', () => {
    const negocios: NegocioAvanco[] = [{ id: '1', etapa: 'PERDIDO' }]
    const r = avancoFunil(negocios, [
      { entidade_id: '1', para: 'BRIEFING' },
      { entidade_id: '1', para: 'ORCAMENTO' },
    ])
    expect(r.etapas.map((e) => e.alcancaram)).toEqual([1, 1, 1, 1, 0, 0, 0])
    expect(r.taxaGanhoPct).toBe(0)
  })

  it('evento de OUTRO negócio não contamina', () => {
    const r = avancoFunil([{ id: '1', etapa: 'LEAD' }], [{ entidade_id: '2', para: 'VENDIDO' }])
    expect(r.etapas.map((e) => e.alcancaram)).toEqual([1, 0, 0, 0, 0, 0, 0])
  })

  it('sem negócio nenhum não quebra nem inventa 0%', () => {
    const r = avancoFunil([], [])
    expect(r.total).toBe(0)
    expect(r.taxaGanhoPct).toBe(0)
    expect(r.etapas.every((e) => e.alcancaram === 0)).toBe(true)
    expect(r.etapas[1].conversaoPct).toBeNull() // base zero = não dá pra dizer
  })

  it('as etapas saem na ordem do funil e PERDIDO não vira etapa', () => {
    const r = avancoFunil([{ id: '1', etapa: 'PERDIDO' }], [])
    expect(r.etapas.map((e) => e.etapa)).toEqual([...ORDEM_FUNIL])
    expect(r.etapas.some((e) => (e.etapa as string) === 'PERDIDO')).toBe(false)
  })

  it('reproduz o relatório que o Kaique mandou (832 entraram, 109 ganhos = 13%)', () => {
    const negocios: NegocioAvanco[] = [
      ...Array.from({ length: 109 }, (_, i) => ({ id: `g${i}`, etapa: 'VENDIDO' })),
      ...Array.from({ length: 723 }, (_, i) => ({ id: `p${i}`, etapa: 'LEAD' })),
    ]
    const r = avancoFunil(negocios, [])
    expect(r.total).toBe(832)
    expect(r.taxaGanhoPct).toBe(13.1)
  })
})
