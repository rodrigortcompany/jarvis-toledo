import { describe, it, expect } from 'vitest'
import {
  podeMoverEtapa,
  temperatura,
  diasParado,
  normalizarTelefone,
  statusTarefa,
  contarTarefasAbertas,
  agruparFunil,
  rotuloEtapa,
  rotuloMotivo,
  COLUNAS_FUNIL,
  type CardNegocio,
} from './crm'

describe('funil — transições', () => {
  it('ir para VENDIDO exige confirmação (duplo check)', () => {
    const r = podeMoverEtapa('NEGOCIACAO', 'VENDIDO', false)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.exigeConfirmacao).toBe(true)
  })

  it('ir para PERDIDO exige motivo', () => {
    const r = podeMoverEtapa('ATENDIMENTO', 'PERDIDO', false)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.exigeMotivo).toBe(true)
  })

  it('venda que já virou pedido não volta o funil', () => {
    expect(podeMoverEtapa('VENDIDO', 'NEGOCIACAO', true).ok).toBe(false)
  })

  it('avanço/recuo livre entre etapas ativas', () => {
    expect(podeMoverEtapa('LEAD', 'ATENDIMENTO', false).ok).toBe(true)
    expect(podeMoverEtapa('NEGOCIACAO', 'LEAD', false).ok).toBe(true)
  })

  it('mesma etapa não move', () => {
    expect(podeMoverEtapa('LEAD', 'LEAD', false).ok).toBe(false)
  })
})

describe('idade / esfriamento', () => {
  it('dias parado desde a última atividade', () => {
    expect(diasParado('2026-07-15T10:00:00Z', '2026-07-20')).toBe(5)
  })
  it('>5 dias parado = FRIO; >2 = MORNO; recente = NOVO', () => {
    expect(temperatura('2026-07-10T00:00:00Z', '2026-07-20', 'LEAD')).toBe('FRIO')
    expect(temperatura('2026-07-17T00:00:00Z', '2026-07-20', 'LEAD')).toBe('MORNO')
    expect(temperatura('2026-07-19T00:00:00Z', '2026-07-20', 'LEAD')).toBe('NOVO')
  })
  it('vendido/perdido não esfria', () => {
    expect(temperatura('2026-06-01T00:00:00Z', '2026-07-20', 'VENDIDO')).toBeNull()
    expect(temperatura('2026-06-01T00:00:00Z', '2026-07-20', 'PERDIDO')).toBeNull()
  })
})

describe('dedupe de carteira (telefone)', () => {
  it('normaliza para dígitos e tira DDI 55', () => {
    expect(normalizarTelefone('(34) 99911-0001')).toBe('34999110001')
    expect(normalizarTelefone('55 34 99911-0001')).toBe('34999110001')
  })
  it('vazio vira string vazia', () => {
    expect(normalizarTelefone(null)).toBe('')
  })
})

describe('tarefas — fila do dia', () => {
  it('classifica hoje / atrasada / futura', () => {
    expect(statusTarefa('2026-07-20', '2026-07-20')).toBe('HOJE')
    expect(statusTarefa('2026-07-18', '2026-07-20')).toBe('ATRASADA')
    expect(statusTarefa('2026-07-25', '2026-07-20')).toBe('FUTURA')
    expect(statusTarefa(null, '2026-07-20')).toBeNull()
  })
  it('conta abertas de hoje + atrasadas, ignora concluídas', () => {
    const r = contarTarefasAbertas(
      [
        { data_tarefa: '2026-07-20', concluida: false },
        { data_tarefa: '2026-07-18', concluida: false },
        { data_tarefa: '2026-07-18', concluida: true },
        { data_tarefa: '2026-07-25', concluida: false },
        { data_tarefa: null, concluida: false },
      ],
      '2026-07-20',
    )
    expect(r).toEqual({ hoje: 1, atrasadas: 1 })
  })
})

describe('agrupamento do funil', () => {
  const cards: CardNegocio[] = [
    { id: 'a', etapa: 'LEAD', cliente: 'A', telefone: null, cidade: null, vendedor: 'Maria', origem: null, valorEstimado: 1000, atualizadoISO: '2026-07-19T00:00:00Z', temPedido: false },
    { id: 'b', etapa: 'LEAD', cliente: 'B', telefone: null, cidade: null, vendedor: 'Maria', origem: null, valorEstimado: 500, atualizadoISO: '2026-07-10T00:00:00Z', temPedido: false },
    { id: 'c', etapa: 'VENDIDO', cliente: 'C', telefone: null, cidade: null, vendedor: 'Ana', origem: null, valorEstimado: 3000, atualizadoISO: '2026-07-20T00:00:00Z', temPedido: true },
  ]
  it('agrupa por etapa com totais e ordena mais parado no topo', () => {
    const colunas = agruparFunil(cards, '2026-07-20')
    expect(colunas.length).toBe(COLUNAS_FUNIL.length)
    const lead = colunas.find((c) => c.etapa === 'LEAD')!
    expect(lead.n).toBe(2)
    expect(lead.valor).toBe(1500)
    expect(lead.cards[0].id).toBe('b') // mais parado primeiro
    const vendido = colunas.find((c) => c.etapa === 'VENDIDO')!
    expect(vendido.valor).toBe(3000)
  })
})

describe('rótulos', () => {
  it('etapa e motivo', () => {
    expect(rotuloEtapa('NEGOCIACAO')).toBe('Negociação')
    expect(rotuloMotivo('CONCORRENTE')).toBe('Foi pro concorrente')
    expect(rotuloMotivo(null)).toBe('—')
  })
})
