// PEDIDOS — só os já liberados pelo financeiro para o PCP.
// O que ainda não foi liberado é ORÇAMENTO e vive em /painel/orcamentos.
// A tabela é a mesma (toledo_pedidos); o corte é `liberado_em` (ver lista.tsx).

import { ListaPedidos } from '@/app/painel/pedidos/lista'

export default async function PedidosPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string
    status?: string
    origem?: string
    ok?: string
    erro?: string
    periodo?: string
    de?: string
    ate?: string
    vendedora?: string
  }>
}) {
  return <ListaPedidos modo="PEDIDO" sp={await searchParams} />
}
