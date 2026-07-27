// Cálculo de área — a moeda universal do sistema é o m² (PLANO 0.3).
// Golden test: 06 × 4,85 m com largura útil 1,00 = 29,10 m².

export interface Medida {
  quantidade: number
  comprimento_m: number
  /** Largura especial em cm (raro). Se ausente, usa a largura útil do produto. */
  largura_especial_cm?: number | null
}

/** Arredonda para 2 casas (half-up), estável para valores monetários/área. */
export function round2(x: number): number {
  return Math.round((x + Number.EPSILON) * 100) / 100
}

/** Área de uma medida: quantidade × comprimento × largura (m). */
export function areaMedida(m: Medida, larguraUtilM: number): number {
  const largura = m.largura_especial_cm != null ? m.largura_especial_cm / 100 : larguraUtilM
  return round2(m.quantidade * m.comprimento_m * largura)
}

/** Área total de um item: soma das medidas. */
export function areaItem(medidas: Medida[], larguraUtilM: number): number {
  const total = medidas.reduce((acc, m) => acc + areaMedida(m, larguraUtilM), 0)
  return round2(total)
}

/** Total de telhas (peças) de um item. */
export function totalTelhas(medidas: Medida[]): number {
  return medidas.reduce((acc, m) => acc + m.quantidade, 0)
}

export interface LimiteComprimento {
  comprimento_max_produto_m: number
  /** Maior carroceria ATIVA da frota (m). Venda acima disso = BLOQUEIO (PLANO 2.3). */
  maior_carroceria_ativa_m?: number | null
}

export type ValidacaoComprimento =
  | { ok: true }
  | { ok: false; motivo: 'EXCEDE_PRODUTO' | 'EXCEDE_FROTA'; limite_m: number }

/** Valida comprimento na venda. EXCEDE_FROTA é bloqueio (com exceção registrada à parte). */
export function validarComprimento(comprimentoM: number, lim: LimiteComprimento): ValidacaoComprimento {
  if (comprimentoM > lim.comprimento_max_produto_m) {
    return { ok: false, motivo: 'EXCEDE_PRODUTO', limite_m: lim.comprimento_max_produto_m }
  }
  if (lim.maior_carroceria_ativa_m != null && comprimentoM > lim.maior_carroceria_ativa_m) {
    return { ok: false, motivo: 'EXCEDE_FROTA', limite_m: lim.maior_carroceria_ativa_m }
  }
  return { ok: true }
}

/**
 * Comprimento de telha para EXIBIR/EDITAR: sempre 2 casas, vírgula decimal.
 *
 * ORIGEM (call, Rodrigo olhando a tela): "10 telhas de 5,4 — acho que tem que
 * colocar o zero no campo final pra não confundir a cabeça do pessoal lá na
 * produção. 5,40."
 *
 * O prefill do pedido vindo do orçamento mandava `String(5.4)` = "5.4": ponto
 * decimal (errado em pt-BR) e sem o zero. Aqui vira "5,40".
 */
export function fmtComprimento(m: number | null | undefined): string {
  if (m == null || !Number.isFinite(Number(m))) return ''
  return Number(m).toFixed(2).replace('.', ',')
}
