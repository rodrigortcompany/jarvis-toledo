/**
 * RECORTE DE PERÍODO dos relatórios.
 *
 * Vive no domínio, e não na página, porque a regra "fim exclusivo" precisa ser
 * a mesma em todo relatório — `noIntervalo` e `noPeriodo` já comparam
 * `>= ini && < fim`, e um dia a mais ou a menos aqui faria a virada do mês
 * contar duas vezes.
 *
 * Fuso da fábrica (-03:00) explícito: `new Date('2026-08-01')` ancora em UTC e
 * voltaria um dia no horário de Brasília.
 */
export interface Periodo {
  iniMs: number
  /** EXCLUSIVO — o último dia entra inteiro, o seguinte não. */
  fimMs: number
  rotulo: string
  de: string
  ate: string
}

const DIA = 86_400_000
const ehData = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(`${s}T12:00:00-03:00`))

function somaDias(iso: string, dias: number): string {
  return new Date(Date.parse(`${iso}T12:00:00-03:00`) + dias * DIA).toLocaleDateString('en-CA', {
    timeZone: 'America/Sao_Paulo',
  })
}

/**
 * Lê o par `?de=&ate=`. Qualquer coisa fora de YYYY-MM-DD cai no padrão de 30
 * dias — relatório é leitura, e URL torta não pode virar erro na tela.
 *
 * ⚠️ SEM CONSUMIDOR DE PRODUÇÃO desde 11/08/2026: a fusão dos painéis
 * comerciais deixou as pills (`intervaloPeriodo` + `periodoDoIntervalo`) como
 * recorte único da tela. Ela continua aqui porque é o construtor natural de
 * `Periodo` a partir de duas datas, e os testes de `periodoAnterior` a usam
 * como tal. Se um dia alguém for ligar um filtro `?de=&ate=` de novo, o lugar
 * é este — e vale lembrar por que ele saiu: dois jeitos de dizer "de quando até
 * quando" é como dois blocos da mesma tela olham recortes diferentes sem
 * ninguém perceber.
 */
export function periodoDoFiltro(de: string | undefined, ate: string | undefined, hojeISO: string): Periodo {
  const hoje = ehData(String(hojeISO)) ? hojeISO : new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })

  const dOk = de != null && ehData(de)
  const aOk = ate != null && ehData(ate)
  let dIni = dOk ? de! : somaDias(hoje, -30)
  let dFim = aOk ? ate! : hoje
  // Invertido é engano de digitação, não pedido de período vazio.
  if (dIni > dFim) [dIni, dFim] = [dFim, dIni]

  return {
    iniMs: Date.parse(`${dIni}T00:00:00-03:00`),
    fimMs: Date.parse(`${dFim}T00:00:00-03:00`) + DIA,
    rotulo: dOk || aOk ? `${dIni} a ${dFim}` : 'Últimos 30 dias',
    de: dIni,
    ate: dFim,
  }
}

/**
 * `data_tarefa` é `date` no banco e volta como '2026-08-01'. `Date.parse` disso
 * ancora em UTC, que no horário da fábrica é o dia ANTERIOR às 21h — a tarefa do
 * dia 1º cairia no mês passado. Meio-dia -03:00 põe a data no dia que ela diz ser,
 * imune a virada de fuso e a horário de verão.
 */
export const diaDaFabrica = (v: unknown): string | null => {
  if (v == null) return null
  const s = String(v)
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T12:00:00-03:00` : s
}

/** Arredonda pra 2 casas — mesma fórmula usada nos outros arquivos de domínio
 * (`round2` em area.ts/cmv.ts/dre.ts, `r2` em painel-comercial.ts). Cada
 * arquivo de domínio mantém a própria cópia local: não há um util cruzado
 * porque `src/domain/*` não importa entre si (confirmado via graphify — os 6
 * `round2` do projeto vivem isolados, um por arquivo). */
function round2(v: number): number {
  return Math.round(v * 100) / 100
}

/** `ms` de volta pra 'yyyy-mm-dd' no fuso da fábrica — inverso de
 * `Date.parse(...'-03:00')`, mesma timeZone que `somaDias` já usa acima. */
const fmtDataFabrica = (ms: number): string => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })

/**
 * Período imediatamente anterior, com a MESMA duração — é o "vs. período
 * anterior" que o Pipedrive Insights mostra nos KPIs (ex.: ▲ +R$ 1.807 no
 * valor médio de negócio ganho). `fimMs` do atual vira `fimMs` (exclusivo) do
 * anterior, então não sobra nem falta um dia entre os dois recortes.
 */
export function periodoAnterior(p: Periodo): Periodo {
  const dur = p.fimMs - p.iniMs
  const iniMs = p.iniMs - dur
  const fimMs = p.iniMs
  const de = fmtDataFabrica(iniMs)
  // `fimMs` é EXCLUSIVO (mesma regra do resto do arquivo) — o último dia
  // incluído é o instante um ms antes dele, não o próprio `fimMs`.
  const ate = fmtDataFabrica(fimMs - 1)
  return { iniMs, fimMs, de, ate, rotulo: `${de} a ${ate}` }
}

/**
 * Ponte entre o `Intervalo` das pills de período (`intervaloPeriodo` em
 * `@/domain/dashboard`, `fim` exclusivo em string) e o `Periodo` que os
 * indicadores novos consomem (`fimMs` exclusivo em ms + `ate` como último
 * dia INCLUÍDO). As duas convenções já tratam o fim como exclusivo — a
 * conversão é só de formato (string → ms, exclusivo → último dia incluído),
 * não de semântica. Sem essa ponte, o "vs. período anterior" dos KPIs não
 * funciona com as pills da tela que sobrevive.
 */
export function periodoDoIntervalo(i: { inicio: string; fim: string; rotulo: string }): Periodo {
  const iniMs = Date.parse(`${i.inicio}T00:00:00-03:00`)
  const fimMs = Date.parse(`${i.fim}T00:00:00-03:00`)
  return {
    iniMs,
    fimMs,
    rotulo: i.rotulo,
    de: i.inicio,
    // `ate` é o último dia INCLUÍDO — um ms antes do fim exclusivo, mesma
    // conta que `periodoAnterior` já faz logo abaixo.
    ate: fmtDataFabrica(fimMs - 1),
  }
}

/** Variação de um KPI contra o período anterior (Pipedrive Insights: "▲ +R$
 * 1.807 (13.22%)"). */
export interface Variacao {
  /** Diferença absoluta: atual − anterior. */
  delta: number
  /** Variação percentual. `null` quando não dá para dividir. */
  pct: number | null
  sentido: 'sobe' | 'desce' | 'igual'
}

export function variacao(atual: number, anterior: number): Variacao {
  const diff = atual - anterior
  const sentido: Variacao['sentido'] = diff > 0 ? 'sobe' : diff < 0 ? 'desce' : 'igual'
  // Sair de ZERO pra qualquer coisa não tem porcentagem: "não dá pra
  // dividir" é diferente de "não variou" (que seria pct 0, com anterior
  // != 0) e diferente de Infinity (matemático, mas ilegível na tela).
  // Mesmo princípio de `valorPorAtividadeGlobal`, que devolve null pra
  // zero atividades. O `delta` continua valendo — a tela mostra só ele.
  const pct = anterior === 0 ? null : round2((diff / anterior) * 100)
  return { delta: round2(diff), pct, sentido }
}

/**
 * Formata dias fracionários como o Pipedrive: "7 dias, 8 horas". Cada parte
 * (dias/horas) some quando é zero — "12 horas" e não "0 dias, 12 horas" — e
 * fica no singular quando vale 1.
 */
export function duracaoLegivel(dias: number): string {
  // Não finito (NaN/Infinity) ou negativo: o sistema não tem duração negativa
  // hoje, mas a função não pode inventar um texto pra um número que não faz
  // sentido — cai no mesmo '—' de "sem dado" do resto do painel.
  if (!Number.isFinite(dias) || dias < 0) return '—'
  // Zero É um número (zero negócios fechados no dia, p.ex.), mas "0 dias"
  // mente por omissão — o painel usa '—' pra "não há o que mostrar".
  if (dias === 0) return '—'

  let diasInt = Math.floor(dias)
  let horas = Math.round((dias - diasInt) * 24)
  // Arredondar as horas pode estourar pra 24 (ex.: 1.99 dias → 23.76h → 24h).
  // "1 dia, 24 horas" não existe: vira mais 1 dia inteiro, 0 horas.
  if (horas === 24) {
    diasInt += 1
    horas = 0
  }

  const partes: string[] = []
  if (diasInt > 0) partes.push(`${diasInt} ${diasInt === 1 ? 'dia' : 'dias'}`)
  if (horas > 0) partes.push(`${horas} ${horas === 1 ? 'hora' : 'horas'}`)
  // Sobra pra durações menores que ~30min, que arredondam pra 0 dias e 0
  // horas sem serem exatamente zero: mesma lógica do zero, nada pra mostrar.
  return partes.length > 0 ? partes.join(', ') : '—'
}
