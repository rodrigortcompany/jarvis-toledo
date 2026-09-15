/**
 * PEÇA VENDIDA POR UNIDADE — parafusos e cumieira (Rodrigo, 15/09/2026).
 *
 * "Sobe esses produtos tbm, o valor de venda já é esse. Margem coloca 0% e mantem
 * esses valores como finais. Sobe tbm um produto chamado Cumieira (é o preço do m2
 * da telha simples) cada unidade."
 *
 * Até aqui tudo no sistema era telha, e telha se vende por METRO LINEAR. Uma peça
 * se vende por UNIDADE, e as duas convivem no mesmo orçamento.
 *
 * ─── A DECISÃO QUE SEGURA A CONTA ───────────────────────────────────────────
 *
 * No orçamento (`toledo_negocio_produtos`), o item por unidade guarda a
 * quantidade de PEÇAS em `quantidade_m` e ganha `unidade = 'UN'`. Todo o dinheiro
 * do sistema é "valor × quantidade_m" — subtotal, desconto em reais, custo
 * congelado, preço cheio, margem do cartão — e continua certo sem ninguém mexer
 * nele. O que muda é o que se MOSTRA ("12 un", não "12 m") e as SOMAS DE
 * METRAGEM, que só contam metro (`metragemTotal`).
 *
 * No pedido (`toledo_itens_pedido`) a peça NÃO ganha medida. Uma medida falsa de
 * 1,00 m chegaria à folha da fábrica, e alguém cortaria. Ela guarda
 * `quantidade_un`, e quem somava medidas passa por `quantidadeDoItemDoPedido`.
 */

import { comprimentoTotal, type Medida } from '@/domain/area'

export type UnidadeVenda = 'M' | 'UN'

/** Maior quantidade de peças num item. Acima disso é dígito a mais, não venda. */
export const MAX_PECAS = 100_000

/**
 * A unidade gravada, saneada. Só `'UN'` exato é peça: tudo que existia antes
 * desta coluna (e qualquer valor estranho) é telha em metro, que é o que sempre foi.
 */
export function unidadeDe(v: unknown): UnidadeVenda {
  return v === 'UN' ? 'UN' : 'M'
}

export function ehPorUnidade(x: { unidade?: string | null }): boolean {
  return unidadeDe(x.unidade) === 'UN'
}

export type ValidacaoPecas = { ok: true; qtd: number } | { ok: false; motivo: string }

export function validarQuantidadePecas(v: unknown): ValidacaoPecas {
  const texto = typeof v === 'string' ? v.trim() : v
  if (texto === '' || texto == null) return { ok: false, motivo: 'Informe a quantidade de peças.' }
  const n = Number(texto)
  if (!Number.isFinite(n) || n <= 0) return { ok: false, motivo: 'A quantidade de peças precisa ser maior que zero.' }
  if (!Number.isInteger(n)) return { ok: false, motivo: 'Peça é vendida inteira — informe um número sem vírgula.' }
  if (n > MAX_PECAS) return { ok: false, motivo: `Quantidade acima de ${MAX_PECAS.toLocaleString('pt-BR')} peças. Confira o número.` }
  return { ok: true, qtd: n }
}

const METROS = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const INTEIRO = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })

/** "30,50 m" ou "12 un" — a mesma frase em toda tela e papel. */
export function textoQuantidade(qtd: number, unidade: string | null | undefined): string {
  const n = Number(qtd) || 0
  return unidadeDe(unidade) === 'UN' ? `${INTEIRO.format(n)} un` : `${METROS.format(n)} m`
}

/** Metragem do orçamento: só itens vendidos em metro. Peça não é metro. */
export function metragemTotal(itens: { quantidade_m: number | string | null; unidade?: string | null }[]): number {
  const soma = itens.reduce((a, i) => (ehPorUnidade(i) ? a : a + (Number(i.quantidade_m) || 0)), 0)
  return Math.round(soma * 100) / 100
}

/**
 * Quanto do item do PEDIDO se cobra e se consome: metros lineares da telha, ou
 * peças.
 *
 * ⚠️ Peça sem `quantidade_un` vale zero — NUNCA cai para as medidas. Se caísse, um
 * dado quebrado viraria quantidade inventada; zero aparece como item sem valor e
 * alguém pergunta.
 */
export function quantidadeDoItemDoPedido(item: {
  unidade?: string | null
  quantidade_un?: number | string | null
  medidas?: Medida[] | null
}): number {
  if (ehPorUnidade(item)) {
    const n = Number(item.quantidade_un)
    return Number.isFinite(n) && n > 0 ? n : 0
  }
  return comprimentoTotal(item.medidas ?? [])
}

/**
 * O preço FIXO de uma peça, quando ela tem.
 *
 * Parafuso: "o valor de venda já é esse ... mantem esses valores como finais". O
 * preço do cadastro é o cheio e também o mínimo — não há faixa, margem nem
 * desconto; é o mesmo nas três tabelas (decisão dele, 15/09/2026).
 *
 * Cumieira é peça SEM preço fixo: sai do metro da Telha Simples, pela mesma conta
 * da telha. Telha em metro nunca tem preço fixo.
 */
export function precoFixoDoProduto(p: {
  unidade_venda?: string | null
  preco_unitario?: number | string | null
}): { cheio: number; piso: number } | null {
  if (unidadeDe(p.unidade_venda) !== 'UN') return null
  const v = Number(p.preco_unitario)
  if (p.preco_unitario == null || !Number.isFinite(v) || v <= 0) return null
  const preco = Math.round(v * 100) / 100
  return { cheio: preco, piso: preco }
}

/**
 * O que sai do estoque quando o pedido sai: as peças de REVENDA (parafusos),
 * somadas por material.
 *
 * Só produto com `material_revenda_id` entra. A cumieira é fabricada — o estoque
 * dela baixa pelo consumo da ordem de produção, como o da telha — e contá-la aqui
 * também daria baixa duas vezes.
 */
export function consumoDeRevenda(
  itens: { produto_id: string; unidade?: string | null; quantidade_un?: number | string | null }[],
  produtos: Map<string, { material_revenda_id: string | null }>,
): { material_id: string; qtd: number }[] {
  const porMaterial = new Map<string, number>()
  for (const i of itens) {
    if (!ehPorUnidade(i)) continue
    const material = produtos.get(i.produto_id)?.material_revenda_id
    if (!material) continue
    const qtd = quantidadeDoItemDoPedido(i)
    if (qtd <= 0) continue
    porMaterial.set(material, (porMaterial.get(material) ?? 0) + qtd)
  }
  return [...porMaterial.entries()].map(([material_id, qtd]) => ({ material_id, qtd }))
}
