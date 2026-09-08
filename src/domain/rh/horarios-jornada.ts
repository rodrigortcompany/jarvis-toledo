/**
 * HORÁRIOS DE JORNADA — o que o formulário de cadastro de jornada valida e
 * calcula antes de gravar em `toledo_rh_jornadas.horarios`.
 *
 * 🔴 O FORMATO QUE ESTE MÓDULO GRAVA É O MESMO QUE `espelho-ponto.ts` LÊ. A
 * chave de cada dia é '0' (domingo) a '6' (sábado) — a mesma que `previstoDoDia`
 * usa para indexar `jornada.horarios[String(diaSemana)]` — e um dia sem
 * trabalho SAI do objeto em vez de virar `{entrada: null, ...}`. Gravar a
 * chave com nulos faria `previstoDoDia` classificar o dia como INCOMPLETO
 * (dado furado) em vez de FOLGA (descanso de verdade), e ele apareceria como
 * "cadastro incompleto" para sempre — os dois estados já são distinguidos lá;
 * esta escrita só precisa respeitar a mesma fronteira.
 *
 * ⚠️ SEM I/O.
 */

import { minutosDoRelogio, relogioDeMinutos } from '@/domain/rh/jornada'

export const DIAS_SEMANA = [
  { indice: '0', nome: 'Domingo', curto: 'Dom' },
  { indice: '1', nome: 'Segunda-feira', curto: 'Seg' },
  { indice: '2', nome: 'Terça-feira', curto: 'Ter' },
  { indice: '3', nome: 'Quarta-feira', curto: 'Qua' },
  { indice: '4', nome: 'Quinta-feira', curto: 'Qui' },
  { indice: '5', nome: 'Sexta-feira', curto: 'Sex' },
  { indice: '6', nome: 'Sábado', curto: 'Sáb' },
] as const

/** O que o formulário manda, por dia. Campo vazio (ou ausente) = não trabalha. */
export interface HorarioDoFormulario {
  entrada?: string | null
  saidaAlmoco?: string | null
  voltaAlmoco?: string | null
  saida?: string | null
}

export type ProblemaJornada = { dia: string; erro: string }

/** `true` quando o campo tem texto (mesmo que inválido) — vazio/ausente é outra coisa. */
function preenchido(v: string | null | undefined): boolean {
  return String(v ?? '').trim() !== ''
}

/**
 * Põe entrada→saída do almoço→volta do almoço→saída na mesma linha do tempo,
 * somando 1440 (24h) a cada campo que ficou ATRÁS do anterior — é como um
 * turno vira o dia (22:00→06:00) sem os minutos ficarem negativos.
 */
function ajustarLinhaDoTempo(valores: number[]): number[] {
  const ajustados = [valores[0]]
  for (let i = 1; i < valores.length; i++) {
    let v = valores[i]
    while (v < ajustados[i - 1]) v += 1440
    ajustados.push(v)
  }
  return ajustados
}

/**
 * Minutos trabalhados no dia, a partir dos quatro horários já em minutos.
 *
 * `null` quando o par de almoço está invertido (volta antes da saída para o
 * almoço). 🔴 ISSO NUNCA SE RESOLVE SOMANDO 1440: um intervalo de almoço não
 * atravessa a meia-noite — diferente da entrada/saída do turno, que pode.
 * "Consertar" a conta aqui esconderia um horário digitado errado atrás de um
 * número que parece normal. Quem chama decide o que fazer com o `null`:
 * `validarDia` vira erro; `minutosPrevistos` vira 0 (é só o preview enquanto a
 * pessoa ainda está digitando, a validação de verdade é a outra função).
 */
function minutosDoTurno(entrada: number, saidaAlmoco: number | null, voltaAlmoco: number | null, saida: number): number | null {
  if (saidaAlmoco == null || voltaAlmoco == null) {
    const saidaAjustada = saida < entrada ? saida + 1440 : saida
    return saidaAjustada - entrada
  }
  if (voltaAlmoco < saidaAlmoco) return null
  const [e, sa, va, s] = ajustarLinhaDoTempo([entrada, saidaAlmoco, voltaAlmoco, saida])
  return sa - e + (s - va)
}

/**
 * Minutos previstos num dia, a partir do horário do formulário. `0` = folga
 * — e também dado incompleto ou inválido, porque esta função é só o preview
 * ao lado de cada dia enquanto a pessoa digita. Quem barra o salvamento com o
 * erro certo é `validarHorarios`.
 */
export function minutosPrevistos(h: HorarioDoFormulario | undefined): number {
  const entrada = minutosDoRelogio(h?.entrada)
  const saida = minutosDoRelogio(h?.saida)
  if (entrada == null || saida == null) return 0
  const saidaAlmoco = minutosDoRelogio(h?.saidaAlmoco)
  const voltaAlmoco = minutosDoRelogio(h?.voltaAlmoco)
  if ((saidaAlmoco == null) !== (voltaAlmoco == null)) return 0 // almoço pela metade
  return minutosDoTurno(entrada, saidaAlmoco, voltaAlmoco, saida) ?? 0
}

type DiaValidado = { ok: true; horario: HorarioDoFormulario | null; minutos: number } | { ok: false; erro: string }

/** Valida e apura UM dia. As regras completas estão no cabeçalho de `validarHorarios`. */
function validarDia(h: HorarioDoFormulario | undefined): DiaValidado {
  const entradaTxt = h?.entrada
  const saidaAlmocoTxt = h?.saidaAlmoco
  const voltaAlmocoTxt = h?.voltaAlmoco
  const saidaTxt = h?.saida

  // Hora inválida é erro SEMPRE — mesmo campo digitado errado que "sobraria"
  // como folga não pode passar batido; a pessoa quis preencher e errou.
  const nomeados: [string, string | null | undefined][] = [
    ['entrada', entradaTxt],
    ['saída do almoço', saidaAlmocoTxt],
    ['volta do almoço', voltaAlmocoTxt],
    ['saída', saidaTxt],
  ]
  for (const [nome, valor] of nomeados) {
    if (preenchido(valor) && minutosDoRelogio(valor) == null) {
      return { ok: false, erro: `Horário de ${nome} inválido.` }
    }
  }

  const temEntrada = preenchido(entradaTxt)
  const temSaida = preenchido(saidaTxt)
  const temSaidaAlmoco = preenchido(saidaAlmocoTxt)
  const temVoltaAlmoco = preenchido(voltaAlmocoTxt)

  if (!temEntrada && !temSaida && !temSaidaAlmoco && !temVoltaAlmoco) {
    return { ok: true, horario: null, minutos: 0 } // FOLGA — nenhum campo preenchido
  }
  if (temEntrada !== temSaida) {
    return { ok: false, erro: 'Entrada e saída são obrigatórias juntas.' }
  }
  if (temSaidaAlmoco !== temVoltaAlmoco) {
    return { ok: false, erro: 'O horário de almoço precisa dos dois horários (saída e volta), ou nenhum dos dois.' }
  }
  if (!temEntrada) {
    // Só resta: almoço preenchido sozinho, sem entrada nem saída do dia.
    return { ok: false, erro: 'O horário de almoço sozinho não define o dia — informe também a entrada e a saída.' }
  }

  const entrada = minutosDoRelogio(entradaTxt)!
  const saida = minutosDoRelogio(saidaTxt)!
  const saidaAlmoco = temSaidaAlmoco ? minutosDoRelogio(saidaAlmocoTxt)! : null
  const voltaAlmoco = temVoltaAlmoco ? minutosDoRelogio(voltaAlmocoTxt)! : null

  const minutos = minutosDoTurno(entrada, saidaAlmoco, voltaAlmoco, saida)
  if (minutos == null) {
    return { ok: false, erro: 'A volta do almoço não pode ser antes da saída para o almoço.' }
  }

  // Regrava formatado (relogioDeMinutos) em vez do texto bruto: "8:00" digitado
  // vira "08:00" — os valores já passaram por minutosDoRelogio, então a volta
  // é sempre a mesma hora, só com a máscara consistente.
  const horario: HorarioDoFormulario = { entrada: relogioDeMinutos(entrada), saida: relogioDeMinutos(saida) }
  if (saidaAlmoco != null && voltaAlmoco != null) {
    horario.saidaAlmoco = relogioDeMinutos(saidaAlmoco)
    horario.voltaAlmoco = relogioDeMinutos(voltaAlmoco)
  }
  return { ok: true, horario, minutos }
}

/**
 * Valida a jornada inteira (os sete dias) e devolve o que gravar.
 *
 * Regras, cada uma com teste que morde em `horarios-jornada.test.ts`:
 * - dia com os quatro campos vazios é FOLGA e sai do objeto gravado;
 * - entrada e saída são obrigatórias juntas;
 * - o almoço é os dois horários ou nenhum;
 * - hora inválida é erro, nunca vira meia-noite (`minutosDoRelogio`);
 * - saída antes da entrada só é válida como turno virado (soma 1440 min);
 * - volta do almoço antes da saída do almoço é erro SEMPRE, mesmo em dia de
 *   turno virado — um intervalo de almoço não atravessa a meia-noite;
 * - `cargaSemanalMin` é a soma dos sete dias;
 * - jornada sem NENHUM dia preenchido é erro.
 */
export function validarHorarios(
  form: Record<string, HorarioDoFormulario>,
):
  | { ok: true; horarios: Record<string, HorarioDoFormulario>; cargaSemanalMin: number }
  | { ok: false; problemas: ProblemaJornada[] } {
  const problemas: ProblemaJornada[] = []
  const horarios: Record<string, HorarioDoFormulario> = {}
  let cargaSemanalMin = 0
  let algumDiaDeTrabalho = false

  for (const dia of DIAS_SEMANA) {
    const resultado = validarDia(form[dia.indice])
    if (!resultado.ok) {
      problemas.push({ dia: dia.nome, erro: resultado.erro })
      continue
    }
    if (resultado.horario == null) continue // folga: nada grava
    algumDiaDeTrabalho = true
    horarios[dia.indice] = resultado.horario
    cargaSemanalMin += resultado.minutos
  }

  if (problemas.length > 0) return { ok: false, problemas }
  if (!algumDiaDeTrabalho) {
    return { ok: false, problemas: [{ dia: '', erro: 'Uma jornada precisa de pelo menos um dia de trabalho.' }] }
  }
  return { ok: true, horarios, cargaSemanalMin }
}
