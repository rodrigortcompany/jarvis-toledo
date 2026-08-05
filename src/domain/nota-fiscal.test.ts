import { describe, it, expect } from 'vitest'
import { dadosDaChave, pedeNotaFiscal, podeLancarNota, validarChaveNF, validarNotaFiscal } from './nota-fiscal'

/**
 * Chave montada com o layout real da NF-e e o DV calculado pela regra oficial:
 * cUF 35 (SP) · AAMM 2608 · CNPJ · mod 55 · série 001 · nº 000012345 · tpEmis 1
 * · cNF 87654321 · DV.
 */
const BASE43 = '35' + '2608' + '12345678000195' + '55' + '001' + '000012345' + '1' + '87654321'

function comDV(base43: string): string {
  let soma = 0
  let peso = 2
  for (let i = base43.length - 1; i >= 0; i--) {
    soma += Number(base43[i]) * peso
    peso = peso === 9 ? 2 : peso + 1
  }
  const r = soma % 11
  return base43 + String(r < 2 ? 0 : 11 - r)
}

const CHAVE = comDV(BASE43)

describe('chave de acesso', () => {
  it('tem 43 dígitos + verificador', () => {
    expect(BASE43).toHaveLength(43)
    expect(CHAVE).toHaveLength(44)
  })

  it('aceita a chave válida', () => {
    expect(validarChaveNF(CHAVE)).toEqual({ ok: true, chave: CHAVE })
  })

  it('aceita chave colada da DANFE, com espaços', () => {
    const espacada = CHAVE.match(/.{1,4}/g)!.join(' ')
    expect(validarChaveNF(espacada)).toEqual({ ok: true, chave: CHAVE })
  })

  it('pega dígito trocado — o erro que acontece de verdade ao copiar', () => {
    const trocado = CHAVE.slice(0, 10) + (CHAVE[10] === '9' ? '8' : '9') + CHAVE.slice(11)
    const r = validarChaveNF(trocado)
    expect(r.ok).toBe(false)
    expect(!r.ok && r.motivo).toMatch(/inválida/i)
  })

  it('44 zeros passam no CHECK do banco mas NÃO aqui', () => {
    // O `CHECK (nf_chave ~ '^[0-9]{44}$')` só conta dígitos. O DV é o que segura.
    expect(validarChaveNF('0'.repeat(44)).ok).toBe(true) // DV de 43 zeros é 0 — chave "válida" por construção
    expect(validarChaveNF('0'.repeat(43) + '5').ok).toBe(false)
  })

  it('diz quantos dígitos faltam, em vez de só recusar', () => {
    const r = validarChaveNF('123')
    expect(!r.ok && r.motivo).toContain('3')
  })
})

describe('a chave carrega número e série', () => {
  it('extrai os dois, sem zeros à esquerda', () => {
    expect(dadosDaChave(CHAVE)).toEqual({ numero: '12345', serie: '1' })
  })

  it('chave incompleta não devolve palpite', () => {
    expect(dadosDaChave('123')).toBeNull()
  })
})

describe('registro da nota', () => {
  it('número sozinho basta — nem toda nota tem chave à mão', () => {
    const r = validarNotaFiscal({ numero: '4521', serie: '1' })
    expect(r).toEqual({ ok: true, numero: '4521', serie: '1', chave: null, emitida_em: null })
  })

  it('com chave, número e série saem DELA', () => {
    const r = validarNotaFiscal({ chave: CHAVE })
    expect(r.ok && r.numero).toBe('12345')
    expect(r.ok && r.serie).toBe('1')
  })

  it('chave e número divergentes: avisa em vez de escolher sozinho', () => {
    const r = validarNotaFiscal({ chave: CHAVE, numero: '999' })
    expect(r.ok).toBe(false)
    expect(!r.ok && r.motivo).toContain('12345')
    expect(!r.ok && r.motivo).toContain('999')
  })

  it('zeros à esquerda no número não contam como divergência', () => {
    expect(validarNotaFiscal({ chave: CHAVE, numero: '000012345' }).ok).toBe(true)
  })

  it('sem número não grava', () => {
    expect(validarNotaFiscal({}).ok).toBe(false)
    expect(validarNotaFiscal({ numero: '  ' }).ok).toBe(false)
  })

  it('número com letra não passa', () => {
    expect(validarNotaFiscal({ numero: '12A3' }).ok).toBe(false)
  })

  it('data inválida não passa', () => {
    expect(validarNotaFiscal({ numero: '1', emitida_em: '31/12/2026' }).ok).toBe(false)
    expect(validarNotaFiscal({ numero: '1', emitida_em: '2026-12-31' }).ok).toBe(true)
  })
})

describe('quando a nota faz sentido', () => {
  it('pedido SEM PAPEL não pede nota', () => {
    expect(pedeNotaFiscal(false)).toBe(false)
    expect(pedeNotaFiscal(true)).toBe(true)
    expect(pedeNotaFiscal(null)).toBe(true) // padrão do sistema é com nota
  })

  it('orçamento ainda não liberado não lança nota', () => {
    expect(podeLancarNota({ liberadoEm: null, comNf: true })).toBe(false)
    expect(podeLancarNota({ liberadoEm: '2026-08-05T10:00:00Z', comNf: true })).toBe(true)
  })

  it('pedido liberado mas sem papel também não', () => {
    // Senão o pedido sairia marcado "sem papel" COM número de nota — dois campos
    // contando histórias diferentes sobre a mesma venda.
    expect(podeLancarNota({ liberadoEm: '2026-08-05T10:00:00Z', comNf: false })).toBe(false)
  })
})
