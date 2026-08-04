// ORÇAMENTOS — o que o comercial montou e ainda não foi aprovado.
// Vira PEDIDO (e muda de aba) quando o financeiro libera para o PCP.
// Mesma tabela de /painel/pedidos; o corte é `liberado_em` (ver lista.tsx).

import { ListaPedidos } from '@/app/painel/pedidos/lista'

export default async function OrcamentosPage({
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
  return <ListaPedidos modo="ORCAMENTO" sp={await searchParams} />
}
