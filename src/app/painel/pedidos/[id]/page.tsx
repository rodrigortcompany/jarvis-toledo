// DETALHE DO PEDIDO — /painel/pedidos/<id>.
//
// A tela em si mora em `detalhe.tsx`, compartilhada com /painel/orcamentos/<id>.
// Aqui só se declara DE QUAL ROTA a pessoa veio: se o documento ainda não foi
// liberado (ou seja, ainda é ORÇAMENTO), o detalhe redireciona para a rota de
// orçamentos, e o menu lateral passa a acender a aba certa.

import { DetalheDocumento } from '@/app/painel/pedidos/[id]/detalhe'

export default async function PedidoDetalhePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ ok?: string; erro?: string; de?: string }>
}) {
  return <DetalheDocumento id={(await params).id} sp={await searchParams} rota="PEDIDO" />
}
