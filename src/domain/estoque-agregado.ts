/**
 * ESTOQUE AGREGADO — a conta única de "abaixo do mínimo".
 *
 * Extraída de `dashboardEstoque` (`app/painel/dashboards/metricas.ts`) sem
 * mudar regra, para a parede da fábrica e o dashboard de estoque não
 * discordarem sobre qual material precisa de reposição.
 */

export interface LinhaMaterial {
  nome: string
  categoria: string
  /** kg, un ou m2 — a visão geral da parede soma o estoque por categoria NA unidade de cada uma. */
  unidade?: string | null
  estoque_atual: number | string | null
  min_kg: number | string | null
}

export interface MaterialAbaixoDoMinimo {
  nome: string
  categoria: string
  estoque: number
  minimo: number
}

/**
 * Abaixo é ESTRITAMENTE menor que o mínimo. Material sem mínimo cadastrado não
 * entra — sem régua, "abaixo" não quer dizer nada.
 */
export function materiaisAbaixoDoMinimo(mats: LinhaMaterial[]): MaterialAbaixoDoMinimo[] {
  return mats
    .filter((m) => m.min_kg != null && Number(m.estoque_atual) < Number(m.min_kg))
    .map((m) => ({ nome: m.nome, categoria: m.categoria, estoque: Number(m.estoque_atual), minimo: Number(m.min_kg) }))
}

/**
 * Quantos materiais têm mínimo cadastrado — o MESMO critério de
 * `materiaisAbaixoDoMinimo` (`min_kg` não nulo).
 *
 * 🔴 Existe para separar "tudo acima do mínimo" de "ninguém cadastrou mínimo".
 * Com zero réguas, zero abaixo é verdade vazia, e a parede pintava a frase de
 * estoque em dia em verde numa fábrica que nunca preencheu um mínimo.
 */
export function materiaisComMinimo(mats: LinhaMaterial[]): number {
  return mats.filter((m) => m.min_kg != null).length
}

/**
 * A ordem da lista CURTA da parede, onde só cabem alguns nomes: quem tem a
 * menor fração do mínimo primeiro; no empate, quem falta mais quilo.
 *
 * Por que proporção e não quilo faltando: 3.000 kg a menos numa bobina de
 * mínimo 20.000 é folga; 3.000 kg a menos numa de mínimo 4.000 é quase parar.
 * O desempate por quilo resolve o caso comum de hoje — várias bobinas zeradas —
 * pondo a de maior consumo em cima.
 */
export function maisUrgentesPrimeiro(baixos: MaterialAbaixoDoMinimo[]): MaterialAbaixoDoMinimo[] {
  const fracao = (m: MaterialAbaixoDoMinimo) => (m.minimo > 0 ? m.estoque / m.minimo : 0)
  return [...baixos].sort(
    (a, b) => fracao(a) - fracao(b) || b.minimo - b.estoque - (a.minimo - a.estoque) || a.nome.localeCompare(b.nome, 'pt-BR'),
  )
}
