// A VENDA FECHADA NÃO SE REESCREVE.
//
// Kaique, na call de 18/08/2026, e Rodrigo de novo em 24/08:
//
//   "Hoje está sendo vendido a cem reais o metro. Amanhã teve aumento de trinta
//    por cento no aço e vai ser vendido a cento e trinta. Os que foram vendidos
//    hoje têm que ficar no sistema tudo certinho e amarrado que foi vendido a
//    cem. No sistema deles, eles mudavam o valor de um insumo e todas as vendas
//    anteriores também tinham o valor alterado. Isso não pode acontecer."
//
// O preço vendido é COLUNA GRAVADA, nunca conta refeita: `preco_metro` no item
// do negócio e `preco_m2` no item do pedido. Mudar o custo da bobina hoje não
// encosta em linha nenhuma que já existe — está provado com dado real: o pedido
// 10027, vendido em 11/08 a R$ 96,86/m, continua R$ 96,86 depois que a régua de
// preço mudou em 21/08 e passou a calcular R$ 78,59 para a mesma telha. 19% de
// diferença, e a venda não se mexeu.
//
// 🔴 O QUE ESTAVA ABERTO (auditoria 24/08/2026). Quatro ações do CRM reescrevem
// o item do negócio — adicionar, editar, remover e trocar a tabela C/Papel ↔
// S/Papel — e nenhuma delas perguntava se aquele negócio já tinha virado pedido
// LIBERADO. As três primeiras mudam a composição da venda; a quarta é a pior,
// porque REPRECIFICA tudo pela régua de HOJE.
//
// Não era o mesmo defeito do sistema antigo (aqui exige alguém clicar; lá o
// reajuste de insumo bastava), mas o estrago é o mesmo: o valor registrado de
// uma venda fechada mudando depois do fato. E ficava pior por ser silencioso e
// PELA METADE — o pedido não se mexia (`sincronizarOrcamentoDoNegocio` desiste
// quando `liberado_em` existe), mas o funil e o PDF do orçamento passavam a
// mostrar outro número. Dois documentos da mesma venda com preços diferentes é
// pior que os dois errados juntos.
//
// A régua mora aqui, uma vez só, e as quatro portas consultam.

export interface DocumentoDaVenda {
  numero: number | null
  liberado_em: string | null
}

/**
 * A venda já está trancada? Trancada = o documento foi LIBERADO.
 *
 * O corte é `liberado_em`, não a etapa do funil. Etapa é intenção da vendedora e
 * volta atrás; liberação é o ato do financeiro que manda para a fábrica — dali
 * em diante existe aço sendo cortado com base naquele número.
 */
export function vendaTravada(doc: DocumentoDaVenda | null | undefined): boolean {
  return Boolean(doc?.liberado_em)
}

/**
 * O recado para quem tentou mexer — ou `null` quando pode mexer.
 *
 * Diz o número do pedido de propósito: "não pode editar" sem dizer o que já
 * aconteceu com aquela venda manda a pessoa procurar o motivo sozinha.
 */
export function motivoDaTrava(doc: DocumentoDaVenda | null | undefined): string | null {
  if (!vendaTravada(doc)) return null
  const onde = doc?.numero != null ? `o pedido ${doc.numero}` : 'um pedido'
  return `Esta venda virou ${onde} e já foi liberada para produção — o que foi vendido não muda mais. Para corrigir valor ou item, fale com o financeiro.`
}
