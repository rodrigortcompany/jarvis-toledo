/**
 * DESCONTO EM REAIS — o que o cliente enxerga na proposta.
 *
 * PEDIDO (Rodrigo, 08/08/2026): "se ela der o desconto do valor ideal, é bom
 * colocar o desconto na página do orçamento, pra mostrar pro cliente que teve
 * desconto. Qualquer valor abaixo do valor IDEAL deve ser mostrado como
 * 'desconto: R$ xxxxx' antes do valor total, pro cliente ver valor nisso".
 *
 * ─── POR QUE EM REAIS, E NÃO EM % ───────────────────────────────────────────
 *
 * "10% de desconto" o cliente lê como propaganda. "Desconto: R$ 1.240,00" ele
 * lê como dinheiro que deixou de pagar. É a mesma conta e não é a mesma frase.
 * Antes o impresso trazia só uma nota miúda embaixo do item — "desconto de 8%
 * já aplicado" — que some no meio da tabela justamente onde deveria pesar.
 *
 * ─── DE ONDE SAEM OS DOIS NÚMEROS ───────────────────────────────────────────
 *
 * `preco_cheio` é o preço de tabela CONGELADO no item quando ele entrou no
 * negócio. Usar ele, e não recalcular a tabela na hora de imprimir, é o que
 * impede uma proposta de ontem de mostrar um desconto que nunca existiu só
 * porque o Kaique mexeu no custo da bobina hoje de manhã.
 */

/**
 * O item como está gravado. Serve tanto para registro NOVO quanto para os
 * antigos, e essa compatibilidade não é acidente:
 *
 *   até 08/08/2026 — a vendedora digitava um DESCONTO %, e `preco_metro`
 *                    guardava o preço de tabela.
 *   a partir daqui — ela digita o VALOR, e o sistema converte para o mesmo par
 *                    (preço de tabela + desconto %) antes de gravar.
 *
 * Os dois casos leem igual porque a forma do dado não mudou — só quem faz a
 * conta mudou de lado. Nenhum orçamento antigo precisou ser migrado.
 */
export interface ItemPrecificado {
  quantidade_m: number
  /** Preço de tabela por metro, congelado na venda. `null` em item livre. */
  preco_cheio?: number | null
  /** Preço por metro lançado no item. */
  preco_metro: number | null
  /** Desconto aplicado sobre `preco_metro`, em %. */
  desconto_pct: number
  /** Valor da linha, como já foi somado no total do documento. */
  subtotal: number
}

function num(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : 0
}

function arredondar(n: number): number {
  return Math.round(n * 100) / 100
}

/** O que está sendo cobrado por metro, depois do desconto. */
export function precoPraticado(i: ItemPrecificado): number {
  const p = num(i.preco_metro)
  const d = Math.min(Math.max(num(i.desconto_pct), 0), 100)
  return arredondar(p * (1 - d / 100))
}

/**
 * O VALOR IDEAL por metro — o preço de tabela do produto.
 *
 * Sem `preco_cheio` gravado (item livre, ou registro anterior à coluna existir)
 * o ideal É o preço lançado: não há tabela para comparar, e inventar uma faria
 * a proposta anunciar um desconto que ninguém deu.
 */
export function valorIdeal(i: ItemPrecificado): number {
  const cheio = i.preco_cheio == null ? 0 : num(i.preco_cheio)
  return cheio > 0 ? arredondar(cheio) : num(i.preco_metro)
}

/**
 * Desconto do item em REAIS.
 *
 * Grampeado em zero: vendeu ACIMA da tabela (acontece em pedido pequeno com
 * frete embutido) não vira "desconto negativo" na proposta.
 */
export function descontoDoItem(i: ItemPrecificado): number {
  const dif = valorIdeal(i) - precoPraticado(i)
  if (dif <= 0) return 0
  return arredondar(dif * Math.max(0, num(i.quantidade_m)))
}

export interface ResumoDesconto {
  /** Soma das linhas pelo valor ideal — o "de" da proposta. */
  valorCheio: number
  /** Quanto o cliente deixou de pagar. */
  desconto: number
  /** O que ele paga — a soma dos subtotais, intocada. */
  total: number
  /** Houve abatimento de verdade? Abaixo de um centavo, não mostra nada. */
  temDesconto: boolean
}

/**
 * Os três números do rodapé da proposta.
 *
 * ⚠️ O TOTAL É A SOMA DOS SUBTOTAIS GRAVADOS, e o valor cheio é DERIVADO dele
 * (total + desconto). O contrário — calcular o cheio e subtrair — abriria a
 * chance de `cheio − desconto ≠ total` por um centavo de arredondamento, e a
 * primeira pessoa a conferir a conta na proposta seria o cliente.
 */
export function resumoDeDesconto(itens: ItemPrecificado[]): ResumoDesconto {
  let total = 0
  let desconto = 0
  for (const i of itens) {
    total += num(i.subtotal)
    desconto += descontoDoItem(i)
  }
  total = arredondar(total)
  desconto = arredondar(desconto)
  return {
    valorCheio: arredondar(total + desconto),
    desconto,
    total,
    temDesconto: desconto >= 0.01,
  }
}

// ─── O caminho inverso: valor digitado → desconto gravado ───────────────────

/**
 * A VENDEDORA DIGITA O VALOR; O BANCO CONTINUA GUARDANDO O DESCONTO.
 *
 * DECISÃO (Rodrigo, 08/08/2026): "nem precisa ter a questão do desconto. Apenas
 * mostrar na tela o valor ideal e valor mínimo que pode vender (sistema travar
 * no valor mínimo e não conseguir abaixar mais do que aquilo)".
 *
 * Mudou a PERGUNTA da tela, não o formato do dado. Continuar gravando
 * (preço de tabela + desconto %) mantém de pé, sem tocar em nada:
 *   · a alçada por vendedora (`domain/alcada`, que raciocina em %);
 *   · a aprovação de desconto do Kaique (`domain/aprovacao-desconto`);
 *   · os 371 itens já gravados;
 *   · o subtotal, que continua sendo metros × preço × (1 − desconto).
 *
 * Reescrever tudo isso para "preço praticado" seria refazer quatro módulos
 * testados para ganhar nada — o número que sai é o mesmo.
 */
export function descontoEquivalente(precoPraticadoM: number, precoIdealM: number): number {
  const praticado = num(precoPraticadoM)
  const ideal = num(precoIdealM)
  if (ideal <= 0) return 0
  if (praticado >= ideal) return 0
  // 4 casas: em R$ 105,20 o metro, 2 casas no percentual erram até 1 centavo
  // por metro — o que num pedido de 800 m vira R$ 8 de diferença entre o que a
  // tela promete e o que o documento cobra.
  return Math.round((1 - praticado / ideal) * 100 * 10000) / 10000
}

/**
 * O valor pode ser praticado?
 *
 * Devolve o motivo pronto para a tela em vez de um booleano: quem chama não
 * deveria ter que montar a frase, e frase montada em dois lugares vira duas
 * frases diferentes para o mesmo erro.
 */
export type ValidacaoValor =
  | { ok: true; preco: number }
  | { ok: false; preco: number; motivo: string }

export function validarValorPraticado(
  valorDigitado: number,
  minimo: number | null,
  ideal: number | null,
): ValidacaoValor {
  const v = num(valorDigitado)
  if (!(v > 0)) return { ok: false, preco: 0, motivo: 'Informe o valor por metro.' }

  if (ideal != null && num(ideal) > 0 && v > num(ideal) * 3) {
    // Não trava, mas 3× a tabela é dedo escorregado (10520 no lugar de 105,20).
    return { ok: false, preco: arredondar(v), motivo: `Valor muito acima da tabela (${fmtBRL(num(ideal))}/m). Confira antes de salvar.` }
  }

  if (minimo != null && num(minimo) > 0 && v + 0.005 < num(minimo)) {
    return {
      ok: false,
      preco: arredondar(v),
      motivo: `O mínimo deste produto é ${fmtBRL(num(minimo))} por metro. Não dá para vender abaixo disso.`,
    }
  }

  return { ok: true, preco: arredondar(v) }
}

function fmtBRL(n: number): string {
  return `R$ ${n.toFixed(2).replace('.', ',')}`
}
