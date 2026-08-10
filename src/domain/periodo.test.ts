import { describe, it, expect } from 'vitest'
import { periodoDoFiltro, diaDaFabrica } from '@/domain/periodo'

describe('recorte de período da URL', () => {
  const HOJE = '2026-08-10'

  it('sem filtro, últimos 30 dias', () => {
    const p = periodoDoFiltro(undefined, undefined, HOJE)
    expect(p.de).toBe('2026-07-11')
    expect(p.ate).toBe('2026-08-10')
    expect(p.rotulo).toBe('Últimos 30 dias')
  })

  it('respeita o que veio na URL', () => {
    const p = periodoDoFiltro('2026-08-01', '2026-08-31', HOJE)
    expect(p.de).toBe('2026-08-01')
    expect(p.ate).toBe('2026-08-31')
  })

  /**
   * ⚠️ `?de=abacaxi` cai no padrão em vez de quebrar a tela. Relatório é
   * leitura: URL torta não pode virar erro 500 na cara do Kaique.
   */
  it('lixo na URL cai no padrão', () => {
    expect(periodoDoFiltro('abacaxi', '2026-08-31', HOJE).de).toBe('2026-07-11')
    expect(periodoDoFiltro('2026-13-45', undefined, HOJE).de).toBe('2026-07-11')
  })

  it('data invertida é corrigida em vez de devolver período vazio', () => {
    const p = periodoDoFiltro('2026-08-31', '2026-08-01', HOJE)
    expect(p.de).toBe('2026-08-01')
    expect(p.ate).toBe('2026-08-31')
  })

  /** O fim é EXCLUSIVO no cálculo, senão a virada do dia conta duas vezes. */
  it('o dia final entra inteiro no intervalo', () => {
    const p = periodoDoFiltro('2026-08-01', '2026-08-01', HOJE)
    expect(p.fimMs - p.iniMs).toBe(86_400_000)
  })
})

describe('data pura vira dia da fábrica', () => {
  it('date do Postgres ancora ao meio-dia -03:00', () => {
    expect(diaDaFabrica('2026-08-01')).toBe('2026-08-01T12:00:00-03:00')
  })

  /** Timestamp completo passa intacto — só a data pura precisa da âncora. */
  it('timestamp completo passa intacto', () => {
    expect(diaDaFabrica('2026-08-01T10:00:00-03:00')).toBe('2026-08-01T10:00:00-03:00')
    expect(diaDaFabrica(null)).toBeNull()
  })
})
