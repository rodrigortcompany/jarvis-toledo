/**
 * ESPELHO DE PONTO — monta, para um dia da semana e um conjunto de marcações,
 * o que `apurarDia` (jornada.ts) precisa para julgar o dia.
 *
 * 🔴 ESTE MÓDULO NÃO JULGA NADA. Quem decide se um dia está dentro da
 * tolerância, se é falta ou se ficou pendente é `apurarDia` — a lei mora lá.
 * Aqui só se decide COMO alimentar aquela função a partir do que está
 * cadastrado (a jornada) e do que foi batido (as marcações), e essa decisão
 * já muda o resultado: ver `previstoDoDia`.
 *
 * ⚠️ SEM I/O.
 */

import { minutosDoRelogio, relogioDeMinutos, NOTURNO_INICIO_MIN, NOTURNO_FIM_MIN, type DiaApurado } from '@/domain/rh/jornada'

/**
 * Mesmo formato de `toledo_rh_jornadas.horarios[dia]` — tipado aqui de novo
 * (e não importado de `shared.ts`) porque aquele arquivo é da camada de
 * página (`server-only`, faz select no banco); este módulo é domínio puro e
 * não deve depender de código que faz I/O, mesmo que só no tipo.
 */
export interface HorarioDoDia {
  entrada?: string | null
  saidaAlmoco?: string | null
  voltaAlmoco?: string | null
  saida?: string | null
}

export interface PrevistoDoDia {
  previstoMin: number
  intervaloPrevistoMin: number
  /** Os 4 horários contratuais em minutos, na ordem das marcações — só quando TODOS existem. */
  previstas: number[] | null
}

/**
 * Converte o horário cadastrado do dia da semana no que `apurarDia` precisa.
 *
 * 🔴 `previstas` SÓ SAI PREENCHIDO COM OS QUATRO HORÁRIOS. `apurarDia` usa
 * `previstas` para checar o teto de 5 min POR MARCAÇÃO (art. 58 §1º), e isso
 * exige saber o horário contratual de CADA batida. Um dia de turno corrido
 * (só entrada e saída cadastradas, sem intervalo) não tem de onde tirar as
 * outras duas — inventá-las com o meio do expediente seria dado que não
 * existe no cadastro, e é exatamente o que este sistema se recusa a fazer
 * (ver o cabeçalho de `apurarDia`).
 */
export function previstoDoDia(h: HorarioDoDia | undefined): PrevistoDoDia {
  const entrada = minutosDoRelogio(h?.entrada)
  const saidaAlmoco = minutosDoRelogio(h?.saidaAlmoco)
  const voltaAlmoco = minutosDoRelogio(h?.voltaAlmoco)
  const saida = minutosDoRelogio(h?.saida)

  if (entrada != null && saidaAlmoco != null && voltaAlmoco != null && saida != null) {
    return {
      previstoMin: saidaAlmoco - entrada + (saida - voltaAlmoco),
      intervaloPrevistoMin: voltaAlmoco - saidaAlmoco,
      previstas: [entrada, saidaAlmoco, voltaAlmoco, saida],
    }
  }
  // Turno corrido: dá para saber quanto se espera trabalhar, mas não o teto
  // por marcação — só há 2 horários contratuais, não 4. Só conta como turno
  // corrido quando os DOIS campos de almoço estão limpos (nenhum dos dois
  // preenchido) — um só dos dois presente é cadastro incompleto, não turno
  // corrido, e daria para inventar a metade que falta calculando às cegas.
  if (entrada != null && saida != null && saidaAlmoco == null && voltaAlmoco == null) {
    return { previstoMin: saida - entrada, intervaloPrevistoMin: 0, previstas: null }
  }
  // Sem horário nenhum para este dia da semana (folga dentro da jornada), OU
  // cadastro incompleto (só 1 ou 3 dos 4 campos preenchidos): nos dois casos
  // o previsto é desconhecido, e `previstoMin: 0` é o que `apurarDia` espera
  // para folga (ver o comentário do parâmetro em jornada.ts) — para o
  // cadastro incompleto, é honesto o bastante: zero não afirma nada que o
  // cadastro não confirma.
  return { previstoMin: 0, intervaloPrevistoMin: 0, previstas: null }
}

/**
 * `previstas` só entra em `apurarDia` quando o NÚMERO de marcações do dia bate
 * com o número de horários contratuais — os quatro contratuais não servem
 * para conferir, por exemplo, duas marcações batidas (jornada incompleta no
 * dia). `apurarDia` já ignora um array de tamanho errado, mas decidir aqui
 * deixa explícito que a tela sabe da regra, em vez de contar com o defensivo
 * de dentro da função.
 */
export function previstasParaApurar(previsto: PrevistoDoDia, totalMarcacoes: number): number[] | undefined {
  return previsto.previstas && previsto.previstas.length === totalMarcacoes ? previsto.previstas : undefined
}

/** Todo dia do mês "AAAA-MM", com o dia da semana (0=domingo..6=sábado — a chave de `horarios`). */
export function diasDoMes(mes: string): { data: string; diaSemana: number }[] {
  const [ano, mesNum] = mes.split('-').map(Number)
  // UTC de propósito: contar dias de um mês e o dia da semana de cada um não
  // pode depender do fuso do processo que roda o servidor — meio-dia local
  // vira dia certo em qualquer fuso, mas dia 1 às 00:00 local, interpretado
  // como UTC por engano, poderia escorregar para o mês anterior.
  const totalDias = new Date(Date.UTC(ano, mesNum, 0)).getUTCDate()
  const dias: { data: string; diaSemana: number }[] = []
  for (let d = 1; d <= totalDias; d++) {
    dias.push({
      data: `${ano}-${String(mesNum).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      diaSemana: new Date(Date.UTC(ano, mesNum - 1, d)).getUTCDay(),
    })
  }
  return dias
}

/** "08:00–12:00, 13:00–17:05" — pareia as marcações; a última sobra sozinha se o total for ímpar. */
export function formatarMarcacoes(marcacoes: number[]): string {
  if (marcacoes.length === 0) return '—'
  const ordenadas = [...marcacoes].sort((a, b) => a - b)
  const partes: string[] = []
  for (let i = 0; i < ordenadas.length; i += 2) {
    const saida = ordenadas[i + 1]
    partes.push(saida != null ? `${relogioDeMinutos(ordenadas[i])}–${relogioDeMinutos(saida)}` : relogioDeMinutos(ordenadas[i]))
  }
  return partes.join(', ')
}

/** minutos → "8h30". Nunca fração decimal — ponto não se bate em meia hora e meio. */
export function horas(min: number): string {
  const sinal = min < 0 ? '-' : ''
  const abs = Math.round(Math.abs(min))
  return `${sinal}${Math.floor(abs / 60)}h${String(abs % 60).padStart(2, '0')}`
}

/**
 * Dia PENDENTE (marcação ímpar) cuja marcação sobrando cai em horário
 * noturno — candidato a turno que virou o dia: a entrada da véspera ou a
 * saída do dia seguinte, gravada sob a data em que o relógio bateu, não sob a
 * data do turno (ver a nota em `marcacoes-para-gravar.ts` e no AFD: o parser
 * grava `dia`/`minuto` exatamente como veio na linha, sem juntar o turno).
 *
 * 🔴 SÓ LEVANTA A SUSPEITA, NÃO REMONTA. Juntar esta marcação com a do dia
 * vizinho é decidir qual par pertence a qual turno — decisão de jornada, não
 * de exibição — e fica para outra task. Esta função existe para a tela não
 * silenciar o caso mais comum de pendência.
 */
export function suspeitaTurnoVirado(apurado: DiaApurado, marcacoes: number[]): boolean {
  return apurado.pendente && marcacoes.some((m) => m >= NOTURNO_INICIO_MIN || m < NOTURNO_FIM_MIN)
}
