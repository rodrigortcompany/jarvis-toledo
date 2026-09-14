import { describe, it, expect } from 'vitest'
import { ANO_DE_FUNDACAO, APRESENTACAO_TOLEDO, NOMES_DA_EQUIPE_NOS_DEPOIMENTOS, anosDeMercado, notaGoogle } from '@/domain/apresentacao-toledo'

describe('a apresentação da Toledo não inventa número', () => {
  it('🔴 em 14/09/2026 são 16 anos — o que o Rodrigo e o site dizem', () => {
    expect(ANO_DE_FUNDACAO).toBe(2010)
    expect(anosDeMercado('2026-09-14')).toBe(16)
  })

  it('🔴 o orçamento impresso no ano que vem não diz 16 — os anos são contados, não gravados', () => {
    expect(anosDeMercado('2027-01-02')).toBe(17)
  })

  it('data torta não vira ano negativo nem NaN', () => {
    expect(anosDeMercado('')).toBe(0)
    expect(anosDeMercado('2009-12-31')).toBe(0)
  })

  it('a prova social é exatamente a que o Rodrigo passou (14/09/2026)', () => {
    expect(APRESENTACAO_TOLEDO.metrosFabricados).toEqual({ destaque: '+5 milhões', rotulo: 'de m² de telhas fabricados' })
    expect(APRESENTACAO_TOLEDO.google).toEqual({ nota: 4.8, avaliacoes: 180 })
    expect(notaGoogle(4.8)).toBe('4,8')
  })

  it('🔴 os três depoimentos que o Rodrigo escolheu, completos — nenhuma frase termina cortada', () => {
    expect(APRESENTACAO_TOLEDO.depoimentos.map((d) => d.autor)).toEqual(['Ivan Antonio de Queiróz', 'Welling Tom', 'Paulo Sérgio Rodrigues'])
    for (const d of APRESENTACAO_TOLEDO.depoimentos) expect(d.texto).toMatch(/[.!]$/)
  })

  it('🔴 nenhum nome da equipe no papel — "tira o nome da vendedora"', () => {
    for (const d of APRESENTACAO_TOLEDO.depoimentos) {
      for (const nome of NOMES_DA_EQUIPE_NOS_DEPOIMENTOS) expect(d.texto).not.toMatch(new RegExp(`\\b${nome}\\b`, 'i'))
      // A frase que só existia para citar alguém também não fica pela metade.
      expect(d.texto).not.toMatch(/mencionalo|pela vendedora [A-Z]|pela colaboradora [A-Z]/)
    }
  })

  it('as cinco linhas de produto do site', () => {
    expect(APRESENTACAO_TOLEDO.produtos).toHaveLength(5)
  })
})
