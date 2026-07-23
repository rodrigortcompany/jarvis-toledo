// DRE gerencial (Demonstração do Resultado) — o placar do mês. A partir de
// receita, deduções (impostos), CMV real e despesas classificadas. SEM I/O.

const round2 = (n: number) => Math.round(n * 100) / 100
const pct = (parte: number, total: number) => (total > 0 ? Math.round((parte / total) * 1000) / 10 : 0)

export interface EntradaDRE {
  receitaBruta: number
  deducoes: number // impostos sobre venda + devoluções (rascunho até o fiscal)
  cmv: number
  despOperacional: number
  despFinanceira: number
}

export interface DRE {
  receitaBruta: number
  deducoes: number
  receitaLiquida: number
  cmv: number
  margemBruta: number
  margemBrutaPct: number
  despOperacional: number
  despFinanceira: number
  despTotal: number
  resultado: number
  margemLiquidaPct: number
}

export function montarDRE(e: EntradaDRE): DRE {
  const receitaBruta = round2(e.receitaBruta)
  const deducoes = round2(e.deducoes)
  const receitaLiquida = round2(receitaBruta - deducoes)
  const cmv = round2(e.cmv)
  const margemBruta = round2(receitaLiquida - cmv)
  const despOperacional = round2(e.despOperacional)
  const despFinanceira = round2(e.despFinanceira)
  const despTotal = round2(despOperacional + despFinanceira)
  const resultado = round2(margemBruta - despTotal)
  return {
    receitaBruta,
    deducoes,
    receitaLiquida,
    cmv,
    margemBruta,
    margemBrutaPct: pct(margemBruta, receitaLiquida),
    despOperacional,
    despFinanceira,
    despTotal,
    resultado,
    margemLiquidaPct: pct(resultado, receitaBruta),
  }
}
