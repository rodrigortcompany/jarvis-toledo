// /painel/orcamentos/novo — CAMINHO CANÔNICO de criar orçamento.
//
// 🔴 "as telas de ORÇAMENTOS e do LEAD estão diferentes, falei 10x pra ser
// iguais" (Rodrigo, 05/08/2026 — e não era a primeira vez).
//
// O QUE ESTAVA ERRADO: existiam DOIS jeitos de montar um orçamento.
//   · pelo funil  → tela do negócio, com a cascata (tipo → máquina → EPS →
//                   cores → pintura), tabela com papel/sem papel, faixa de
//                   metragem, mínimo e desconto
//   · por aqui    → "Novo orçamento manual", um formulário antigo com cor
//                   superior/inferior, isolante, filme plástico e preço solto
//
// Duas telas para a mesma coisa não são só inconsistência visual: a segunda não
// passa pela matriz de preço, então dava para sair um orçamento por um valor
// que a cascata jamais deixaria — sem faixa de metragem, sem mínimo e sem o
// check de nota. O caminho "manual" era um furo na precificação inteira.
//
// AGORA existe UM caminho: criar orçamento = criar o lead e cair na tela dele,
// que é onde a cascata mora. `?novo=1` abre o cadastro já no funil.
//
// ⚠️ A rota NÃO foi apagada de propósito — está em link salvo, em botão e na
// memória muscular de quem usa. Redirecionar leva a pessoa para o lugar certo;
// um 404 só a deixaria sem saber por onde criar.
import { redirect } from 'next/navigation'
import { TelaNovoOrcamento } from '@/app/painel/pedidos/novo/tela'

export default async function NovoOrcamentoPage({ searchParams }: { searchParams: Promise<{ negocio?: string }> }) {
  const sp = await searchParams
  // COM `?negocio=` é outra coisa: a CONFIRMAÇÃO da venda, o duplo check dos
  // itens antes de mandar para o PCP. Rodrigo aprovou esse passo ("deixa pra
  // pessoa criar orçamento e depois alguém liberar mesmo"), então ele fica.
  if (!sp.negocio) redirect('/painel/crm?novo=1')
  return <TelaNovoOrcamento searchParams={searchParams} />
}
