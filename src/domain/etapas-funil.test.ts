import { describe, it, expect } from 'vitest'
import {
  chaveDoRotulo,
  colunasDoBoard,
  etapasAbertasDoFunil,
  etapasAtivas,
  moverEtapa,
  podeDesativar,
  validarNovaEtapa,
  type EtapaConfig,
} from './etapas-funil'

const e = (chave: string, ordem: number, extra: Partial<EtapaConfig> = {}): EtapaConfig => ({
  chave,
  rotulo: chave,
  cor: 'cinza',
  ordem,
  ativo: true,
  sistema: false,
  no_board: true,
  ...extra,
})

const PADRAO: EtapaConfig[] = [
  e('LEAD', 10),
  e('PROSPECTANDO', 20),
  e('ORCAMENTO', 30),
  e('VENDIDO', 40, { sistema: true }),
  e('PERDIDO', 50, { sistema: true, no_board: false }),
]

describe('ordem e board', () => {
  it('ativas saem na ordem configurada', () => {
    const fora = [e('B', 20), e('A', 10)]
    expect(etapasAtivas(fora).map((x) => x.chave)).toEqual(['A', 'B'])
  })

  it('desativada some da lista', () => {
    expect(etapasAtivas([...PADRAO, e('MORTA', 60, { ativo: false })]).some((x) => x.chave === 'MORTA')).toBe(false)
  })

  it('board não mostra a terminal (PERDIDO)', () => {
    expect(colunasDoBoard(PADRAO).map((x) => x.chave)).toEqual(['LEAD', 'PROSPECTANDO', 'ORCAMENTO', 'VENDIDO'])
  })
})

describe('moverEtapa', () => {
  it('sobe uma posição e renumera de 10 em 10', () => {
    const r = moverEtapa(PADRAO, 'ORCAMENTO', 'cima')
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.ordens.map((o) => o.chave)).toEqual(['LEAD', 'ORCAMENTO', 'PROSPECTANDO', 'VENDIDO', 'PERDIDO'])
      expect(r.ordens.map((o) => o.ordem)).toEqual([10, 20, 30, 40, 50])
    }
  })

  it('desce uma posição', () => {
    const r = moverEtapa(PADRAO, 'LEAD', 'baixo')
    if (!r.ok) throw new Error('esperava ok')
    expect(r.ordens.slice(0, 2).map((o) => o.chave)).toEqual(['PROSPECTANDO', 'LEAD'])
  })

  it('no limite não move', () => {
    expect(moverEtapa(PADRAO, 'LEAD', 'cima').ok).toBe(false)
    expect(moverEtapa(PADRAO, 'PERDIDO', 'baixo').ok).toBe(false)
  })

  it('renumerar conserta ordens duplicadas em vez de propagar o empate', () => {
    const empatadas = [e('A', 10), e('B', 10), e('C', 10)]
    const r = moverEtapa(empatadas, 'C', 'cima')
    if (!r.ok) throw new Error('esperava ok')
    expect(new Set(r.ordens.map((o) => o.ordem)).size).toBe(3)
  })
})

describe('podeDesativar — as travas do "pra não dar merda"', () => {
  it('etapa de sistema NUNCA sai', () => {
    // VENDIDO dispara a geração do orçamento; PERDIDO exige motivo. Apagar não
    // some com uma coluna: faz o funil parar de fechar venda.
    const r = podeDesativar(PADRAO, 'VENDIDO', 0, null)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.erro).toMatch(/sistema/i)
    expect(podeDesativar(PADRAO, 'PERDIDO', 0, null).ok).toBe(false)
  })

  it('etapa VAZIA sai sem destino', () => {
    const r = podeDesativar(PADRAO, 'PROSPECTANDO', 0, null)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.precisaMover).toBe(false)
  })

  it('etapa COM LEAD exige destino — senão os cards somem do board e ficam vivos no banco', () => {
    const r = podeDesativar(PADRAO, 'PROSPECTANDO', 4, null)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.erro).toMatch(/4 negócio/)
  })

  it('com destino válido, libera e avisa que precisa mover', () => {
    const r = podeDesativar(PADRAO, 'PROSPECTANDO', 4, 'LEAD')
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.precisaMover).toBe(true)
  })

  it('destino não pode ser a própria etapa nem uma inativa', () => {
    expect(podeDesativar(PADRAO, 'PROSPECTANDO', 4, 'PROSPECTANDO').ok).toBe(false)
    const comMorta = [...PADRAO, e('MORTA', 60, { ativo: false })]
    expect(podeDesativar(comMorta, 'PROSPECTANDO', 4, 'MORTA').ok).toBe(false)
  })

  it('não desativa a última que sobrou', () => {
    expect(podeDesativar([e('UNICA', 10)], 'UNICA', 0, null).ok).toBe(false)
  })

  it('já desativada não desativa de novo', () => {
    const comMorta = [...PADRAO, e('MORTA', 60, { ativo: false })]
    expect(podeDesativar(comMorta, 'MORTA', 0, null).ok).toBe(false)
  })
})

describe('criação de etapa', () => {
  it('chave sai do rótulo, sem acento e sem espaço', () => {
    expect(chaveDoRotulo('Em negociação')).toBe('EM_NEGOCIACAO')
    expect(chaveDoRotulo('  Pós-venda  ')).toBe('POS_VENDA')
  })

  it('recusa nome vazio, curto e repetido', () => {
    expect(validarNovaEtapa(PADRAO, '').ok).toBe(false)
    expect(validarNovaEtapa(PADRAO, 'A').ok).toBe(false)
    expect(validarNovaEtapa(PADRAO, 'lead').ok).toBe(false)
  })

  it('aceita nome novo e devolve a chave', () => {
    const r = validarNovaEtapa(PADRAO, 'Pós-venda')
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.chave).toBe('POS_VENDA')
  })
})

describe('etapas abertas do funil (dashboard comercial e parede da fábrica)', () => {
  it('só as ativas que não são de sistema, na ordem configurada', () => {
    const fora = [...PADRAO, e('MORTA', 5, { ativo: false }), e('BRIEFING', 15)]
    expect(etapasAbertasDoFunil(fora).map((x) => x.chave)).toEqual(['LEAD', 'BRIEFING', 'PROSPECTANDO', 'ORCAMENTO'])
  })

  it('não reordena a lista de quem chamou', () => {
    const lista = [e('B', 20), e('A', 10)]
    etapasAbertasDoFunil(lista)
    expect(lista.map((x) => x.chave)).toEqual(['B', 'A'])
  })
})
