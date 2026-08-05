// DETALHE DO ORÇAMENTO — /painel/orcamentos/<id>.
//
// ORIGEM (Rodrigo, 04/08/2026): "quando clicamos em cima do ORC, ele abre em
// PEDIDOS, não deveria fazer isso!"
//
// É o MESMO componente de /painel/pedidos/<id> (mesmo registro, mesma tela) —
// o que muda é o endereço, e é o endereço que o menu lateral lê para acender
// "Orçamentos" em vez de "Pedidos". Se o documento já tiver sido liberado, o
// próprio detalhe redireciona para /painel/pedidos/<id>.

import { DetalheDocumento } from '@/app/painel/pedidos/[id]/detalhe'

export default async function OrcamentoDetalhePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ ok?: string; erro?: string; de?: string }>
}) {
  return <DetalheDocumento id={(await params).id} sp={await searchParams} rota="ORCAMENTO" />
}
