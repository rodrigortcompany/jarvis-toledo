import { describe, it, expect } from 'vitest'
import { agregarProducao, type LinhasProducao } from '@/domain/producao-agregada'
import { intervaloPeriodo } from '@/domain/dashboard'

// Setembro de 2026: [2026-09-01, 2026-10-01).
const SETEMBRO = intervaloPeriodo('mes_atual', '2026-09-13')

const LINHAS: LinhasProducao = {
  ops: [{ status: 'EM_PRODUCAO' }, { status: 'EM_PRODUCAO' }, { status: 'PENDENTE' }, { status: 'FINALIZADO' }],
  maquinas: [
    { nome: 'TM40/980', status_operacional: 'PARADA', status_motivo: 'Troca de rolo' },
    { nome: 'Perfiladeira 2', status_operacional: 'OPERANDO', status_motivo: null },
    { nome: 'Dobradeira', status_operacional: 'MANUTENCAO', status_motivo: null },
  ],
  opItens: [
    { op: { status: 'FINALIZADO', finalizado_ts: '2026-09-10T12:00:00-03:00' }, item: { area_m2: '100.5' } },
    { op: { status: 'FINALIZADO', finalizado_ts: '2026-09-12T08:00:00-03:00' }, item: { area_m2: 20 } },
    // Fora do mês: finalizada em agosto.
    { op: { status: 'FINALIZADO', finalizado_ts: '2026-08-31T23:00:00-03:00' }, item: { area_m2: 999 } },
    // Ainda em produção: não é metragem produzida.
    { op: { status: 'EM_PRODUCAO', finalizado_ts: null }, item: { area_m2: 500 } },
    // Item órfão (OP apagada).
    { op: null, item: { area_m2: 77 } },
  ],
}

describe('agregarProducao — a conta única de produção (dashboard, home e parede)', () => {
  it('conta as ordens por status', () => {
    expect(agregarProducao(LINHAS, SETEMBRO).ops).toEqual({ pendente: 1, em_producao: 2, finalizado: 1 })
  })

  it('m² é só de ordem FINALIZADA dentro do período', () => {
    expect(agregarProducao(LINHAS, SETEMBRO).producaoM2).toBe(120.5)
  })

  it('máquina fora é toda a que não está OPERANDO, com nome e motivo', () => {
    expect(agregarProducao(LINHAS, SETEMBRO).maquinas).toEqual({
      operando: 1,
      fora: 2,
      lista: [
        { nome: 'TM40/980', status: 'PARADA', motivo: 'Troca de rolo' },
        { nome: 'Dobradeira', status: 'MANUTENCAO', motivo: null },
      ],
    })
  })

  it('listas vazias dão zero — é o comportamento que as telas logadas mantêm quando a leitura falha', () => {
    expect(agregarProducao({ ops: [], maquinas: [], opItens: [] }, SETEMBRO)).toEqual({
      ops: { pendente: 0, em_producao: 0, finalizado: 0 },
      producaoM2: 0,
      maquinas: { operando: 0, fora: 0, lista: [] },
    })
  })
})
