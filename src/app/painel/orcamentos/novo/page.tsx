// /painel/orcamentos/novo — CAMINHO CANÔNICO de criar orçamento.
//
// ORIGEM (Rodrigo, 04/08/2026): "quando clico em NOVO ORÇAMENTO dentro de
// orçamentos, ainda está indo pra aba pedidos".
//
// A tela era servida só por /painel/pedidos/novo, e o menu lateral acende a aba
// pelo pathname — então criar um orçamento acendia "Pedidos".
import { TelaNovoOrcamento } from '@/app/painel/pedidos/novo/tela'

export default async function NovoOrcamentoPage({ searchParams }: { searchParams: Promise<{ negocio?: string }> }) {
  return <TelaNovoOrcamento searchParams={searchParams} />
}
