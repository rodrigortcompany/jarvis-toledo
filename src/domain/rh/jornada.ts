/**
 * JORNADA DE TRABALHO — a apuração de um dia a partir das marcações de ponto.
 *
 * 🔴 ESTE MÓDULO IMPLEMENTA LEI, NÃO POLÍTICA DA CASA. Cada número aqui tem
 * artigo, e mudá-lo sem mudar a lei é criar passivo trabalhista. Onde a regra
 * admite interpretação, ela está comentada com a fonte.
 *
 * ─── O QUE ESTE SISTEMA É, E O QUE ELE NÃO É ────────────────────────────────
 *
 * ⚠️ **NÃO É UM REP-P.** A Portaria 671/2021 define o Registrador Eletrônico de
 * Ponto por Programa, e exige dele **certificado de registro no INPI**. Este
 * módulo é **controle gerencial de jornada**: serve para a Toledo saber quem
 * trabalhou quanto, fechar banco de horas e provisionar custo de pessoal.
 *
 * Isso é útil e é legítimo — o art. 74 da CLT exige controle de jornada em
 * empresa com mais de 20 empregados e **não exige que ele seja eletrônico**
 * (aceita manual, mecânico ou eletrônico). O que este módulo não pode é ser
 * apresentado à fiscalização como REP certificado.
 *
 * **Antes de usar como registro oficial, valide com o contador ou o advogado
 * trabalhista da Toledo.** Isso não é conselho jurídico.
 *
 * ⚠️ SEM I/O.
 */

/** Art. 58 §1º da CLT: variação de até 5 minutos POR MARCAÇÃO. */
export const TOLERANCIA_POR_MARCACAO_MIN = 5

/** Art. 58 §1º da CLT: e no máximo 10 minutos somados NO DIA. */
export const TOLERANCIA_DIARIA_MIN = 10

/** Art. 73 da CLT: adicional noturno de 20% sobre a hora diurna. */
export const ADICIONAL_NOTURNO_PCT = 20

/** Art. 73 §2º: hora noturna vai das 22h de um dia às 5h do seguinte. */
export const NOTURNO_INICIO_MIN = 22 * 60
export const NOTURNO_FIM_MIN = 5 * 60

/** Art. 71: acima de 6h de jornada, o intervalo mínimo é de 1 hora. */
export const JORNADA_QUE_EXIGE_INTERVALO_MIN = 6 * 60
export const INTERVALO_MINIMO_LEGAL_MIN = 60

const DIA_MIN = 24 * 60

/**
 * "07:30" → 450. Devolve `null` para qualquer coisa que não seja hora válida.
 *
 * 🔴 NUNCA DEVOLVE 0 PARA LIXO. `Number('')` é zero, e zero é uma hora legítima
 * (meia-noite) — um campo vazio convertido em 0 poria o funcionário entrando à
 * meia-noite, com oito horas de adicional noturno que ninguém trabalhou.
 */
export function minutosDoRelogio(v: string | null | undefined): number | null {
  const s = String(v ?? '').trim()
  const m = /^(\d{1,2}):(\d{2})$/.exec(s)
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (h > 23 || min > 59) return null
  return h * 60 + min
}

/** 450 → "07:30". Minutos além de 24h voltam para o relógio (turno virado). */
export function relogioDeMinutos(min: number): string {
  const t = ((Math.round(min) % DIA_MIN) + DIA_MIN) % DIA_MIN
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}

/**
 * Minutos trabalhados dentro da faixa noturna (22h–5h), num intervalo qualquer.
 *
 * ⚠️ A HORA NOTURNA REDUZIDA (52min30s, art. 73 §1º) **não** é aplicada aqui.
 * Ela é conversão para folha de pagamento, e misturá-la ao tempo cronológico
 * faria o espelho de ponto mostrar horas que o relógio não marcou. Este módulo
 * devolve o tempo REAL; quem faz a folha aplica a redução.
 */
export function minutosNoturnos(entrada: number, saida: number): number {
  let total = 0
  // Varre minuto a minuto: a faixa cruza a meia-noite e um turno pode atravessar
  // dois dias. Contas fechadas erram nas bordas, e a borda é o caso comum aqui.
  for (let t = Math.round(entrada); t < Math.round(saida); t++) {
    const hora = ((t % DIA_MIN) + DIA_MIN) % DIA_MIN
    if (hora >= NOTURNO_INICIO_MIN || hora < NOTURNO_FIM_MIN) total++
  }
  return total
}

export interface DiaApurado {
  /** Soma dos pares de marcação, em minutos. */
  trabalhadoMin: number
  /** Tempo entre a saída e a volta do intervalo. */
  intervaloMin: number
  /** Horas extras, já aplicada a tolerância legal. */
  extraMin: number
  /** Atraso/saída antecipada, já aplicada a tolerância. */
  atrasoMin: number
  /** Minutos dentro da faixa noturna. */
  noturnoMin: number
  /** A diferença ficou dentro do art. 58 §1º? */
  dentroDaTolerancia: boolean
  /** Nenhuma marcação num dia que tinha jornada prevista. */
  falta: boolean
  /** Marcação ímpar — falta bater alguma. NÃO gera extra nem atraso. */
  pendente: boolean
  motivoPendencia: string | null
  /** Jornada > 6h com menos de 1h de intervalo (art. 71). */
  intervaloIrregular: boolean
  /**
   * O teto de 5 min POR MARCAÇÃO foi de fato conferido?
   *
   * `false` quando o dia veio sem os horários contratuais das batidas — aí só o
   * teto diário foi verificado, e `dentroDaTolerancia` é uma resposta parcial.
   * A tela precisa saber a diferença para não afirmar mais do que sabe.
   */
  porMarcacaoVerificado: boolean
}

/**
 * Apura um dia.
 *
 * `marcacoes` são minutos desde a meia-noite do dia de referência, em ordem, aos
 * PARES (entrada, saída, entrada, saída…). Turno que vira o dia usa valores
 * acima de 1440.
 */
export function apurarDia(v: {
  marcacoes: number[]
  /** Jornada prevista para este dia. Zero = folga. */
  previstoMin: number
  intervaloPrevistoMin: number
  /**
   * Os horários CONTRATUAIS de cada batida (08:00, 12:00, 13:00, 17:00), em
   * minutos.
   *
   * 🔴 SEM ELES, O LIMITE POR MARCAÇÃO NÃO É VERIFICÁVEL. O art. 58 §1º põe
   * dois tetos — 5 min em cada batida e 10 no dia — e o segundo se mede do
   * total, mas o primeiro exige saber de qual horário a batida se afastou.
   *
   * Quando não vierem, este módulo verifica só o teto diário e marca
   * `porMarcacaoVerificado: false`. Estimar a variação dividindo a diferença
   * pelo número de batidas seria pior que não verificar: uma entrada 6 minutos
   * adiantada com saída no horário daria "3 min por marcação" e passaria — a
   * lei foi furada e o sistema diria que não.
   */
  previstas?: number[]
}): DiaApurado {
  const marcacoes = (v.marcacoes ?? []).filter((n) => Number.isFinite(n)).slice().sort((a, b) => a - b)
  const previsto = Math.max(0, Number(v.previstoMin) || 0)

  const vazio: DiaApurado = {
    trabalhadoMin: 0, intervaloMin: 0, extraMin: 0, atrasoMin: 0, noturnoMin: 0,
    dentroDaTolerancia: true, falta: false, pendente: false, motivoPendencia: null,
    intervaloIrregular: false, porMarcacaoVerificado: false,
  }

  // Sem marcação: falta se havia jornada; folga tranquila se não havia.
  if (marcacoes.length === 0) return { ...vazio, falta: previsto > 0 }

  // 🔴 MARCAÇÃO ÍMPAR NÃO FECHA O DIA, e o sistema NÃO INVENTA a que falta.
  //
  // Fechar com a hora atual, com o horário previsto ou com a última marcação
  // conhecida produziria uma jornada que ninguém trabalhou — e ela entraria no
  // banco de horas e na folha sem nada avisar. O dia fica PENDENTE para alguém
  // corrigir, que é o único desfecho honesto.
  if (marcacoes.length % 2 !== 0) {
    return {
      ...vazio,
      pendente: true,
      motivoPendencia: `Marcação ímpar (${marcacoes.length}) — falta uma batida.`,
    }
  }

  let trabalhado = 0
  let noturno = 0
  for (let i = 0; i < marcacoes.length; i += 2) {
    trabalhado += marcacoes[i + 1] - marcacoes[i]
    noturno += minutosNoturnos(marcacoes[i], marcacoes[i + 1])
  }

  // O intervalo é o tempo ENTRE os pares — a soma dos buracos.
  let intervalo = 0
  for (let i = 1; i < marcacoes.length - 1; i += 2) intervalo += marcacoes[i + 1] - marcacoes[i]

  const diferenca = trabalhado - previsto

  // ─── A TOLERÂNCIA DO ART. 58 §1º ──────────────────────────────────────────
  //
  // São DOIS limites, e basta UM estourar: 5 minutos em cada batida e 10
  // somados no dia.
  const paresDeMarcacao = marcacoes.length / 2
  const dentroDoDia = Math.abs(diferenca) <= TOLERANCIA_DIARIA_MIN

  // O teto POR MARCAÇÃO só é verificável contra o horário contratual de cada
  // batida. Com ele, mede-se cada uma; sem ele, o módulo diz que não verificou
  // em vez de fingir que verificou.
  const previstas = v.previstas
  const podeVerificarPorMarcacao =
    Array.isArray(previstas) && previstas.length === marcacoes.length
  const dentroDeCadaMarcacao = podeVerificarPorMarcacao
    ? marcacoes.every((m, i) => Math.abs(m - previstas![i]) <= TOLERANCIA_POR_MARCACAO_MIN)
    : true

  const dentro = dentroDoDia && dentroDeCadaMarcacao

  // 🔴 ESTOUROU A TOLERÂNCIA? CONTA A TOTALIDADE, não só o que passou do limite.
  //
  // Súmula 366 do TST: "ultrapassado esse limite, é considerada como extra a
  // totalidade do tempo que exceder a jornada normal". Pagar apenas os minutos
  // acima de 10 é o erro clássico — e é o que vira reclamatória.
  const extra = !dentro && diferenca > 0 ? diferenca : 0
  const atraso = !dentro && diferenca < 0 ? -diferenca : 0

  return {
    trabalhadoMin: trabalhado,
    intervaloMin: intervalo,
    extraMin: extra,
    atrasoMin: atraso,
    noturnoMin: noturno,
    dentroDaTolerancia: dentro,
    porMarcacaoVerificado: podeVerificarPorMarcacao,
    falta: false,
    pendente: false,
    motivoPendencia: null,
    // Art. 71: acima de 6h, intervalo mínimo de 1h. O sistema não calcula a
    // indenização do intervalo suprimido — ele AVISA, porque descobrir isso no
    // fechamento do mês é tarde.
    intervaloIrregular:
      trabalhado > JORNADA_QUE_EXIGE_INTERVALO_MIN &&
      paresDeMarcacao > 1 &&
      intervalo < INTERVALO_MINIMO_LEGAL_MIN,
  }
}
