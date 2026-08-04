/**
 * FORMA DE PAGAMENTO — como o dinheiro entrou.
 *
 * REGRA (Rodrigo, 31/07/2026): "formas de pagamento: dinheiro, pix (com o banco)
 * e cartão."
 *
 * ⚠️ Não confundir com `tipo` (ENTRADA × PARCELA), que já existia e responde
 * OUTRA pergunta — o MOMENTO do pagamento. São eixos independentes: existe
 * entrada em pix e parcela em dinheiro.
 *
 * O "com o banco" do pix é uma CONTA CADASTRADA, não um campo de texto. Texto
 * livre vira "Itau", "itaú" e "ITAU" na mesma coluna e a conciliação não fecha.
 */

export type FormaPagamento = 'DINHEIRO' | 'PIX' | 'CARTAO'

export const FORMAS: { valor: FormaPagamento; rotulo: string }[] = [
  { valor: 'DINHEIRO', rotulo: 'Dinheiro' },
  { valor: 'PIX', rotulo: 'PIX' },
  { valor: 'CARTAO', rotulo: 'Cartão' },
]

/** Forma válida vinda do form; qualquer outra coisa vira null (não informada). */
export function normalizarForma(bruto: unknown): FormaPagamento | null {
  const s = String(bruto ?? '').trim().toUpperCase()
  return s === 'DINHEIRO' || s === 'PIX' || s === 'CARTAO' ? s : null
}

/** Rótulo para a tela. Lançamento antigo (sem forma) não inventa nome. */
export function rotuloForma(f: string | null | undefined): string | null {
  return FORMAS.find((x) => x.valor === f)?.rotulo ?? null
}

/**
 * PIX exige a conta que recebeu — é o "com o banco" do pedido. Sem isso o
 * recebimento entra no caixa da conta padrão e a conciliação do extrato não
 * bate com o que aconteceu de verdade.
 */
export function validarFormaEConta(
  forma: FormaPagamento | null,
  contaId: string | null,
): { ok: true } | { ok: false; erro: string } {
  if (forma === 'PIX' && !contaId) {
    return { ok: false, erro: 'PIX precisa da conta que recebeu — escolha o banco.' }
  }
  return { ok: true }
}
