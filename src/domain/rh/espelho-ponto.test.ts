import { describe, it, expect } from 'vitest'
import {
  previstoDoDia,
  previstasParaApurar,
  diasDoMes,
  formatarMarcacoes,
  horas,
  suspeitaTurnoVirado,
} from './espelho-ponto'
import { apurarDia, minutosDoRelogio } from './jornada'

const bat = (...horas: string[]) => horas.map((h) => minutosDoRelogio(h)!)

describe('previstoDoDia', () => {
  it('com os 4 horários, monta previsto + previstas na ordem das marcações', () => {
    const p = previstoDoDia({ entrada: '08:00', saidaAlmoco: '12:00', voltaAlmoco: '13:00', saida: '17:00' })
    expect(p.previstoMin).toBe(480)
    expect(p.intervaloPrevistoMin).toBe(60)
    expect(p.previstas).toEqual(bat('08:00', '12:00', '13:00', '17:00'))
  })

  it('🔴 turno corrido (só entrada/saída) NÃO inventa o meio — previstas fica null', () => {
    const p = previstoDoDia({ entrada: '08:00', saida: '14:00' })
    expect(p.previstoMin).toBe(360)
    expect(p.intervaloPrevistoMin).toBe(0)
    expect(p.previstas).toBeNull()
  })

  it('dia sem horário nenhum (folga dentro da jornada) é previsto zero', () => {
    const p = previstoDoDia(undefined)
    expect(p.previstoMin).toBe(0)
    expect(p.intervaloPrevistoMin).toBe(0)
    expect(p.previstas).toBeNull()
  })

  it('um horário faltando no meio (ex.: sem volta do almoço) já não fecha os 4', () => {
    const p = previstoDoDia({ entrada: '08:00', saidaAlmoco: '12:00', saida: '17:00' })
    expect(p.previstas).toBeNull()
    // Sem os 4, também não sobra par entrada+saída simples (saidaAlmoco não é saida) —
    // este dia fica sem previsto nenhum, o que é mais honesto que chutar.
    expect(p.previstoMin).toBe(0)
  })
})

describe('previstasParaApurar', () => {
  it('só passa adiante quando o tamanho bate com o total de marcações', () => {
    const p = previstoDoDia({ entrada: '08:00', saidaAlmoco: '12:00', voltaAlmoco: '13:00', saida: '17:00' })
    expect(previstasParaApurar(p, 4)).toEqual(p.previstas)
    expect(previstasParaApurar(p, 2)).toBeUndefined()
  })

  it('sem previstas (turno corrido ou folga), nunca passa nada adiante', () => {
    const p = previstoDoDia({ entrada: '08:00', saida: '14:00' })
    expect(previstasParaApurar(p, 2)).toBeUndefined()
  })
})

describe('🔴 ponta a ponta: sem previstas o teto por marcação não é verificado', () => {
  it('a mesma batida adiantada passa despercebida sem os horários contratuais', () => {
    const previsto = previstoDoDia({ entrada: '08:00', saidaAlmoco: '12:00', voltaAlmoco: '13:00', saida: '17:00' })
    const marcacoes = bat('07:54', '12:00', '13:00', '17:00') // 6 min de adiantamento na 1ª batida
    const comPrevistas = apurarDia({
      marcacoes,
      previstoMin: previsto.previstoMin,
      intervaloPrevistoMin: previsto.intervaloPrevistoMin,
      previstas: previstasParaApurar(previsto, marcacoes.length),
    })
    expect(comPrevistas.porMarcacaoVerificado).toBe(true)
    expect(comPrevistas.dentroDaTolerancia).toBe(false) // 6 min > 5 na batida

    // Mesma jornada, mas o dia só tem turno corrido cadastrado (sem os 4
    // horários) — não dá pra montar previstas, e o módulo tem que admitir isso.
    const semQuatro = previstoDoDia({ entrada: '08:00', saida: '17:00' })
    const semPrevistas = apurarDia({
      marcacoes,
      previstoMin: semQuatro.previstoMin,
      intervaloPrevistoMin: semQuatro.intervaloPrevistoMin,
      previstas: previstasParaApurar(semQuatro, marcacoes.length),
    })
    expect(semPrevistas.porMarcacaoVerificado).toBe(false)
  })
})

describe('diasDoMes', () => {
  it('setembro de 2026 tem 30 dias, e dia 1 é terça', () => {
    const dias = diasDoMes('2026-09')
    expect(dias).toHaveLength(30)
    expect(dias[0]).toEqual({ data: '2026-09-01', diaSemana: 2 })
    expect(dias[29]).toEqual({ data: '2026-09-30', diaSemana: 3 })
  })

  it('🔴 fevereiro respeita ano bissexto — 2028 tem 29, 2026 tem 28', () => {
    expect(diasDoMes('2028-02')).toHaveLength(29)
    expect(diasDoMes('2026-02')).toHaveLength(28)
  })
})

describe('formatarMarcacoes', () => {
  it('pareia entrada e saída', () => {
    expect(formatarMarcacoes(bat('08:00', '12:00', '13:00', '17:05'))).toBe('08:00–12:00, 13:00–17:05')
  })

  it('marcação ímpar sobra sozinha, sem inventar par', () => {
    expect(formatarMarcacoes(bat('08:00', '12:00', '13:00'))).toBe('08:00–12:00, 13:00')
  })

  it('sem marcação nenhuma', () => {
    expect(formatarMarcacoes([])).toBe('—')
  })

  it('ordena antes de parear, mesmo que a leitura do banco venha fora de ordem', () => {
    expect(formatarMarcacoes(bat('17:00', '08:00'))).toBe('08:00–17:00')
  })
})

describe('horas', () => {
  it('formata em h/min, nunca decimal', () => {
    expect(horas(0)).toBe('0h00')
    expect(horas(90)).toBe('1h30')
    expect(horas(480)).toBe('8h00')
  })

  it('preserva o sinal do atraso/negativo', () => {
    expect(horas(-15)).toBe('-0h15')
  })
})

describe('suspeitaTurnoVirado', () => {
  it('dia pendente com a marcação sobrando de madrugada é suspeito', () => {
    const marcacoes = bat('00:20')
    const apurado = apurarDia({ marcacoes, previstoMin: 480, intervaloPrevistoMin: 60 })
    expect(apurado.pendente).toBe(true)
    expect(suspeitaTurnoVirado(apurado, marcacoes)).toBe(true)
  })

  it('dia pendente com a marcação sobrando à tarde não é turno virado', () => {
    const marcacoes = bat('13:00')
    const apurado = apurarDia({ marcacoes, previstoMin: 480, intervaloPrevistoMin: 60 })
    expect(apurado.pendente).toBe(true)
    expect(suspeitaTurnoVirado(apurado, marcacoes)).toBe(false)
  })

  it('dia normal (não pendente) nunca é suspeito, mesmo com marcação noturna', () => {
    const marcacoes = bat('22:00', '23:50')
    const apurado = apurarDia({ marcacoes, previstoMin: 0, intervaloPrevistoMin: 0 })
    expect(apurado.pendente).toBe(false)
    expect(suspeitaTurnoVirado(apurado, marcacoes)).toBe(false)
  })
})
