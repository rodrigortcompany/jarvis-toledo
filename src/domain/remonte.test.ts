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

describe('remonte — não mexe no dinheiro (decisão registrada, Art. IV)', () => {
  const base = { quantidade: 10, comprimento_m: 5, largura_especial_cm: null, pingadeira: false }

  it('comprimento efetivo ignora o remonte', () => {
    const semRemonte = comprimentoEfetivoM(base)
    const comRemonte = comprimentoEfetivoM({ ...base, remonte: true, remonte_posicao: 'SUPERIOR', remonte_tamanho_cm: 20 } as typeof base)
    expect(comRemonte).toBe(semRemonte)
    expect(comRemonte).toBe(5)
  })

  it('metro linear e área do item não mudam com remonte', () => {
    const comRemonte = { ...base, remonte: true, remonte_posicao: 'INFERIOR', remonte_tamanho_cm: 20 } as typeof base
    expect(comprimentoTotal([comRemonte])).toBe(comprimentoTotal([base]))
    expect(areaMedida(comRemonte, 1)).toBe(areaMedida(base, 1))
  })

  it('a pingadeira DA TELHA continua somando, independente do remonte', () => {
    // Guarda contra alguém "limpar" a lógica e derrubar a regra do Rodrigo junto.
    const comPingadeira = { ...base, pingadeira: true, pingadeira_tamanho_cm: 3, remonte: true, remonte_posicao: 'SUPERIOR' } as typeof base
    expect(comprimentoEfetivoM(comPingadeira)).toBeCloseTo(5.03, 10)
  })
})
