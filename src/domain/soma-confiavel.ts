/**
 * NÚMERO DE DINHEIRO NÃO PODE ESTAR ERRADO EM SILÊNCIO.
 *
 * REGRA (Rodrigo, 05/08/2026): "não pode em hipótese nenhuma estar errado nada
 * com VALOR ou PORCENTAGEM."
 *
 * ⚠️ O JEITO MAIS COMUM DE UM TOTAL FICAR ERRADO NESTE SISTEMA NÃO É CONTA
 * ERRADA — é conta CERTA sobre uma lista INCOMPLETA. As telas de dinheiro
 * puxam linhas do banco com `.limit(N)` e somam no JavaScript. Enquanto a base
 * é pequena, bate. Quando passa de N, o PostgREST devolve N linhas sem reclamar,
 * a soma roda lisa e a tela mostra um número menor que o real — sem erro, sem
 * aviso, sem jeito de perceber olhando.
 *
 * Já aconteceu duas vezes em 04-05/08:
 *   · lista de pedidos: `.limit(200)` e o rodapé dizia "200 orçamentos" como se
 *     fosse o total do mês (são ~2 mil/mês)
 *   · funil: a frase somava um conjunto de metas e a barra usava outro
 *
 * Com 2 mil orçamentos/mês, `toledo_pedidos` passa de 5.000 em cerca de dois
 * anos — e o DRE, o cockpit e o a-receber passariam a mentir juntos.
 *
 * A cura não é aumentar o limite (só adia). É DETECTAR o truncamento: se voltou
 * exatamente o limite, a lista provavelmente está cortada e o total não pode ser
 * apresentado como verdade.
 */

export interface Truncamento {
  /** A consulta bateu no teto e o total é MENOR que o real. */
  truncado: boolean
  /** Quantas linhas vieram. */
  linhas: number
  /** Teto usado na consulta. */
  limite: number
}

/**
 * A consulta bateu no teto?
 *
 * Igualdade exata, não `>=`: o PostgREST nunca devolve mais que o limite, então
 * `linhas === limite` é o único sinal disponível. Ele tem um falso positivo
 * possível — a base ter EXATAMENTE `limite` registros — e isso é de propósito:
 * avisar à toa uma vez custa uma conferência; não avisar custa um número errado
 * na mão do dono.
 */
export function checarTruncamento(linhas: number, limite: number): Truncamento {
  const n = Number.isFinite(linhas) && linhas > 0 ? Math.floor(linhas) : 0
  const l = Number.isFinite(limite) && limite > 0 ? Math.floor(limite) : 0
  return { truncado: l > 0 && n >= l, linhas: n, limite: l }
}

/** Junta várias consultas: se QUALQUER uma truncou, o total daquela tela é suspeito. */
export function algumTruncado(...checks: Truncamento[]): Truncamento | null {
  return checks.find((c) => c.truncado) ?? null
}

/**
 * Frase para a tela quando um total pode estar incompleto.
 *
 * Diz o que fazer, e não só que deu ruim: quem lê precisa saber que o número
 * ali embaixo NÃO serve para decidir hoje.
 */
export function avisoTruncamento(t: Truncamento, oQue: string): string {
  return (
    `Este total pode estar INCOMPLETO: a consulta trouxe ${t.limite.toLocaleString('pt-BR')} ${oQue} ` +
    `e esse é o teto. Use um período menor para conferir o número — e avise o suporte, ` +
    `porque o sistema precisa passar a somar no banco.`
  )
}

// ─── Somas de dinheiro ──────────────────────────────────────────────────────

/**
 * Soma de valores em R$, com arredondamento UMA vez no fim.
 *
 * ⚠️ Arredondar a cada parcela e depois somar dá diferente de somar e arredondar
 * no fim. Com 300 itens de centavos quebrados a diferença chega a alguns reais —
 * o suficiente para o total da tela não bater com a soma das linhas, que é
 * exatamente o tipo de divergência que ninguém consegue explicar depois.
 *
 * Aceita `null`, `undefined`, string do PostgREST (`numeric` vem como texto) e
 * lixo — nada disso pode virar `NaN` no meio de um total.
 */
export function somaBRL(valores: Array<number | string | null | undefined>): number {
  let total = 0
  for (const v of valores) {
    const n = typeof v === 'number' ? v : Number(v ?? 0)
    if (Number.isFinite(n)) total += n
  }
  return Math.round(total * 100) / 100
}

/**
 * `numeric` do Postgres chega como STRING no PostgREST.
 *
 * ⚠️ `'1.234,56'` e `undefined` viram `NaN`, e `NaN` contamina qualquer soma
 * adiante — um único valor ruim zera a confiança da tela inteira. Aqui vira 0,
 * que é errado de um jeito visível (falta dinheiro) em vez de invisível.
 */
export function numeroSeguro(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v ?? 0)
  return Number.isFinite(n) ? n : 0
}
