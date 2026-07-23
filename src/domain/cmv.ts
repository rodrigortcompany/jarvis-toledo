// CMV valorizado: converte o consumo de material (qtd) em R$ usando o custo
// unitário — snapshot do momento do consumo (fiel) ou o custo médio atual como
// fallback. SEM I/O.

const round2 = (n: number) => Math.round(n * 100) / 100

export interface LinhaConsumo {
  qtd: number
  /** Custo unitário (snapshot no consumo, ou fallback). null = material sem custo → linha vale 0. */
  custoUnit: number | null
}

/** Valor de uma linha de consumo (qtd × custo). Sem custo → 0. */
export function valorConsumo(linha: LinhaConsumo): number {
  return linha.custoUnit != null && Number.isFinite(linha.custoUnit) ? round2(linha.qtd * linha.custoUnit) : 0
}

/** CMV total = soma das linhas valorizadas (2 casas). */
export function cmvTotal(linhas: LinhaConsumo[]): number {
  return round2(linhas.reduce((a, l) => a + valorConsumo(l), 0))
}

/** Nº de linhas sem custo (material sem custo cadastrado) — para avisar o usuário. */
export function linhasSemCusto(linhas: LinhaConsumo[]): number {
  return linhas.filter((l) => l.custoUnit == null).length
}

/** Custo por m² = CMV ÷ área (null se área ≤ 0). */
export function custoPorM2(cmv: number, area: number): number | null {
  return area > 0 ? round2(cmv / area) : null
}
