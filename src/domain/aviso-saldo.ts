/**
 * AVISOS DE SALDO NA SAÍDA PARA ENTREGA.
 *
 * ORIGEM (mapa mental 6.1/6.2, literal):
 *   "QUANDO OS PEDIDOS FOREM EM LOGISTICA. Ficar um ALERTA no financeiro para
 *    Confirmar os pagamentos."
 *   "Também chegar um Aviso para o Vendedor do pedido (somente o vendedor
 *    responsável), um POP-UP que precisar receber o SALDO restante do PEDIDO XXXX,
 *    no valor de yyyyy. (Link para clicar e abrir pedido rápido)"
 *
 * Kaique, na call: "todos esses pedidos vão ser entregues hoje e esses pagamentos
 * têm que entrar." E sobre o vendedor: "tá saindo três entregas, uma de cada
 * vendedora — cada uma só vê a dela."
 *
 * ⚠️ REGRA DE ESCOPO: o vendedor vê SOMENTE os pedidos dele. Isso não é cosmético —
 * é o mesmo anti-IDOR do CRM. A separação é feita aqui, no domínio, para poder ser
 * testada; a tela só desenha o que esta função devolveu.
 */

/** Status de romaneio em que o pedido já está a caminho do cliente. */
export const STATUS_EM_LOGISTICA = ['MONTANDO', 'CARREGANDO', 'EM_ROTA'] as const

export interface PedidoSaindo {
  pedido_id: string
  numero: number
  /** `criado_em` e `liberado_em` do pedido — dão o rótulo ORC/PEDIDO xxxx/ano. */
  criado_em?: string | null
  liberado_em?: string | null
  cliente: string | null
  vendedor_id: string | null
  /** Quanto ainda falta receber. Só entra no aviso se for > 0. */
  saldo: number
}

export interface AvisoSaldo {
  pedidos: PedidoSaindo[]
  totalSaldo: number
}

/** Centavo de tolerância: saldo de R$ 0,004 é pedido quitado, não pendência. */
const EPSILON = 0.005

/**
 * Monta o aviso do FINANCEIRO: todos os pedidos saindo com saldo em aberto.
 * O financeiro enxerga a operação inteira — é ele quem confirma os recebimentos.
 */
export function avisoFinanceiro(pedidos: PedidoSaindo[]): AvisoSaldo {
  const comSaldo = pedidos.filter((p) => p.saldo > EPSILON)
  return { pedidos: comSaldo, totalSaldo: arredondar(comSaldo.reduce((a, p) => a + p.saldo, 0)) }
}

/**
 * Monta o aviso de UM VENDEDOR: só os pedidos dele. Vendedor sem id (ou pedido
 * sem vendedor atribuído) não recebe nada — melhor silêncio que aviso do colega.
 */
export function avisoVendedor(pedidos: PedidoSaindo[], vendedorId: string | null): AvisoSaldo {
  if (!vendedorId) return { pedidos: [], totalSaldo: 0 }
  const meus = pedidos.filter((p) => p.saldo > EPSILON && p.vendedor_id === vendedorId)
  return { pedidos: meus, totalSaldo: arredondar(meus.reduce((a, p) => a + p.saldo, 0)) }
}

function arredondar(n: number): number {
  return Math.round(n * 100) / 100
}
