// DRE gerencial (Demonstração do Resultado) — o placar do mês. A partir de
// receita, deduções (impostos), CMV real e despesas classificadas. SEM I/O.

const round2 = (n: number) => Math.round(n * 100) / 100
const pct = (parte: number, total: number) => (total > 0 ? Math.round((parte / total) * 1000) / 10 : 0)

export interface EntradaDRE {
  /** Receita de PRODUTO (telha) — o que saiu da máquina. */
  receitaProdutos: number
  /**
   * Receita de FRETE, separada da telha.
   *
   * DECISÃO (Rodrigo, 31/07/2026): "pode entrar na receita, porém não como
   * TELHA, mas como FRETE". Antes o frete ficava FORA da receita inteira — um
   * pedido de R$ 10.000 + R$ 500 de frete entrava como R$ 10.000 e a entrega
   * some do resultado. Somar dentro da telha seria pior: sujaria o R$/m² e a
   * margem do produto com uma receita que não é de fabricação.
   */
  receitaFrete: number
  deducoes: number // impostos sobre venda + devoluções (rascunho até o fiscal)
  cmv: number
  despOperacional: number
  despFinanceira: number
}

export interface DRE {
  receitaProdutos: number
  receitaFrete: number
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
  const receitaProdutos = round2(e.receitaProdutos)
  const receitaFrete = round2(e.receitaFrete)
  const receitaBruta = round2(receitaProdutos + receitaFrete)
  const deducoes = round2(e.deducoes)
  const receitaLiquida = round2(receitaBruta - deducoes)
  const cmv = round2(e.cmv)
  const margemBruta = round2(receitaLiquida - cmv)
  const despOperacional = round2(e.despOperacional)
  const despFinanceira = round2(e.despFinanceira)
  const despTotal = round2(despOperacional + despFinanceira)
  const resultado = round2(margemBruta - despTotal)
  return {
    receitaProdutos,
    receitaFrete,
    receitaBruta,
    deducoes,
    receitaLiquida,
    cmv,
    margemBruta,
    // ⚠️ AS DUAS MARGENS SOBRE A MESMA BASE: RECEITA LÍQUIDA.
    //
    // 🔴 Auditoria de 05/08/2026: a margem líquida dividia pela receita BRUTA e
    // a bruta pela LÍQUIDA. Hoje o número sai igual porque `deducoes` é 0 (o
    // fiscal ainda é rascunho) — no dia em que o imposto entrar, a margem
    // líquida apareceria MENOR do que é, e as duas linhas da mesma tela
    // estariam em bases diferentes sem nada avisar.
    //
    // Base = receita LÍQUIDA porque imposto sobre venda não é receita da
    // empresa: é dinheiro que passa pela conta a caminho do governo. Medir
    // margem contra ele infla o denominador e esconde a margem real. É também
    // o que o contador espera ler.
    margemBrutaPct: pct(margemBruta, receitaLiquida),
    despOperacional,
    despFinanceira,
    despTotal,
    resultado,
    margemLiquidaPct: pct(resultado, receitaLiquida),
  }
}
