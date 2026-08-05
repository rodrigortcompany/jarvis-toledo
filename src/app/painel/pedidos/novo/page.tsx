// /painel/pedidos/novo — rota antiga, mantida para não quebrar link salvo.
//
// Criar orçamento tem UM caminho só: o funil (a tela do lead, onde a cascata de
// preço mora). Ver o porquê em /painel/orcamentos/novo/page.tsx — o resumo é
// que a antiga tela "manual" não passava pela matriz de preço, então deixava
// sair orçamento por valor que a cascata jamais permitiria.
import { redirect } from 'next/navigation'
import { TelaNovoOrcamento } from '@/app/painel/pedidos/novo/tela'

export default async function NovoPedidoPage({ searchParams }: { searchParams: Promise<{ negocio?: string }> }) {
  const sp = await searchParams
  // `?negocio=` = confirmação da venda (duplo check antes do PCP), não criação.
  if (!sp.negocio) redirect('/painel/crm?novo=1')
  return <TelaNovoOrcamento searchParams={searchParams} />
}
