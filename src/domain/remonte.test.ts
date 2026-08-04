import { describe, expect, it } from 'vitest'
import {
  AVISO_DESENHO,
  exigeDesenho,
  normalizarRemonte,
  rotuloRemonte,
  temRemonte,
  validarRemonte,
} from './remonte'
import { areaMedida, comprimentoEfetivoM, comprimentoTotal } from './area'

describe('remonte — cascata', () => {
  it('medida sem remonte passa e não vira rótulo', () => {
    const m = { remonte: false }
    expect(temRemonte(m)).toBe(false)
    expect(validarRemonte(m).ok).toBe(true)
    expect(rotuloRemonte(m)).toBeNull()
  })

  it('remonte sem posição é recusado — peça que ninguém sabe produzir', () => {
    const r = validarRemonte({ remonte: true, remonte_posicao: null })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.erro).toMatch(/posição/i)
  })

  it('posição inventada não passa por válida', () => {
    expect(temRemonte({ remonte: true, remonte_posicao: 'LATERAL' })).toBe(false)
    expect(validarRemonte({ remonte: true, remonte_posicao: 'LATERAL' }).ok).toBe(false)
  })

  it('tamanho negativo ou zero é recusado; em branco é aceito', () => {
    expect(validarRemonte({ remonte: true, remonte_posicao: 'SUPERIOR', remonte_tamanho_cm: -3 }).ok).toBe(false)
    expect(validarRemonte({ remonte: true, remonte_posicao: 'SUPERIOR', remonte_tamanho_cm: 0 }).ok).toBe(false)
    expect(validarRemonte({ remonte: true, remonte_posicao: 'SUPERIOR', remonte_tamanho_cm: null }).ok).toBe(true)
  })
})

describe('remonte — normalização', () => {
  it('desmarcar remonte limpa posição, tamanho e pingadeira do remonte', () => {
    // Sem isso, um "sim" desfeito deixa lixo gravado e a folha imprime remonte
    // numa telha que não tem.
    expect(
      normalizarRemonte({
        remonte: false,
        remonte_posicao: 'SUPERIOR',
        remonte_tamanho_cm: 15,
        remonte_pingadeira: true,
      }),
    ).toEqual({ remonte: false, remonte_posicao: null, remonte_tamanho_cm: null, remonte_pingadeira: false })
  })

  it('mantém o que foi preenchido quando o remonte é válido', () => {
    expect(
      normalizarRemonte({ remonte: true, remonte_posicao: 'INFERIOR', remonte_tamanho_cm: 12.5, remonte_pingadeira: true }),
    ).toEqual({ remonte: true, remonte_posicao: 'INFERIOR', remonte_tamanho_cm: 12.5, remonte_pingadeira: true })
  })

  it('tamanho inválido não vira centímetro chutado — vira null', () => {
    const n = normalizarRemonte({ remonte: true, remonte_posicao: 'SUPERIOR', remonte_tamanho_cm: 0 })
    expect(n.remonte_tamanho_cm).toBeNull()
    expect(n.remonte).toBe(true)
  })
})

describe('remonte — folha de produção', () => {
  it('monta a linha em caixa alta com posição, medida e pingadeira', () => {
    expect(
      rotuloRemonte({ remonte: true, remonte_posicao: 'SUPERIOR', remonte_tamanho_cm: 15, remonte_pingadeira: true }),
    ).toBe('REMONTE SUPERIOR 15 CM C/ PINGADEIRA')
  })

  it('sem tamanho e sem pingadeira, imprime só a ponta', () => {
    expect(rotuloRemonte({ remonte: true, remonte_posicao: 'INFERIOR' })).toBe('REMONTE INFERIOR')
  })

  it('centímetro quebrado usa vírgula (pt-BR)', () => {
    expect(rotuloRemonte({ remonte: true, remonte_posicao: 'SUPERIOR', remonte_tamanho_cm: 12.5 })).toBe(
      'REMONTE SUPERIOR 12,5 CM',
    )
  })

  it('uma medida com remonte já dispara o aviso do pedido inteiro', () => {
    const medidas = [{ remonte: false }, { remonte: true, remonte_posicao: 'INFERIOR' as const }, { remonte: false }]
    expect(exigeDesenho(medidas)).toBe(true)
    expect(exigeDesenho([{ remonte: false }])).toBe(false)
    expect(AVISO_DESENHO).toBe('ACOMPANHAR PELO DESENHO')
  })

  it('remonte marcado sem posição NÃO dispara o aviso — dado quebrado não vira ordem de produção', () => {
    expect(exigeDesenho([{ remonte: true, remonte_posicao: null }])).toBe(false)
  })
})

describe('remonte — SOMA ao metro cobrado (Rodrigo, 04/08/2026)', () => {
  const base = { quantidade: 10, comprimento_m: 5, largura_especial_cm: null, pingadeira: false }

  it('o exemplo do Rodrigo: telha de 5 m + remonte de 50 cm = 5,50 m', () => {
    // "SOMA SIM, exemplo: telha tem 5 metros, e remonte de 50 cm, valor tem que
    // ser em cima de 5,5 metros."
    const m = { ...base, remonte: true, remonte_posicao: 'SUPERIOR', remonte_tamanho_cm: 50 }
    expect(comprimentoEfetivoM(m)).toBeCloseTo(5.5, 10)
    expect(comprimentoTotal([m])).toBeCloseTo(55, 10)
  })

  it('pingadeira e remonte somam JUNTOS — as duas são chapa da bobina', () => {
    const m = {
      ...base,
      pingadeira: true,
      pingadeira_tamanho_cm: 3,
      remonte: true,
      remonte_posicao: 'INFERIOR',
      remonte_tamanho_cm: 50,
    }
    expect(comprimentoEfetivoM(m)).toBeCloseTo(5.53, 10)
  })

  it('a área também cresce: é chapa a mais de verdade', () => {
    const m = { ...base, remonte: true, remonte_posicao: 'SUPERIOR', remonte_tamanho_cm: 50 }
    expect(areaMedida(m, 1)).toBeCloseTo(55, 10)
    expect(areaMedida(base, 1)).toBeCloseTo(50, 10)
  })

  it('remonte SEM tamanho não vira centímetro chutado', () => {
    const m = { ...base, remonte: true, remonte_posicao: 'SUPERIOR', remonte_tamanho_cm: null }
    expect(comprimentoEfetivoM(m)).toBe(5)
  })

  it('remonte sem POSIÇÃO não cobra — dado quebrado não vira cobrança', () => {
    const m = { ...base, remonte: true, remonte_posicao: null, remonte_tamanho_cm: 50 }
    expect(comprimentoEfetivoM(m)).toBe(5)
  })

  it('sem remonte, nada muda', () => {
    expect(comprimentoEfetivoM(base)).toBe(5)
  })
})
