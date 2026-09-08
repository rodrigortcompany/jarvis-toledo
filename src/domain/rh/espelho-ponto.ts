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

/**
 * `FOLGA` — a jornada existe e ESCOLHE não ter nada neste dia da semana
 * (nenhum dos 4 campos preenchido). Previsto zero é a resposta CERTA.
 *
 * `INCOMPLETO` — alguém preencheu o dia pela metade (1 ou 3 campos, ou 2
 * campos que não formam o par limpo entrada+saída). 🔴 NÃO existe tela de
 * CRUD de jornada neste sistema (só leitura) — cadastro assim só chega ao
 * banco por script ou update manual, e É plausível na prática. Isto NÃO é
 * folga: é dado furado, e a tela precisa dizer isso, não tratar como zero.
 *
 * `PREVISTO` — turno corrido (entrada+saída limpos, sem os dois campos de
 * almoço) ou jornada completa (os 4 campos): `previstoMin` é um número em que
 * dá para confiar.
 */
export type StatusPrevisto = 'FOLGA' | 'INCOMPLETO' | 'PREVISTO'

export interface PrevistoDoDia {
  status: StatusPrevisto
  previstoMin: number
  intervaloPrevistoMin: number
  /** Os 4 horários contratuais em minutos, na ordem das marcações — só quando `status === 'PREVISTO'` com os 4 campos. */
  previstas: number[] | null
}

/**
 * Converte o horário cadastrado do dia da semana no que `apurarDia` precisa.
 *
 * 🔴 `FOLGA` E `INCOMPLETO` NÃO PODEM SAIR INDISTINGUÍVEIS. Os dois carregam
 * `previstoMin: 0` porque `apurarDia` exige um número e 0 é o único valor que
 * não inventa uma jornada que ninguém confirmou — mas são estados DIFERENTES,
 * e quem usa este retorno (a tela) tem que tratar cada um do seu jeito: folga
 * é normal; incompleto é defeito de cadastro que precisa aparecer como tal,
 * nunca como "folga" nem virar "hora extra" fabricada quando a pessoa
 * trabalhou normalmente naquele dia (achado da revisão, 07/09/2026 — antes
 * disso os dois caíam no mesmo retorno, e um dia bem trabalhado com jornada
 * mal cadastrada aparecia como "folga" e "Extra: 8h00" ao mesmo tempo).
 *
 * `previstas` SÓ SAI PREENCHIDO COM OS QUATRO HORÁRIOS. `apurarDia` usa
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
  const preenchidos = [entrada, saidaAlmoco, voltaAlmoco, saida].filter((v) => v != null).length

  if (preenchidos === 4) {
    return {
      status: 'PREVISTO',
      previstoMin: saidaAlmoco! - entrada! + (saida! - voltaAlmoco!),
      intervaloPrevistoMin: voltaAlmoco! - saidaAlmoco!,
      previstas: [entrada!, saidaAlmoco!, voltaAlmoco!, saida!],
    }
  }
  // Turno corrido: só conta como tal quando os DOIS campos de almoço estão
  // limpos (nenhum preenchido) — combinado com `preenchidos === 4` acima e
  // `preenchidos === 0` abaixo, sobra exatamente o par entrada+saída puro.
  if (preenchidos === 2 && entrada != null && saida != null) {
    return { status: 'PREVISTO', previstoMin: saida - entrada, intervaloPrevistoMin: 0, previstas: null }
  }
  if (preenchidos === 0) {
    return { status: 'FOLGA', previstoMin: 0, intervaloPrevistoMin: 0, previstas: null }
  }
  // Sobrou 1 ou 3 campos preenchidos, ou 2 que não são o par entrada+saída
  // (ex.: só os dois horários de almoço, sem entrada nem saída) — cadastro
  // FURADO, nunca folga.
  return { status: 'INCOMPLETO', previstoMin: 0, intervaloPrevistoMin: 0, previstas: null }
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

/**
 * Os dias do mês que já podem ter acontecido — do dia 1 até `hoje` (inclusive),
 * nunca além.
 *
 * 🔴 ACHADO DA REVISÃO FINAL (08/09/2026): sem este corte, um mês CORRENTE
 * aberto no dia 8 mostrava linha (e falta) para o dia 30 também — `diasDoMes`
 * devolve o mês inteiro de propósito (é usado para desenhar a tabela toda de
 * um mês JÁ FECHADO), e `apurarDia` com zero marcações e `previstoMin > 0`
 * devolve `falta: true` sem saber que aquele dia é amanhã. Cortar a LISTA
 * aqui — em vez de esconder a falta linha a linha depois — evita a tabela ter
 * uma linha para um dia que ainda não existiu.
 *
 * Comparação por string funciona porque as duas datas chegam no mesmo formato
 * "AAAA-MM-DD" (zero à esquerda) — mesmo truque já usado nas queries de
 * `.gte('dia', ...)` da página.
 */
export function diasAteHoje(mes: string, hoje: string): { data: string; diaSemana: number }[] {
  return diasDoMes(mes).filter((d) => d.data <= hoje)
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

/**
 * Como a Situação do dia deve rotular a tolerância do art. 58 §1º.
 *
 * `FORA` — pelo menos um dos dois tetos furou. O teto DIÁRIO (10 min) é
 * verificado SEMPRE, com ou sem os horários contratuais; o teto POR MARCAÇÃO
 * (5 min) só quando `apurarDia` recebeu `previstas`. `dentroDaTolerancia`
 * falso já significa que um dos dois — no mínimo o diário, que é sempre
 * checado — furou. Por isso `FORA` vem ANTES de olhar `porMarcacaoVerificado`.
 *
 * `PARCIAL` — o dia passou no que deu para checar (o teto diário), mas o teto
 * por marcação não pôde ser verificado. `previstasParaApurar` só entrega
 * `previstas` a `apurarDia` quando `previstas.length === totalMarcacoes`, e
 * isso falha por duas causas independentes: (1) a jornada não tem os 4
 * horários contratuais do dia (turno corrido, cadastro pela metade), ou
 * (2) a jornada TEM os quatro horários, mas quem bateu o ponto usou um número
 * de marcações diferente do esperado (esqueceu o intervalo, por exemplo). Nos
 * dois casos não dá para casar cada marcação com o horário que ela deveria
 * cumprir — é uma resposta HONESTA, não "tudo certo".
 *
 * `DENTRO` — os dois tetos foram checados e os dois passaram.
 *
 * 🔴 ACHADO DA REVISÃO (07/09/2026): a primeira versão desta regra mostrava
 * `PARCIAL` sempre que `porMarcacaoVerificado` era falso, mesmo com o dia já
 * fora da tolerância — rebaixando uma violação CONFIRMADA (o teto diário,
 * sempre verificado, já tinha furado) para um "talvez". `!dentroDaTolerancia`
 * checado primeiro fecha essa saída.
 */
export function situacaoTolerancia(
  apurado: Pick<DiaApurado, 'dentroDaTolerancia' | 'porMarcacaoVerificado'>,
): 'FORA' | 'PARCIAL' | 'DENTRO' {
  if (!apurado.dentroDaTolerancia) return 'FORA'
  if (!apurado.porMarcacaoVerificado) return 'PARCIAL'
  return 'DENTRO'
}

/** Mesmos tipos do check da migration 071 (`toledo_rh_ocor_tipo_ck`). */
export type TipoOcorrencia = 'FALTA' | 'ATESTADO' | 'FERIAS' | 'LICENCA' | 'SUSPENSAO' | 'FOLGA' | 'AFASTAMENTO'

/** Mesmo período de `toledo_rh_ocorrencias` — "AAAA-MM-DD", fechado nas duas pontas (`fim` incluso). */
export interface OcorrenciaPeriodo {
  tipo: TipoOcorrencia
  inicio: string
  fim: string
}

/** A ocorrência (se houver) que cobre este dia — `null` quando nenhuma bate. */
export function ocorrenciaDoDia(dia: string, ocorrencias: OcorrenciaPeriodo[]): OcorrenciaPeriodo | null {
  return ocorrencias.find((o) => dia >= o.inicio && dia <= o.fim) ?? null
}

/** Dia fora do período em que a pessoa estava empregada — antes da admissão, ou depois do desligamento. */
export function foraDoVinculo(dia: string, admissao: string, demissao: string | null): boolean {
  return dia < admissao || (demissao != null && dia > demissao)
}

/**
 * A `falta` que `apurarDia` derivou de "zero marcação, previsto > 0" merece
 * mesmo contar no KPI e no badge da linha?
 *
 * 🔴 ACHADO DA REVISÃO FINAL (08/09/2026): aquela heurística não sabe de
 * vínculo nem de ocorrência registrada — um funcionário admitido dia 15
 * aparecia com falta nos 14 dias antes de existir na empresa, e quem tirou
 * férias o mês inteiro aparecia com uma falta por dia de férias. As duas
 * causas (fora do vínculo, ocorrência) competem pela mesma pergunta — "esse
 * dia é contável?" — e por isso são checadas juntas aqui: resolver só uma
 * deixaria a outra furando pela porta ao lado.
 *
 * Ocorrência tipo `FALTA` NÃO vira "não conta": é o próprio RH registrando que
 * a pessoa faltou, e escondê-la do total inverteria o defeito (uma falta de
 * verdade sumindo do KPI). A tela mostra o rótulo da ocorrência em qualquer
 * caso — inclusive quando é `FALTA` — então nada fica escondido; só o
 * DUPLICADO (badge genérico "falta" por cima do badge da ocorrência) é que não
 * aparece duas vezes — isso é decisão de render, não desta função.
 */
export function contaComoFalta(
  falta: boolean,
  ctx: { foraDoVinculo: boolean; ocorrencia: OcorrenciaPeriodo | null },
): boolean {
  if (!falta) return false
  if (ctx.foraDoVinculo) return false
  if (ctx.ocorrencia && ctx.ocorrencia.tipo !== 'FALTA') return false
  return true
}

export interface ResumoMensal {
  trabalhadoMin: number
  extraMin: number
  atrasoMin: number
  noturnoMin: number
  faltas: number
  pendentes: number
}

/**
 * Soma o mês inteiro para o rodapé da tela.
 *
 * `contaExtraAtraso` decide, LINHA A LINHA, se o extra/atraso daquele dia
 * entra na soma. Precisa ser `false` sempre que a tela também esconde o
 * número na linha — sem jornada, ou jornada `INCOMPLETO` naquele dia — senão
 * o total do rodapé mostraria minutos que NENHUMA linha da tabela confirma:
 * o mesmo defeito de "número errado com cara de número certo" que motivou a
 * task inteira, só que no total em vez de na linha.
 *
 * Trabalhado, noturno e pendentes NÃO dependem do previsto — vêm só das
 * marcações — e por isso somam sempre, mesmo em dias sem jornada conhecida
 * (ver `DiaApurado`: `trabalhadoMin`/`noturnoMin`/`pendente` são aritmética
 * pura sobre as marcações).
 *
 * `contaFalta` segue o MESMO padrão de `contaExtraAtraso` — decidido linha a
 * linha por quem chama (`contaComoFalta`, acima), nunca lido direto de
 * `apurado.falta` aqui dentro. 🔴 ACHADO DA REVISÃO FINAL: `apurado.falta` é
 * só "zero marcação, previsto > 0" — não sabe de dia futuro, de vínculo nem de
 * ocorrência (férias, atestado…), e somar ele cru contava dia que ainda não
 * aconteceu e mês inteiro de férias como falta.
 */
export function resumoMensal(
  linhas: { apurado: DiaApurado; contaExtraAtraso: boolean; contaFalta: boolean }[],
): ResumoMensal {
  return linhas.reduce<ResumoMensal>(
    (acc, l) => ({
      trabalhadoMin: acc.trabalhadoMin + l.apurado.trabalhadoMin,
      extraMin: acc.extraMin + (l.contaExtraAtraso ? l.apurado.extraMin : 0),
      atrasoMin: acc.atrasoMin + (l.contaExtraAtraso ? l.apurado.atrasoMin : 0),
      noturnoMin: acc.noturnoMin + l.apurado.noturnoMin,
      faltas: acc.faltas + (l.contaFalta ? 1 : 0),
      pendentes: acc.pendentes + (l.apurado.pendente ? 1 : 0),
    }),
    { trabalhadoMin: 0, extraMin: 0, atrasoMin: 0, noturnoMin: 0, faltas: 0, pendentes: 0 },
  )
}
