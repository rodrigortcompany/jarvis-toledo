/**
 * META DA VENDEDORA — progresso do mês e a frase que aparece com ele.
 *
 * REGRA (Rodrigo, 04/08/2026): "quero poder adicionar METAS. E quero que cada
 * vendedora veja uma msg MOTIVACIONAL de acordo com a meta. E pro Kaique e
 * Jefferson apareça uma frase também, pra motivar o TIME! A meta de cada
 * vendedora deve ficar em FUNIL DE VENDAS, superior (meta com barra de
 * progresso + frase motivacional)."
 *
 * ⚠️ A FRASE MUDA COM O DIA DO MÊS, não só com o percentual. "Bora!" no dia 2
 * com 5% é animador; a mesma frase no dia 28 com 5% é deboche. O que separa as
 * duas é o RITMO: quanto já deveria ter sido feito a esta altura do mês.
 *
 * ⚠️ NADA DE COBRANÇA DISFARÇADA. Nenhuma frase aqui culpa, ameaça ou compara
 * vendedoras entre si. Painel que humilha faz a pessoa parar de olhar, e um
 * painel que ninguém abre não motiva ninguém.
 */

export interface ProgressoMeta {
  /** Meta do mês em R$. `null` = não configurada. */
  meta: number | null
  /** Vendido no mês, em R$. */
  realizado: number
  /** 0..100+ (pode passar de 100 — bater 120% é notícia boa). */
  percentual: number
  /** Fração do mês já decorrida, 0..1. */
  ritmoEsperado: number
  /** Está no ritmo para bater? */
  noRitmo: boolean
  faixa: FaixaMeta
}

export type FaixaMeta = 'SEM_META' | 'COMECANDO' | 'ATRASADO' | 'NO_RITMO' | 'RETA_FINAL' | 'BATEU' | 'SUPEROU'

/** Dia do mês / dias do mês, a partir de 'YYYY-MM-DD'. */
export function fracaoDoMes(hojeISO: string): number {
  const [y, m, d] = hojeISO.slice(0, 10).split('-').map(Number)
  if (!y || !m || !d) return 0
  const diasNoMes = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return Math.min(1, Math.max(0, d / diasNoMes))
}

export function progressoMeta(meta: number | null, realizado: number, hojeISO: string): ProgressoMeta {
  const r = Number.isFinite(realizado) && realizado > 0 ? realizado : 0
  const ritmoEsperado = fracaoDoMes(hojeISO)

  if (meta == null || !Number.isFinite(meta) || meta <= 0) {
    return { meta: null, realizado: r, percentual: 0, ritmoEsperado, noRitmo: true, faixa: 'SEM_META' }
  }

  const percentual = Math.round((r / meta) * 1000) / 10
  const noRitmo = percentual / 100 >= ritmoEsperado

  let faixa: FaixaMeta
  if (percentual >= 120) faixa = 'SUPEROU'
  else if (percentual >= 100) faixa = 'BATEU'
  else if (ritmoEsperado >= 0.75) faixa = 'RETA_FINAL'
  else if (ritmoEsperado <= 0.2) faixa = 'COMECANDO'
  else faixa = noRitmo ? 'NO_RITMO' : 'ATRASADO'

  return { meta, realizado: r, percentual, ritmoEsperado, noRitmo, faixa }
}

/** Quanto falta em R$ (nunca negativo). */
export function faltaParaMeta(p: ProgressoMeta): number {
  if (p.meta == null) return 0
  return Math.max(0, Math.round((p.meta - p.realizado) * 100) / 100)
}

/**
 * Frase para a VENDEDORA. Recebe o primeiro nome porque falar com a pessoa é
 * diferente de falar sobre ela.
 */
export function fraseVendedora(p: ProgressoMeta, primeiroNome: string): { titulo: string; sub: string } {
  const nome = primeiroNome.trim() || 'você'
  const falta = brl(faltaParaMeta(p))

  switch (p.faixa) {
    case 'SEM_META':
      return {
        titulo: `Bom te ver, ${nome}!`,
        sub: 'Sua meta do mês ainda não foi definida — fale com o Kaique para acompanhar seu progresso por aqui.',
      }
    case 'SUPEROU':
      return {
        titulo: `${nome}, você passou da meta! 🚀`,
        sub: `${fmtPct(p.percentual)}% do mês. O que vier agora é lucro — e história pra contar.`,
      }
    case 'BATEU':
      return {
        titulo: `META BATIDA, ${nome}! 🎯`,
        sub: 'Mês fechado com o seu nome. Aproveita o embalo: cada venda daqui é a mais.',
      }
    case 'RETA_FINAL':
      return p.noRitmo
        ? { titulo: `Reta final, ${nome} — e você está lá!`, sub: `Faltam ${falta}. É pegar e fechar.` }
        : { titulo: `Reta final, ${nome}.`, sub: `Faltam ${falta}. Dá tempo: escolha os dois orçamentos mais quentes e vá neles hoje.` }
    case 'COMECANDO':
      return {
        titulo: `Mês novo, ${nome}. Bora!`,
        sub: p.realizado > 0 ? `Já saiu do zero: ${brl(p.realizado)} no bolso.` : 'A primeira venda é a que destrava o mês.',
      }
    case 'NO_RITMO':
      return { titulo: `No ritmo, ${nome}! 💪`, sub: `${fmtPct(p.percentual)}% da meta e faltam ${falta}. Mantém.` }
    default:
      return {
        titulo: `${nome}, dá pra virar.`,
        sub: `${fmtPct(p.percentual)}% da meta, faltam ${falta}. Um follow-up hoje vale mais que dez amanhã.`,
      }
  }
}

/**
 * Frase para quem OLHA O TIME (Kaique e Jefferson). Fala do conjunto: apontar
 * quem está atrás pelo nome no painel vira constrangimento público, não gestão.
 */
export function fraseTime(
  progressos: ProgressoMeta[],
  hojeISO: string,
  /**
   * Meta do time em R$ — a MESMA que a barra na tela está mostrando.
   *
   * 🔴 EXISTE POR CAUSA DE UM BUG REAL (Rodrigo, 05/08/2026, olhando o print):
   * a frase somava as metas individuais (R$ 750 mil) enquanto a barra usava a
   * meta da empresa (R$ 2 milhões). O mesmo cartão dizia "3,3% da meta" no
   * texto e "1,2%" no número grande, e o "faltam R$ 725.351" era contra uma
   * meta que a tela nem estava exibindo.
   *
   * ⚠️ Quem desenha a barra decide qual meta vale — e passa ela AQUI. Deixar
   * esta função escolher sozinha é o que criou duas verdades.
   *
   * `null`/omitido = soma das individuais (comportamento antigo, para quem
   * ainda não definiu meta da empresa).
   */
  metaTotalDaBarra?: number | null,
): { titulo: string; sub: string } {
  const comMeta = progressos.filter((p) => p.meta != null)
  const metaInformada = Number.isFinite(Number(metaTotalDaBarra)) && Number(metaTotalDaBarra) > 0
  if (comMeta.length === 0 && !metaInformada) {
    return {
      titulo: 'Time sem meta definida',
      sub: 'Configure a meta de cada vendedora em Cadências & Vendedoras — sem meta não há barra, nem placar.',
    }
  }

  const metaTotal = metaInformada ? Number(metaTotalDaBarra) : comMeta.reduce((a, p) => a + (p.meta ?? 0), 0)
  const feitoTotal = comMeta.reduce((a, p) => a + p.realizado, 0)
  const pct = metaTotal > 0 ? Math.round((feitoTotal / metaTotal) * 1000) / 10 : 0
  const bateram = comMeta.filter((p) => p.percentual >= 100).length
  const ritmo = fracaoDoMes(hojeISO)

  if (pct >= 100) {
    return {
      titulo: 'O TIME BATEU A META! 🏆',
      sub: `${brl(feitoTotal)} de ${brl(metaTotal)}${bateram > 0 ? ` · ${bateram} vendedora(s) no pódio` : ''}. Comemore alto — reconhecimento é o que faz repetir.`,
    }
  }
  if (pct / 100 >= ritmo) {
    return {
      titulo: 'Time no ritmo certo 💪',
      sub: `${fmtPct(pct)}% da meta com ${fmtPct(ritmo * 100)}% do mês corrido${bateram > 0 ? ` · ${bateram} já bateu` : ''}. Segure o passo.`,
    }
  }
  return {
    titulo: 'O time precisa de você hoje',
    sub: `${fmtPct(pct)}% da meta com ${fmtPct(ritmo * 100)}% do mês corrido. Faltam ${brl(Math.max(0, metaTotal - feitoTotal))} — vale sentar com quem está travado.`,
  }
}

function brl(n: number): string {
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
}

function fmtPct(n: number): string {
  return (Math.round(n * 10) / 10).toString().replace('.', ',')
}
