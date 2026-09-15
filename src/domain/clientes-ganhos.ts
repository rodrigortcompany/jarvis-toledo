/**
 * CLIENTES GANHOS — a carteira de cada vendedora (Rodrigo, 15/09/2026).
 *
 * "Precisa de uma aba Clientes (em Comercial) e cada vendedora vê somente os
 * seus Clientes cadastrados (apenas quando se tornam Clientes Ganhos) tem que
 * ter onde ver isso... e ver todo histórico de cada cliente (compras, datas,
 * valor vendido, etc)."
 *
 * ─── AS TRÊS REGRAS ─────────────────────────────────────────────────────────
 *
 * CLIENTE GANHO = tem ao menos um negócio com `ganho_em` (a vendedora marcou
 * Ganho). Orçamento em aberto ainda não é cliente: é lead.
 *
 * DONA = `toledo_clientes.vendedor_dono_id`, a mesma dona que a roleta e o
 * funil protegem. Sem dona no cadastro, é quem fez a primeira venda.
 *
 * ⚠️ FAIL-CLOSED, como a carteira dos pedidos (`domain/carteira`): cliente sem
 * dona nenhuma não é de vendedora nenhuma — só a gestão vê, e é lá que ele
 * aparece para ser atribuído.
 *
 * SEM I/O: as telas buscam as linhas e decidem aqui.
 */

export interface ClienteBase {
  id: string
  nome: string
  telefones: string[] | null
  vendedor_dono_id: string | null
}

export interface NegocioDoCliente {
  id: string
  cliente_id: string
  vendedor_id: string | null
  etapa: string
  ganho_em: string | null
  perdido_em: string | null
  motivo_perda: string | null
  criado_em: string
  valor_estimado: number | string | null
  pedido_id: string | null
}

export interface PedidoDoCliente {
  id: string
  numero: number | null
  criado_em: string
  liberado_em: string | null
  valor_total: number | string | null
  status_pagamento: string | null
}

export interface ResumoDeCompras {
  compras: number
  totalComprado: number
  ticketMedio: number
  primeiraCompra: string | null
  ultimaCompra: string | null
}

export interface ClienteDaCarteira extends ResumoDeCompras {
  id: string
  nome: string
  telefone: string | null
  donaId: string | null
}

const r2 = (n: number) => Math.round(n * 100) / 100
const num = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

/** A dona do cliente: a do cadastro; sem ela, quem fez a primeira venda. */
export function donaDoCliente(cliente: { vendedor_dono_id: string | null }, ganhos: NegocioDoCliente[]): string | null {
  if (cliente.vendedor_dono_id) return cliente.vendedor_dono_id
  const primeira = [...ganhos].filter((n) => n.ganho_em && n.vendedor_id).sort((a, b) => String(a.ganho_em).localeCompare(String(b.ganho_em)))[0]
  return primeira?.vendedor_id ?? null
}

/** `escopo` é a vendedora que olha (`null` = gestão, que vê tudo). */
export function podeVerCliente(escopo: string | null, donaId: string | null): boolean {
  if (escopo == null) return true
  return donaId != null && donaId === escopo
}

/** Valor da compra: o do pedido; sem pedido, o do negócio. Nunca some da soma. */
function valorDaCompra(n: NegocioDoCliente, pedidos: Map<string, PedidoDoCliente>): number {
  const p = n.pedido_id ? pedidos.get(n.pedido_id) : undefined
  return r2(p?.valor_total != null ? num(p.valor_total) : num(n.valor_estimado))
}

function resumir(ganhos: NegocioDoCliente[], pedidos: Map<string, PedidoDoCliente>): ResumoDeCompras {
  const datas = ganhos.map((n) => String(n.ganho_em)).sort()
  const total = r2(ganhos.reduce((a, n) => a + valorDaCompra(n, pedidos), 0))
  return {
    compras: ganhos.length,
    totalComprado: total,
    ticketMedio: ganhos.length > 0 ? r2(total / ganhos.length) : 0,
    primeiraCompra: datas[0] ?? null,
    ultimaCompra: datas[datas.length - 1] ?? null,
  }
}

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/**
 * A lista da aba Clientes: só clientes ganhos, só os que quem olha pode ver, do
 * que comprou por último para o mais antigo.
 */
export function carteiraDeClientes(entrada: {
  clientes: ClienteBase[]
  negocios: NegocioDoCliente[]
  pedidos: PedidoDoCliente[]
  escopo: string | null
  /** Filtro da gestão (`?vendedoras=`). Vazio = todas. Ignorado para vendedora. */
  vendedoras?: string[]
  busca?: string
}): ClienteDaCarteira[] {
  const pedidos = new Map(entrada.pedidos.map((p) => [p.id, p]))
  const ganhosPorCliente = new Map<string, NegocioDoCliente[]>()
  for (const n of entrada.negocios) {
    if (!n.ganho_em) continue
    const lista = ganhosPorCliente.get(n.cliente_id) ?? []
    lista.push(n)
    ganhosPorCliente.set(n.cliente_id, lista)
  }
  const termo = semAcento(String(entrada.busca ?? '').trim())
  const digitos = termo.replace(/\D/g, '')
  const filtro = entrada.escopo == null ? (entrada.vendedoras ?? []) : []

  return entrada.clientes
    .map((c) => {
      const ganhos = ganhosPorCliente.get(c.id) ?? []
      return { c, ganhos, dona: donaDoCliente(c, ganhos) }
    })
    .filter(({ ganhos }) => ganhos.length > 0)
    .filter(({ dona }) => podeVerCliente(entrada.escopo, dona))
    .filter(({ dona }) => filtro.length === 0 || (dona != null && filtro.includes(dona)))
    .filter(({ c }) => {
      if (!termo) return true
      if (semAcento(c.nome).includes(termo)) return true
      return digitos.length >= 4 && (c.telefones ?? []).some((t) => t.replace(/\D/g, '').includes(digitos))
    })
    .map(({ c, ganhos, dona }) => ({
      id: c.id,
      nome: c.nome,
      telefone: c.telefones?.[0] ?? null,
      donaId: dona,
      ...resumir(ganhos, pedidos),
    }))
    .sort((a, b) => String(b.ultimaCompra).localeCompare(String(a.ultimaCompra)) || a.nome.localeCompare(b.nome, 'pt-BR'))
}

// ── Situação de cada compra ─────────────────────────────────────────────────

export type SituacaoCompra = 'AGUARDANDO_LIBERACAO' | 'LIBERADO' | 'EM_PRODUCAO' | 'PRONTO' | 'EM_ROTA' | 'ENTREGUE' | 'RETIRADO'

export const ROTULO_SITUACAO: Record<SituacaoCompra, string> = {
  AGUARDANDO_LIBERACAO: 'Aguardando liberação',
  LIBERADO: 'Liberado',
  EM_PRODUCAO: 'Em produção',
  PRONTO: 'Pronto para sair',
  EM_ROTA: 'Em rota',
  ENTREGUE: 'Entregue',
  RETIRADO: 'Retirado',
}

/**
 * Onde a compra está, do Ganho até a mercadoria sair. A régua é a mesma das
 * telas de produção e carga: OP cancelada não segura, carga cancelada não é saída.
 */
export function situacaoDaCompra(p: {
  liberado_em: string | null
  retirado_em: string | null
  cliente_retira: boolean | null
  sem_producao: boolean | null
  statusOps: string[]
  statusCargas: string[]
}): SituacaoCompra {
  if (!p.liberado_em) return 'AGUARDANDO_LIBERACAO'
  if (p.retirado_em) return 'RETIRADO'
  if (p.statusCargas.includes('ENTREGUE')) return 'ENTREGUE'
  if (p.statusCargas.includes('EM_ROTA')) return 'EM_ROTA'
  const ops = p.statusOps.filter((s) => s !== 'CANCELADO')
  if (p.sem_producao || (ops.length > 0 && ops.every((s) => s === 'FINALIZADO'))) return 'PRONTO'
  if (ops.length > 0) return 'EM_PRODUCAO'
  return 'LIBERADO'
}

// ── Histórico de um cliente ─────────────────────────────────────────────────

export interface CompraDoCliente {
  negocio: NegocioDoCliente
  pedido: PedidoDoCliente | null
  valor: number
}

export function historicoDoCliente(negocios: NegocioDoCliente[], pedidosLidos: PedidoDoCliente[]) {
  const pedidos = new Map(pedidosLidos.map((p) => [p.id, p]))
  const ganhos = negocios.filter((n) => n.ganho_em)
  const compras: CompraDoCliente[] = [...ganhos]
    .sort((a, b) => String(b.ganho_em).localeCompare(String(a.ganho_em)))
    .map((n) => ({ negocio: n, pedido: n.pedido_id ? (pedidos.get(n.pedido_id) ?? null) : null, valor: valorDaCompra(n, pedidos) }))
  return {
    compras,
    emAberto: negocios.filter((n) => !n.ganho_em && !n.perdido_em && n.etapa !== 'PERDIDO').sort((a, b) => b.criado_em.localeCompare(a.criado_em)),
    perdidos: negocios.filter((n) => !n.ganho_em && (n.perdido_em || n.etapa === 'PERDIDO')).sort((a, b) => String(b.perdido_em).localeCompare(String(a.perdido_em))),
    resumo: resumir(ganhos, pedidos),
  }
}
