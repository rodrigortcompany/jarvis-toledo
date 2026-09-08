import { describe, it, expect } from 'vitest'
import { DIAS_SEMANA, minutosPrevistos, validarHorarios, type HorarioDoFormulario } from './horarios-jornada'

/** Atalho: monta o horário de um dia a partir de "HH:MM" (ou undefined = campo vazio). */
function dia(entrada?: string, saidaAlmoco?: string, voltaAlmoco?: string, saida?: string): HorarioDoFormulario {
  return { entrada, saidaAlmoco, voltaAlmoco, saida }
}
const VAZIO: HorarioDoFormulario = {}

describe('DIAS_SEMANA', () => {
  it('domingo é 0 e sábado é 6 — a mesma chave que espelho-ponto.ts usa para indexar horarios[diaSemana]', () => {
    expect(DIAS_SEMANA).toHaveLength(7)
    expect(DIAS_SEMANA[0]).toMatchObject({ indice: '0', nome: 'Domingo' })
    expect(DIAS_SEMANA[6]).toMatchObject({ indice: '6', nome: 'Sábado' })
  })
})

describe('minutosPrevistos (preview enquanto a pessoa digita)', () => {
  it('jornada completa de 8h', () => {
    expect(minutosPrevistos(dia('08:00', '12:00', '13:00', '17:00'))).toBe(480)
  })

  it('turno corrido sem almoço', () => {
    expect(minutosPrevistos(dia('08:00', undefined, undefined, '14:00'))).toBe(360)
  })

  it('🔴 dia sem nenhum campo é folga: 0 minutos, não erro', () => {
    expect(minutosPrevistos(VAZIO)).toBe(0)
    expect(minutosPrevistos(undefined)).toBe(0)
  })

  it('🔴 turno virado 22:00→06:00 soma através da meia-noite: 480min, nunca negativo', () => {
    expect(minutosPrevistos(dia('22:00', undefined, undefined, '06:00'))).toBe(480)
  })

  it('só entrada preenchida (dado pela metade) não produz carga', () => {
    expect(minutosPrevistos(dia('08:00'))).toBe(0)
  })

  it('almoço com volta antes da saída não produz carga aqui — isto é só o preview; o erro mora em validarHorarios', () => {
    expect(minutosPrevistos(dia('22:00', '03:00', '02:00', '06:00'))).toBe(0)
  })
})

describe('validarHorarios', () => {
  it('jornada de segunda a sexta, 8h/dia — carga semanal de 40h', () => {
    const form: Record<string, HorarioDoFormulario> = {}
    for (const d of ['1', '2', '3', '4', '5']) form[d] = dia('08:00', '12:00', '13:00', '17:00')
    const r = validarHorarios(form)
    expect(r.ok).toBe(true)
    if (!r.ok) throw new Error('esperava ok')
    expect(r.cargaSemanalMin).toBe(5 * 480)
    expect(Object.keys(r.horarios)).toEqual(['1', '2', '3', '4', '5'])
  })

  it('🔴 dia com os quatro campos vazios é FOLGA e sai do objeto gravado — não vira {entrada: null, ...}', () => {
    const form: Record<string, HorarioDoFormulario> = {
      '0': VAZIO,
      '1': dia('08:00', '12:00', '13:00', '17:00'),
    }
    const r = validarHorarios(form)
    expect(r.ok).toBe(true)
    if (!r.ok) throw new Error('esperava ok')
    // A chave do domingo simplesmente não existe — não é {entrada:null,...}.
    // Gravar a chave com nulos faria previstoDoDia (espelho-ponto.ts) classificar
    // o dia como INCOMPLETO em vez de FOLGA.
    expect('0' in r.horarios).toBe(false)
    expect(r.horarios['1']).toBeDefined()
  })

  it('só entrada, sem saída, é erro nomeando o dia', () => {
    const r = validarHorarios({ '1': dia('08:00') })
    expect(r.ok).toBe(false)
    if (r.ok) throw new Error('esperava erro')
    expect(r.problemas[0].dia).toBe('Segunda-feira')
    expect(r.problemas[0].erro).toMatch(/entrada.*saída|saída.*entrada/i)
  })

  it('só saída, sem entrada, também é erro', () => {
    const r = validarHorarios({ '2': { saida: '17:00' } })
    expect(r.ok).toBe(false)
  })

  it('só saída do almoço, sem volta, é erro', () => {
    const r = validarHorarios({ '1': dia('08:00', '12:00', undefined, '17:00') })
    expect(r.ok).toBe(false)
    if (r.ok) throw new Error('esperava erro')
    expect(r.problemas[0].erro).toMatch(/almoço/i)
  })

  it('só volta do almoço, sem saída para o almoço, também é erro', () => {
    const r = validarHorarios({ '1': { entrada: '08:00', voltaAlmoco: '13:00', saida: '17:00' } })
    expect(r.ok).toBe(false)
  })

  it('almoço sozinho, sem entrada nem saída do dia, é erro', () => {
    const r = validarHorarios({ '1': { saidaAlmoco: '12:00', voltaAlmoco: '13:00' } })
    expect(r.ok).toBe(false)
    if (r.ok) throw new Error('esperava erro')
    expect(r.problemas[0].erro).toMatch(/entrada|saída/i)
  })

  it('🔴 hora inválida é erro, não meia-noite — Number(\'\') é 0 e não pode virar horário', () => {
    const r = validarHorarios({ '1': dia('08:00', undefined, undefined, '25:99') })
    expect(r.ok).toBe(false)
    if (r.ok) throw new Error('esperava erro')
    expect(r.problemas[0].erro).toMatch(/inválid/i)
  })

  it('🔴 saída antes da entrada é turno virado válido — soma atravessando a meia-noite (22:00→06:00 = 480min)', () => {
    const r = validarHorarios({ '1': dia('22:00', undefined, undefined, '06:00') })
    expect(r.ok).toBe(true)
    if (!r.ok) throw new Error('esperava ok')
    expect(r.cargaSemanalMin).toBe(480)
  })

  it('turno virado com almoço no meio soma certo pelas quatro pontas (4h + 3h = 7h)', () => {
    const r = validarHorarios({ '1': dia('22:00', '02:00', '03:00', '06:00') })
    expect(r.ok).toBe(true)
    if (!r.ok) throw new Error('esperava ok')
    expect(r.cargaSemanalMin).toBe(420)
    expect(r.horarios['1']).toEqual({ entrada: '22:00', saidaAlmoco: '02:00', voltaAlmoco: '03:00', saida: '06:00' })
  })

  it('🔴 volta do almoço antes da saída para o almoço é erro SEMPRE, mesmo com entrada/saída em turno virado', () => {
    // volta (02:00) vem antes da saída para o almoço (03:00) — um intervalo de
    // almoço não atravessa a meia-noite, mesmo que o turno inteiro atravesse.
    const r = validarHorarios({ '1': dia('22:00', '03:00', '02:00', '06:00') })
    expect(r.ok).toBe(false)
    if (r.ok) throw new Error('esperava erro')
    expect(r.problemas[0].erro).toMatch(/volta.*almoço/i)
  })

  it('volta do almoço antes da saída do almoço é erro também num dia comum, sem virada', () => {
    const r = validarHorarios({ '1': dia('08:00', '13:00', '12:00', '17:00') })
    expect(r.ok).toBe(false)
  })

  it('🔴 jornada sem NENHUM dia preenchido é erro', () => {
    const form: Record<string, HorarioDoFormulario> = {}
    for (const d of DIAS_SEMANA) form[d.indice] = VAZIO
    const r = validarHorarios(form)
    expect(r.ok).toBe(false)
    if (r.ok) throw new Error('esperava erro')
    expect(r.problemas[0].erro).toMatch(/pelo menos um dia/i)
  })

  it('jornada vazia (form sem nenhuma chave) também é erro — mesmo caminho de "nenhum dia"', () => {
    const r = validarHorarios({})
    expect(r.ok).toBe(false)
  })

  it('turno corrido (sem almoço) com carga semanal só nos dias úteis', () => {
    const form: Record<string, HorarioDoFormulario> = {
      '1': dia('08:00', undefined, undefined, '12:00'),
      '6': VAZIO,
    }
    const r = validarHorarios(form)
    expect(r.ok).toBe(true)
    if (!r.ok) throw new Error('esperava ok')
    expect(r.cargaSemanalMin).toBe(240)
    expect('6' in r.horarios).toBe(false)
  })
})
