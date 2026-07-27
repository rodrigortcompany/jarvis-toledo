/**
 * ALÇADA DE DESCONTO — teto de desconto que cada vendedora pode conceder.
 *
 * ORIGEM: comentário do mapa mental (24/07/2026, RT Company):
 *   "Travar valores (não consegue digitar valor menor do cadastrado em PRODUTOS
 *    em valor mínimo)"
 *
 * CONTEXTO: o campo `alcada_desconto_pct` já existia no cadastro da vendedora
 * (toledo_vendedores) e aparecia na listagem, mas NUNCA foi verificado em lugar
 * nenhum — era decorativo. O desconto era apenas grampeado na faixa 0–100
 * (`Math.min(Math.max(d,0),100)`), então uma vendedora com alçada de 5% podia
 * lançar 90% de desconto e o pedido passava. Este módulo fecha esse buraco.
 *
 * ⚠️ REGRA DE SEGURANÇA — alçada NÃO configurada (null) significa SEM LIMITE.
 * Verificado em 27/07/2026: `toledo_vendedores` está VAZIA, ou seja, nenhuma
 * vendedora tem config comercial. Se "não configurado" travasse em 0%, o primeiro
 * deploy pararia a operação inteira. O limite só passa a valer para quem o Kaique
 * configurar explicitamente — inclusive 0, que aí significa "não pode dar desconto".
 *
 * ⚠️ PENDENTE (decisão do Kaique): hoje é BLOQUEIO DURO. A alternativa levantada é
 * "pede aprovação de quem tem alçada maior". Se virar aprovação, este módulo continua
 * sendo a fonte da verdade do teto — muda só o que o chamador faz com o `ok:false`.
 */

/** Quem está lançando o desconto. */
export interface ContextoAlcada {
  /** Teto em % da vendedora. `null` = não configurada = sem limite. */
  alcada_pct: number | null
  /** Admin não tem teto (o dono e a gerência liberam o que quiserem). */
  eh_admin: boolean
}

export type ResultadoAlcada =
  | { ok: true; desconto_pct: number }
  | { ok: false; desconto_pct: number; teto_pct: number; motivo: string }

/**
 * Normaliza um desconto vindo do formulário para a faixa 0–100.
 * Mantém o comportamento antigo (valor inválido → 0) para não mudar o cálculo
 * de quem não tem alçada configurada.
 */
export function normalizarDesconto(valor: unknown): number {
  const n = typeof valor === 'number' ? valor : Number(valor)
  if (!Number.isFinite(n)) return 0
  return Math.min(Math.max(n, 0), 100)
}

/** Teto efetivo do contexto. `null` = sem teto. */
export function tetoEfetivo(ctx: ContextoAlcada): number | null {
  if (ctx.eh_admin) return null
  if (ctx.alcada_pct == null) return null
  const n = Number(ctx.alcada_pct)
  if (!Number.isFinite(n)) return null
  return Math.min(Math.max(n, 0), 100)
}

/**
 * Valida um desconto contra a alçada. Retorna o desconto normalizado quando passa;
 * quando estoura, devolve o motivo pronto para virar mensagem de erro na tela.
 */
export function validarDesconto(valorBruto: unknown, ctx: ContextoAlcada): ResultadoAlcada {
  const desconto_pct = normalizarDesconto(valorBruto)
  const teto = tetoEfetivo(ctx)
  if (teto == null || desconto_pct <= teto) return { ok: true, desconto_pct }
  return {
    ok: false,
    desconto_pct,
    teto_pct: teto,
    motivo:
      teto === 0
        ? 'Você não tem alçada para conceder desconto. Peça a liberação a um administrador.'
        : `Desconto de ${fmtPct(desconto_pct)}% acima da sua alçada de ${fmtPct(teto)}%. Peça a liberação a um administrador.`,
  }
}

/** Percentual sem casas decimais inúteis (5 → "5", 7.5 → "7,5"). */
function fmtPct(n: number): string {
  return (Math.round(n * 100) / 100).toString().replace('.', ',')
}
