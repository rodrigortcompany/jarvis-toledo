// /painel/pedidos/novo — a tela mora em `tela.tsx`, compartilhada com
// /painel/orcamentos/novo. O caminho canônico é o de ORÇAMENTOS (é orçamento
// que se cria; pedido nasce da liberação), mas esta rota continua existindo
// para não quebrar link salvo.
import { TelaNovoOrcamento } from '@/app/painel/pedidos/novo/tela'

export default async function NovoPedidoPage({ searchParams }: { searchParams: Promise<{ negocio?: string }> }) {
  return <TelaNovoOrcamento searchParams={searchParams} />
}
