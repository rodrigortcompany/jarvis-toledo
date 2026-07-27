import { describe, it, expect } from 'vitest'
import { avaliarPrazo, dataPorExtenso, diasEntre, ehDataISO, normalizarData, validarProgramacaoPCP } from './entrega'

describe('ehDataISO', () => {
  it('aceita ISO válido', () => {
    expect(ehDataISO('2026-07-21')).toBe(true)
    expect(ehDataISO('2028-02-29')).toBe(true) // 2028 é bissexto
  })

  it('respeita ano bissexto: 29/02 só existe em ano bissexto', () => {
    expect(ehDataISO('2026-02-29')).toBe(false) // 2026 NÃO é bissexto
    expect(ehDataISO('2028-02-29')).toBe(true)
  })

  it('rejeita formato errado e não-string', () => {
    expect(ehDataISO('21/07/2026')).toBe(false)
    expect(ehDataISO('2026-7-1')).toBe(false)
    expect(ehDataISO('')).toBe(false)
    expect(ehDataISO(null)).toBe(false)
    expect(ehDataISO(20260721)).toBe(false)
  })

  it('rejeita data de calendário impossível', () => {
    expect(ehDataISO('2026-02-31')).toBe(false)
    expect(ehDataISO('2026-13-01')).toBe(false)
    expect(ehDataISO('2026-00-10')).toBe(false)
    expect(ehDataISO('2026-04-31')).toBe(false)
  })

  it('normalizarData devolve null no inválido', () => {
    expect(normalizarData('2026-07-21')).toBe('2026-07-21')
    expect(normalizarData('nada')).toBeNull()
    expect(normalizarData(undefined)).toBeNull()
  })
})

describe('diasEntre', () => {
  it('conta dias corridos', () => {
    expect(diasEntre('2026-07-21', '2026-07-27')).toBe(6)
    expect(diasEntre('2026-07-27', '2026-07-21')).toBe(-6)
    expect(diasEntre('2026-07-21', '2026-07-21')).toBe(0)
  })

  it('atravessa mês e ano sem escorregar', () => {
    expect(diasEntre('2026-07-31', '2026-08-01')).toBe(1)
    expect(diasEntre('2026-12-31', '2027-01-01')).toBe(1)
  })

  it('não escorrega no horário de verão (bug clássico de fuso)', () => {
    expect(diasEntre('2026-10-17', '2026-10-18')).toBe(1)
    expect(diasEntre('2026-02-14', '2026-02-15')).toBe(1)
  })
})

describe('avaliarPrazo — promessa do comercial × realidade do PCP', () => {
  it('sem data máxima, não há o que comparar', () => {
    expect(avaliarPrazo({ data_maxima: null, data_prevista: '2026-07-27' })).toEqual({ situacao: 'SEM_MAXIMA' })
  })

  it('sem data prevista do PCP, ainda não dá para avaliar', () => {
    expect(avaliarPrazo({ data_maxima: '2026-07-15', data_prevista: null })).toEqual({ situacao: 'SEM_PREVISTA' })
  })

  it('previsto antes da máxima = dentro, com folga', () => {
    const r = avaliarPrazo({ data_maxima: '2026-07-15', data_prevista: '2026-07-10' })
    expect(r).toEqual({ situacao: 'DENTRO', folga_dias: 5 })
  })

  it('entregar NO dia da máxima ainda é dentro (não é atraso)', () => {
    const r = avaliarPrazo({ data_maxima: '2026-07-15', data_prevista: '2026-07-15' })
    expect(r).toEqual({ situacao: 'DENTRO', folga_dias: 0 })
  })

  it('caso do Kaique: máxima dia 15, PCP prevê dia 27 → estoura 12 dias', () => {
    const r = avaliarPrazo({ data_maxima: '2026-07-15', data_prevista: '2026-07-27' })
    expect(r.situacao).toBe('ESTOURA')
    if (r.situacao !== 'ESTOURA') return
    expect(r.atraso_dias).toBe(12)
    expect(r.aviso).toContain('12 dias')
  })

  it('singular no atraso de 1 dia', () => {
    const r = avaliarPrazo({ data_maxima: '2026-07-15', data_prevista: '2026-07-16' })
    expect(r.situacao).toBe('ESTOURA')
    if (r.situacao !== 'ESTOURA') return
    expect(r.aviso).toContain('1 dia ')
    expect(r.aviso).not.toContain('1 dias')
  })

  it('data lixo é tratada como ausente, não como estouro', () => {
    expect(avaliarPrazo({ data_maxima: 'xx', data_prevista: '2026-07-27' })).toEqual({ situacao: 'SEM_MAXIMA' })
  })
})

describe('dataPorExtenso — formato pedido pela logística', () => {
  // ⚠️ O mapa mental escreveu o exemplo "(QUINTA-FEIRA 21/07/26)", mas 21/07/2026
  // caiu numa TERÇA. O exemplo era só para mostrar o FORMATO — o dia da semana ali
  // não corresponde à data. O sistema calcula o dia real, que é o que importa para
  // o motorista. Formato preservado exatamente como pedido.
  it('usa o formato do mapa com o dia da semana REAL da data', () => {
    expect(dataPorExtenso('2026-07-21')).toBe('TERÇA-FEIRA 21/07/26')
    expect(dataPorExtenso('2026-07-23')).toBe('QUINTA-FEIRA 23/07/26')
  })

  it('zero à esquerda em dia e mês', () => {
    expect(dataPorExtenso('2026-01-05')).toBe('SEGUNDA-FEIRA 05/01/26')
  })

  it('cobre domingo e sábado', () => {
    expect(dataPorExtenso('2026-07-19')).toContain('DOMINGO')
    expect(dataPorExtenso('2026-07-25')).toContain('SÁBADO')
  })

  it('data ausente ou inválida vira travessão', () => {
    expect(dataPorExtenso(null)).toBe('—')
    expect(dataPorExtenso('2026-02-31')).toBe('—')
  })
})

describe('validarProgramacaoPCP — trava PENDENTE → EM PRODUÇÃO', () => {
  it('sem data prevista, não passa (Kaique: "daí trava")', () => {
    const r = validarProgramacaoPCP({ data_prevista: null, veiculo_id: 'v1', retirada_cliente: false })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.campo).toBe('data')
  })

  it('com data mas sem caminhão, não passa', () => {
    const r = validarProgramacaoPCP({ data_prevista: '2026-07-30', veiculo_id: null, retirada_cliente: false })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.campo).toBe('veiculo')
  })

  it('data + caminhão passa', () => {
    expect(validarProgramacaoPCP({ data_prevista: '2026-07-30', veiculo_id: 'v1', retirada_cliente: false }).ok).toBe(true)
  })

  it('RETIRADA PELO CLIENTE dispensa o caminhão', () => {
    expect(validarProgramacaoPCP({ data_prevista: '2026-07-30', veiculo_id: null, retirada_cliente: true }).ok).toBe(true)
  })

  it('mas retirada NÃO dispensa a data', () => {
    const r = validarProgramacaoPCP({ data_prevista: null, veiculo_id: null, retirada_cliente: true })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.campo).toBe('data')
  })

  it('data em formato inválido conta como ausente', () => {
    const r = validarProgramacaoPCP({ data_prevista: '30/07/2026', veiculo_id: 'v1', retirada_cliente: false })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.campo).toBe('data')
  })
})
