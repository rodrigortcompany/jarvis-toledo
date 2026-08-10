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
