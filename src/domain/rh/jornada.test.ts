import { describe, it, expect } from 'vitest'
import {
  minutosDoRelogio,
  relogioDeMinutos,
  apurarDia,
  TOLERANCIA_POR_MARCACAO_MIN,
  TOLERANCIA_DIARIA_MIN,
  ADICIONAL_NOTURNO_PCT,
  minutosNoturnos,
} from './jornada'

/** Atalho: monta as marcações de um dia a partir de "HH:MM". */
const bat = (...horas: string[]) => horas.map((h) => minutosDoRelogio(h)!)

describe('relógio ↔ minutos', () => {
  it('converte nos dois sentidos', () => {
    expect(minutosDoRelogio('07:30')).toBe(450)
    expect(minutosDoRelogio('00:00')).toBe(0)
    expect(minutosDoRelogio('23:59')).toBe(1439)
    expect(relogioDeMinutos(450)).toBe('07:30')
    expect(relogioDeMinutos(0)).toBe('00:00')
  })

  it('🔴 lixo não vira meia-noite', () => {
    // `Number('')` é 0, e 0 é uma hora válida. Um campo vazio virando 00:00
    // faria o funcionário aparecer com jornada começando à meia-noite.
    expect(minutosDoRelogio('')).toBeNull()
    expect(minutosDoRelogio('abc')).toBeNull()
    expect(minutosDoRelogio('25:00')).toBeNull()
    expect(minutosDoRelogio('12:60')).toBeNull()
    expect(minutosDoRelogio(null)).toBeNull()
  })

  it('passa da meia-noite sem virar negativo', () => {
    // Turno que entra 22:00 e sai 06:00 do dia seguinte.
    expect(relogioDeMinutos(1440 + 360)).toBe('06:00')
  })
})

// ─── A TOLERÂNCIA DO ART. 58 §1º ────────────────────────────────────────────
describe('tolerância legal: 5 min por marcação, 10 min no dia', () => {
  it('as constantes são as da lei', () => {
    expect(TOLERANCIA_POR_MARCACAO_MIN).toBe(5)
    expect(TOLERANCIA_DIARIA_MIN).toBe(10)
  })

  it('trabalhou 8h05 numa jornada de 8h — dentro da tolerância, não gera extra', () => {
    const d = apurarDia({
      marcacoes: bat('08:00', '12:00', '13:00', '17:05'),
      previstoMin: 480,
      intervaloPrevistoMin: 60,
    })
    expect(d.trabalhadoMin).toBe(485)
    expect(d.extraMin).toBe(0)
    expect(d.atrasoMin).toBe(0)
    expect(d.dentroDaTolerancia).toBe(true)
  })

  it('trabalhou 7h56 — atraso de 4 min também está tolerado', () => {
    const d = apurarDia({
      marcacoes: bat('08:04', '12:00', '13:00', '17:00'),
      previstoMin: 480,
      intervaloPrevistoMin: 60,
    })
    expect(d.trabalhadoMin).toBe(476)
    expect(d.atrasoMin).toBe(0)
    expect(d.dentroDaTolerancia).toBe(true)
  })

  it('🔴 passou de 10 min no dia: conta a TOTALIDADE, não só o excedente', () => {
    // Súmula 366 do TST — "ultrapassado esse limite, é considerada como extra a
    // totalidade do tempo que exceder a jornada normal". Pagar só os 2 minutos
    // que passaram de 10 é o erro clássico, e é o que vira ação trabalhista.
    const d = apurarDia({
      marcacoes: bat('08:00', '12:00', '13:00', '17:12'),
      previstoMin: 480,
      intervaloPrevistoMin: 60,
    })
    expect(d.trabalhadoMin).toBe(492)
    expect(d.extraMin).toBe(12) // os 12 inteiros, não 2
    expect(d.dentroDaTolerancia).toBe(false)
  })

  it('🔴 uma única marcação com mais de 5 min já quebra a tolerância', () => {
    // 6 minutos numa batida só: o total do dia (6) cabe nos 10, mas o limite
    // POR MARCAÇÃO foi furado. São dois limites, e basta um estourar.
    const d = apurarDia({
      marcacoes: bat('07:54', '12:00', '13:00', '17:00'),
      previstas: bat('08:00', '12:00', '13:00', '17:00'),
      previstoMin: 480,
      intervaloPrevistoMin: 60,
    })
    expect(d.dentroDaTolerancia).toBe(false)
    expect(d.porMarcacaoVerificado).toBe(true)
    expect(d.extraMin).toBe(6)
  })

  it('🔴 SEM os horários contratuais, o módulo diz que não verificou por marcação', () => {
    // A mesma entrada adiantada, sem `previstas`: o teto diário passa (6 ≤ 10) e
    // o do art. 58 §1º por batida não tem como ser medido. Responder "está
    // dentro" sem dizer que só metade da lei foi conferida seria afirmar demais.
    const d = apurarDia({
      marcacoes: bat('07:54', '12:00', '13:00', '17:00'),
      previstoMin: 480,
      intervaloPrevistoMin: 60,
    })
    expect(d.porMarcacaoVerificado).toBe(false)
    expect(d.dentroDaTolerancia).toBe(true)
  })

  it('com os contratuais, batidas dentro de 5 min continuam toleradas', () => {
    const d = apurarDia({
      marcacoes: bat('07:57', '12:00', '13:00', '17:03'),
      previstas: bat('08:00', '12:00', '13:00', '17:00'),
      previstoMin: 480,
      intervaloPrevistoMin: 60,
    })
    expect(d.dentroDaTolerancia).toBe(true)
    expect(d.extraMin).toBe(0)
  })

  it('a tolerância vale para mais E para menos, na mesma régua', () => {
    const so3aMais = apurarDia({ marcacoes: bat('08:00', '12:00', '13:00', '17:03'), previstoMin: 480, intervaloPrevistoMin: 60 })
    const so3aMenos = apurarDia({ marcacoes: bat('08:03', '12:00', '13:00', '17:00'), previstoMin: 480, intervaloPrevistoMin: 60 })
    expect(so3aMais.extraMin).toBe(0)
    expect(so3aMenos.atrasoMin).toBe(0)
  })
})

describe('apuração do dia', () => {
  it('soma os pares de marcação, não a diferença entre a primeira e a última', () => {
    // 08:00–12:00 e 13:00–17:00 = 8h. A diferença ponta a ponta seria 9h e
    // incluiria o almoço.
    const d = apurarDia({ marcacoes: bat('08:00', '12:00', '13:00', '17:00'), previstoMin: 480, intervaloPrevistoMin: 60 })
    expect(d.trabalhadoMin).toBe(480)
    expect(d.intervaloMin).toBe(60)
  })

  it('hora extra de verdade aparece inteira', () => {
    const d = apurarDia({ marcacoes: bat('08:00', '12:00', '13:00', '19:00'), previstoMin: 480, intervaloPrevistoMin: 60 })
    expect(d.trabalhadoMin).toBe(600)
    expect(d.extraMin).toBe(120)
  })

  it('🔴 marcação ÍMPAR não inventa saída — o dia fica pendente', () => {
    // Esqueceu de bater a saída. Fechar com a hora atual ou com o previsto
    // inventaria jornada; o dia tem que aparecer para alguém corrigir.
    const d = apurarDia({ marcacoes: bat('08:00', '12:00', '13:00'), previstoMin: 480, intervaloPrevistoMin: 60 })
    expect(d.pendente).toBe(true)
    expect(d.motivoPendencia).toMatch(/ímpar|impar/i)
    expect(d.extraMin).toBe(0)
    expect(d.atrasoMin).toBe(0)
  })

  it('🔴 sem marcação nenhuma é FALTA, e falta não é dia pendente', () => {
    const d = apurarDia({ marcacoes: [], previstoMin: 480, intervaloPrevistoMin: 60 })
    expect(d.falta).toBe(true)
    expect(d.pendente).toBe(false)
    expect(d.trabalhadoMin).toBe(0)
  })

  it('dia sem jornada prevista (folga) com marcação vira tudo extra', () => {
    const d = apurarDia({ marcacoes: bat('08:00', '12:00'), previstoMin: 0, intervaloPrevistoMin: 0 })
    expect(d.extraMin).toBe(240)
    expect(d.falta).toBe(false)
  })

  it('folga sem marcação não é falta', () => {
    const d = apurarDia({ marcacoes: [], previstoMin: 0, intervaloPrevistoMin: 0 })
    expect(d.falta).toBe(false)
    expect(d.trabalhadoMin).toBe(0)
  })

  it('turno que vira o dia é apurado inteiro', () => {
    // 22:00 → 06:00. A segunda marcação vem com +1440 (dia seguinte).
    const d = apurarDia({ marcacoes: [1320, 1440 + 360], previstoMin: 480, intervaloPrevistoMin: 0 })
    expect(d.trabalhadoMin).toBe(480)
    expect(d.extraMin).toBe(0)
  })
})

// ─── INTERVALO INTRAJORNADA (art. 71) ───────────────────────────────────────
describe('intervalo para refeição', () => {
  it('🔴 jornada acima de 6h com intervalo menor que 1h é sinalizada', () => {
    // Art. 71: jornada > 6h exige no mínimo 1 hora. O intervalo suprimido é
    // indenizado com adicional — o sistema não calcula isso, mas AVISA, porque
    // ninguém descobre no fim do mês.
    const d = apurarDia({ marcacoes: bat('08:00', '12:00', '12:30', '17:00'), previstoMin: 480, intervaloPrevistoMin: 60 })
    expect(d.intervaloMin).toBe(30)
    expect(d.intervaloIrregular).toBe(true)
  })

  it('intervalo de 1h em jornada de 8h está regular', () => {
    const d = apurarDia({ marcacoes: bat('08:00', '12:00', '13:00', '17:00'), previstoMin: 480, intervaloPrevistoMin: 60 })
    expect(d.intervaloIrregular).toBe(false)
  })

  it('jornada de até 6h não exige 1 hora de intervalo', () => {
    const d = apurarDia({ marcacoes: bat('08:00', '14:00'), previstoMin: 360, intervaloPrevistoMin: 0 })
    expect(d.intervaloIrregular).toBe(false)
  })
})

// ─── ADICIONAL NOTURNO (art. 73) ────────────────────────────────────────────
describe('trabalho noturno', () => {
  it('o adicional é 20%', () => {
    expect(ADICIONAL_NOTURNO_PCT).toBe(20)
  })

  it('conta os minutos entre 22h e 5h', () => {
    // 22:00 → 06:00: 7 horas dentro da faixa noturna (22h–5h) = 420 min.
    expect(minutosNoturnos(1320, 1440 + 360)).toBe(420)
  })

  it('jornada só diurna não tem minuto noturno', () => {
    expect(minutosNoturnos(minutosDoRelogio('08:00')!, minutosDoRelogio('17:00')!)).toBe(0)
  })

  it('entrada às 20h pega só o que passa das 22h', () => {
    expect(minutosNoturnos(minutosDoRelogio('20:00')!, minutosDoRelogio('23:00')!)).toBe(60)
  })

  it('o dia apurado devolve os minutos noturnos', () => {
    const d = apurarDia({ marcacoes: [1320, 1440 + 360], previstoMin: 480, intervaloPrevistoMin: 0 })
    expect(d.noturnoMin).toBe(420)
  })
})
