/**
 * QUAL CUSTO VALE QUANDO O RELATÓRIO PERGUNTA.
 *
 * Kaique, 18/08/2026: "ele tem que considerar sempre o custo do produto de
 * acordo com a data que foi fechada. Porque pode variar de um mês para o outro.
 * O custo do aço subiu 30%. Se alterar, o sistema tem que manter o que foi para
 * trás daquela data — senão distorce todo o período para trás."
 *
 * 🔴 O DEFEITO QUE ISTO EVITA: até 21/08/2026 o item guardava só o PREÇO
 * (`preco_m2`, `preco_metro`). O custo era recalculado do cadastro toda vez que
 * alguém perguntava — então o DRE de julho sairia com a bobina de agosto, e a
 * margem histórica mudaria sozinha a cada reajuste de aço. Ninguém notaria: os
 * dois números parecem certos.
 *
 * ⚠️ `confiavel: false` NÃO é detalhe de exibição. É o que permite ao relatório
 * separar fato de estimativa e dizer isso na tela. Somar as duas coisas num
 * total sem marcar é o modo de falha desta função.
 */

export type OrigemDoCusto = 'CONGELADO' | 'CADASTRO_HOJE' | 'INDISPONIVEL'

export interface EntradaCusto {
  /** O custo gravado na hora da venda. `null` em venda anterior à migration. */
  congelado: number | string | null | undefined
  /** O custo que o cadastro daria HOJE. Só vale como estimativa. */
  deHoje: number | string | null | undefined
}

export interface CustoResolvido {
  valor: number | null
  origem: OrigemDoCusto
  /** `true` só quando o número é o que valia na data da venda. */
  confiavel: boolean
}

/** `numeric` do Postgres chega como string; string inválida NÃO vira 0. */
function num(v: unknown): number | null {
  // `.trim()`, não só `=== ''`: `Number('   ')` é 0 (finito), então uma string
  // só de espaços passava pelo guard antigo e virava custo ZERO válido — em
  // vez de ausência. Zero entra na soma do DRE e vira margem de 100%.
  if (v === null || v === undefined || (typeof v === 'string' && v.trim() === '')) return null
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

export function custoDoRelatorio(v: EntradaCusto): CustoResolvido {
  const congelado = num(v.congelado)
  // ⚠️ `!== null`, não truthy: custo ZERO é decisão (brinde, amostra), e
  // `if (congelado)` cairia no cadastro de hoje justamente nesse caso.
  if (congelado !== null) return { valor: congelado, origem: 'CONGELADO', confiavel: true }

  const hoje = num(v.deHoje)
  if (hoje !== null) return { valor: hoje, origem: 'CADASTRO_HOJE', confiavel: false }

  // Zero entraria na soma e viraria margem de 100%. Ausência é ausência.
  return { valor: null, origem: 'INDISPONIVEL', confiavel: false }
}

export interface ComparacaoComVendido {
  vendido: number | null
  hoje: number | null
  /** `true` só quando os dois existem e diferem por mais de um centavo. */
  divergem: boolean
}

/**
 * O QUE FOI VENDIDO × O QUE SAIRIA HOJE.
 *
 * A conferência de preço recalcula do cadastro atual — é para isso que ela
 * serve. Mas num pedido antigo, depois de uma mexida na margem, esse número não
 * é o que o cliente pagou. Trocar um pelo outro em silêncio faz o conferente
 * achar que o sistema errou.
 *
 * Um centavo de folga: arredondamento não é divergência.
 */
export function compararComOVendido(v: {
  vendido: number | string | null | undefined
  peloCadastroDeHoje: number | string | null | undefined
}): ComparacaoComVendido {
  const vendido = num(v.vendido)
  const hoje = num(v.peloCadastroDeHoje)
  const divergem = vendido !== null && hoje !== null && Math.abs(vendido - hoje) > 0.015
  return { vendido, hoje, divergem }
}
