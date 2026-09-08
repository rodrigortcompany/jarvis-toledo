import { describe, it, expect } from 'vitest'
import {
  previstoDoDia,
  previstasParaApurar,
  diasDoMes,
  diasAteHoje,
  ocorrenciaDoDia,
  foraDoVinculo,
  contaComoFalta,
  formatarMarcacoes,
  horas,
  suspeitaTurnoVirado,
  situacaoTolerancia,
  resumoMensal,
  type OcorrenciaPeriodo,
} from './espelho-ponto'
import { apurarDia, minutosDoRelogio } from './jornada'

const bat = (...horas: string[]) => horas.map((h) => minutosDoRelogio(h)!)

describe('previstoDoDia', () => {
  it('com os 4 horários, monta previsto + previstas na ordem das marcações — status PREVISTO', () => {
    const p = previstoDoDia({ entrada: '08:00', saidaAlmoco: '12:00', voltaAlmoco: '13:00', saida: '17:00' })
    expect(p.status).toBe('PREVISTO')
    expect(p.previstoMin).toBe(480)
    expect(p.intervaloPrevistoMin).toBe(60)
    expect(p.previstas).toEqual(bat('08:00', '12:00', '13:00', '17:00'))
  })

  it('🔴 turno corrido (só entrada/saída) NÃO inventa o meio — previstas fica null, mas status ainda é PREVISTO', () => {
    const p = previstoDoDia({ entrada: '08:00', saida: '14:00' })
    expect(p.status).toBe('PREVISTO')
    expect(p.previstoMin).toBe(360)
    expect(p.intervaloPrevistoMin).toBe(0)
    expect(p.previstas).toBeNull()
  })

  it('dia sem horário nenhum (folga dentro da jornada) é status FOLGA, previsto zero', () => {
    const p = previstoDoDia(undefined)
    expect(p.status).toBe('FOLGA')
    expect(p.previstoMin).toBe(0)
    expect(p.intervaloPrevistoMin).toBe(0)
    expect(p.previstas).toBeNull()
  })

  it('objeto de horário presente mas com os 4 campos vazios também é FOLGA, igual a `undefined`', () => {
    const p = previstoDoDia({ entrada: null, saidaAlmoco: null, voltaAlmoco: null, saida: null })
    expect(p.status).toBe('FOLGA')
  })

  it('🔴 ACHADO DA REVISÃO: cadastro incompleto (1 ou 3 dos 4 campos) é status INCOMPLETO, NUNCA FOLGA', () => {
    // Falta só a volta do almoço — 3 de 4 campos.
    const tres = previstoDoDia({ entrada: '08:00', saidaAlmoco: '12:00', saida: '17:00' })
    expect(tres.status).toBe('INCOMPLETO')
    expect(tres.previstoMin).toBe(0)
    expect(tres.previstas).toBeNull()

    // Só a entrada — 1 de 4 campos.
    const um = previstoDoDia({ entrada: '08:00' })
    expect(um.status).toBe('INCOMPLETO')

    // Prova que FOLGA e INCOMPLETO não saem indistinguíveis, apesar do mesmo
    // previstoMin: 0 — é exatamente o bug que a revisão pegou (dia bem
    // trabalhado com cadastro furado aparecia como "folga" + "Extra: 8h00").
    const folga = previstoDoDia(undefined)
    expect(tres.status).not.toBe(folga.status)
  })

  it('2 campos que não formam o par entrada+saída (ex.: só os horários de almoço) é INCOMPLETO, não turno corrido', () => {
    const p = previstoDoDia({ saidaAlmoco: '12:00', voltaAlmoco: '13:00' })
    expect(p.status).toBe('INCOMPLETO')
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

describe('diasAteHoje', () => {
  it('🔴 ACHADO DA REVISÃO FINAL: mês corrente corta no dia de hoje, nunca mostra o mês inteiro', () => {
    const dias = diasAteHoje('2026-09', '2026-09-08')
    expect(dias).toHaveLength(8)
    expect(dias[dias.length - 1]).toEqual({ data: '2026-09-08', diaSemana: 2 })
  })

  it('mês inteiramente no passado não perde nenhum dia', () => {
    expect(diasAteHoje('2026-08', '2026-09-08')).toHaveLength(31)
  })

  it('mês inteiramente no futuro devolve lista vazia, nunca quebra', () => {
    expect(diasAteHoje('2026-12', '2026-09-08')).toEqual([])
  })

  it('hoje é o último dia do mês: devolve o mês inteiro', () => {
    expect(diasAteHoje('2026-09', '2026-09-30')).toHaveLength(30)
  })
})

describe('ocorrenciaDoDia', () => {
  const ferias: OcorrenciaPeriodo = { tipo: 'FERIAS', inicio: '2026-09-01', fim: '2026-09-20' }

  it('dia dentro do período (inclusive nas duas pontas) encontra a ocorrência', () => {
    expect(ocorrenciaDoDia('2026-09-01', [ferias])).toEqual(ferias)
    expect(ocorrenciaDoDia('2026-09-20', [ferias])).toEqual(ferias)
    expect(ocorrenciaDoDia('2026-09-10', [ferias])).toEqual(ferias)
  })

  it('dia fora do período não encontra nada', () => {
    expect(ocorrenciaDoDia('2026-08-31', [ferias])).toBeNull()
    expect(ocorrenciaDoDia('2026-09-21', [ferias])).toBeNull()
  })

  it('🔴 período que atravessa a virada do mês ainda cobre os dias deste mês', () => {
    // Simula uma ocorrência que começou em agosto — a query da página busca
    // por SOBREPOSIÇÃO (inicio <= ultimoDia AND fim >= primeiroDia), então
    // uma ocorrência assim já chega aqui, mesmo com `inicio` fora do mês
    // sendo exibido. Esta função só confere se o DIA cai dentro do período.
    const atravessaMes: OcorrenciaPeriodo = { tipo: 'ATESTADO', inicio: '2026-08-25', fim: '2026-09-05' }
    expect(ocorrenciaDoDia('2026-09-01', [atravessaMes])).toEqual(atravessaMes)
  })

  it('sem ocorrência nenhuma, devolve null', () => {
    expect(ocorrenciaDoDia('2026-09-10', [])).toBeNull()
  })
})

describe('foraDoVinculo', () => {
  it('🔴 ACHADO DA REVISÃO FINAL: dia antes da admissão é fora do vínculo', () => {
    expect(foraDoVinculo('2026-09-01', '2026-09-15', null)).toBe(true)
  })

  it('dia da própria admissão já conta como dentro do vínculo', () => {
    expect(foraDoVinculo('2026-09-15', '2026-09-15', null)).toBe(false)
  })

  it('dia depois do desligamento é fora do vínculo', () => {
    expect(foraDoVinculo('2026-09-21', '2026-01-01', '2026-09-20')).toBe(true)
  })

  it('dia do próprio desligamento ainda conta como dentro do vínculo', () => {
    expect(foraDoVinculo('2026-09-20', '2026-01-01', '2026-09-20')).toBe(false)
  })

  it('sem demissão (segue empregado), qualquer dia depois da admissão está dentro do vínculo', () => {
    expect(foraDoVinculo('2027-01-01', '2026-01-01', null)).toBe(false)
  })
})

describe('contaComoFalta', () => {
  it('falta que apurarDia não marcou nunca vira falta, mesmo fora do vínculo ou com ocorrência', () => {
    expect(contaComoFalta(false, { foraDoVinculo: true, ocorrencia: null })).toBe(false)
    expect(contaComoFalta(false, { foraDoVinculo: false, ocorrencia: { tipo: 'FALTA', inicio: 'x', fim: 'x' } })).toBe(false)
  })

  it('🔴 ACHADO DA REVISÃO FINAL: falta fora do vínculo (antes da admissão/depois da demissão) não conta', () => {
    expect(contaComoFalta(true, { foraDoVinculo: true, ocorrencia: null })).toBe(false)
  })

  it('🔴 ACHADO DA REVISÃO FINAL: dia coberto por ocorrência (férias, atestado...) não conta como falta', () => {
    expect(contaComoFalta(true, { foraDoVinculo: false, ocorrencia: { tipo: 'FERIAS', inicio: 'x', fim: 'x' } })).toBe(false)
    expect(contaComoFalta(true, { foraDoVinculo: false, ocorrencia: { tipo: 'ATESTADO', inicio: 'x', fim: 'x' } })).toBe(false)
  })

  it('ocorrência tipo FALTA não esconde a falta do KPI — é o próprio RH confirmando', () => {
    expect(contaComoFalta(true, { foraDoVinculo: false, ocorrencia: { tipo: 'FALTA', inicio: 'x', fim: 'x' } })).toBe(true)
  })

  it('sem vínculo furado e sem ocorrência, segue a apuração normal', () => {
    expect(contaComoFalta(true, { foraDoVinculo: false, ocorrencia: null })).toBe(true)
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

  it('🔴 minuto de um dígito não perde o zero à esquerda', () => {
    // Achado da revisão: a implementação já estava certa por inspeção
    // (`padStart(2, '0')`), mas não tinha teste — `horas(485)` tem que dar
    // "8h05", nunca "8h5" (que pareceria "8 horas e 5 minutos" lido rápido,
    // mas quebra qualquer comparação de string ou parsing posterior).
    expect(horas(485)).toBe('8h05')
    expect(horas(60 * 3 + 2)).toBe('3h02')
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

describe('situacaoTolerancia', () => {
  it('DENTRO quando os dois tetos foram checados e passaram', () => {
    expect(situacaoTolerancia({ dentroDaTolerancia: true, porMarcacaoVerificado: true })).toBe('DENTRO')
  })

  it('PARCIAL quando passou no teto diário mas o teto por marcação não pôde ser checado', () => {
    expect(situacaoTolerancia({ dentroDaTolerancia: true, porMarcacaoVerificado: false })).toBe('PARCIAL')
  })

  it('🔴 ACHADO DA REVISÃO: violação CONFIRMADA nunca vira "PARCIAL", mesmo sem porMarcacaoVerificado', () => {
    // O teto diário (10 min) é verificado SEMPRE, com ou sem os 4 horários
    // contratuais. Se `dentroDaTolerancia` já é falso, pelo menos esse teto
    // furou de verdade — rebaixar para "só teto diário conferido" (como a
    // primeira versão fazia) mentiria que a situação está em aberto quando já
    // se sabe que está fora.
    expect(situacaoTolerancia({ dentroDaTolerancia: false, porMarcacaoVerificado: false })).toBe('FORA')
    expect(situacaoTolerancia({ dentroDaTolerancia: false, porMarcacaoVerificado: true })).toBe('FORA')
  })
})

describe('resumoMensal', () => {
  const diaBase = (over: Partial<Parameters<typeof apurarDia>[0]> = {}) =>
    apurarDia({ marcacoes: bat('08:00', '12:00', '13:00', '19:00'), previstoMin: 480, intervaloPrevistoMin: 60, ...over })

  it('soma trabalhado, extra, atraso, noturno, faltas e pendentes do mês', () => {
    const dia1 = diaBase() // 2h de extra
    const dia2 = apurarDia({ marcacoes: [], previstoMin: 480, intervaloPrevistoMin: 60 }) // falta
    const dia3 = apurarDia({ marcacoes: bat('08:00', '12:00', '13:00'), previstoMin: 480, intervaloPrevistoMin: 60 }) // pendente

    const somas = resumoMensal([
      { apurado: dia1, contaExtraAtraso: true, contaFalta: dia1.falta },
      { apurado: dia2, contaExtraAtraso: true, contaFalta: dia2.falta },
      { apurado: dia3, contaExtraAtraso: true, contaFalta: dia3.falta },
    ])

    expect(somas.trabalhadoMin).toBe(dia1.trabalhadoMin + dia2.trabalhadoMin + dia3.trabalhadoMin)
    expect(somas.extraMin).toBe(120)
    expect(somas.faltas).toBe(1)
    expect(somas.pendentes).toBe(1)
  })

  it('🔴 ACHADO DA REVISÃO: `contaExtraAtraso: false` tira o dia da soma de Extra/Atraso, mas NÃO do trabalhado/noturno', () => {
    // Simula um dia com jornada INCOMPLETA: `apurarDia` foi chamado com
    // previstoMin 0 (porque não há previsto confiável), então `extraMin` sai
    // igual ao trabalhado inteiro — exatamente o número que a linha da tabela
    // esconde. O rodapé tem que escondê-lo também, senão o total mostra um
    // minuto que nenhuma linha confirma.
    const diaIncompleto = apurarDia({ marcacoes: bat('08:00', '17:00'), previstoMin: 0, intervaloPrevistoMin: 0 })
    expect(diaIncompleto.extraMin).toBeGreaterThan(0) // confirma a premissa do teste

    const comContagem = resumoMensal([{ apurado: diaIncompleto, contaExtraAtraso: true, contaFalta: false }])
    const semContagem = resumoMensal([{ apurado: diaIncompleto, contaExtraAtraso: false, contaFalta: false }])

    expect(comContagem.extraMin).toBe(diaIncompleto.extraMin)
    expect(semContagem.extraMin).toBe(0)
    // Trabalhado não depende do previsto — continua batendo nos dois casos.
    expect(comContagem.trabalhadoMin).toBe(diaIncompleto.trabalhadoMin)
    expect(semContagem.trabalhadoMin).toBe(diaIncompleto.trabalhadoMin)
  })

  it('🔴 ACHADO DA REVISÃO FINAL: `contaFalta` é decidido por quem chama, não lido de `apurado.falta` — dia futuro/fora do vínculo/de férias não conta mesmo com `apurado.falta` true', () => {
    const diaSemMarcacao = apurarDia({ marcacoes: [], previstoMin: 480, intervaloPrevistoMin: 60 })
    expect(diaSemMarcacao.falta).toBe(true) // confirma a premissa: a heurística crua marcaria falta

    const semContagem = resumoMensal([{ apurado: diaSemMarcacao, contaExtraAtraso: true, contaFalta: false }])
    const comContagem = resumoMensal([{ apurado: diaSemMarcacao, contaExtraAtraso: true, contaFalta: true }])

    expect(semContagem.faltas).toBe(0)
    expect(comContagem.faltas).toBe(1)
  })

  it('mês vazio soma tudo zero', () => {
    expect(resumoMensal([])).toEqual({ trabalhadoMin: 0, extraMin: 0, atrasoMin: 0, noturnoMin: 0, faltas: 0, pendentes: 0 })
  })
})
