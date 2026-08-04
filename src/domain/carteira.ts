/**
 * CARTEIRA DA VENDEDORA — isolamento de dados entre vendedoras.
 *
 * REGRA (Rodrigo, 04/08/2026): "Cada VENDEDORA só vê os pedidos/orçamentos que
 * ela é responsável (UMA VENDEDORA NÃO VÊ NADA DA OUTRA)."
 *
 * Já valia no funil (CRM) desde a Fase 2. Em ORÇAMENTOS/PEDIDOS não valia: a
 * lista trazia a tabela inteira e o detalhe abria por id, então bastava trocar o
 * número na URL para ler a venda da colega — cliente, telefone, valor e desconto.
 *
 * ⚠️ FAIL-CLOSED: pedido SEM vendedor não é de ninguém, logo nenhuma vendedora o
 * vê. O contrário ("sem dono é de todas") transformaria todo pedido importado do
 * ERP sem vendedor num vazamento silencioso. Gestão (admin/pcp/financeiro/
 * logística) continua enxergando tudo, inclusive os órfãos — é lá que eles
 * aparecem para ser atribuídos.
 *
 * ⚠️ Isto é um filtro de DADOS, não de tela. Continua valendo junto com
 * `permissoes.ts` (quem abre a tela): a vendedora abre a tela de Pedidos e, lá
 * dentro, só existem os pedidos dela.
 */

export interface QuemOlha {
  papel: string
  user_id: string
}

/**
 * `user_id` quando a leitura precisa ser filtrada; `null` quando a pessoa
 * enxerga a carteira inteira. É o valor que vai direto no `.eq('vendedor_id', …)`.
 */
export function escopoCarteira(quem: QuemOlha): string | null {
  return quem.papel === 'vendedor' ? quem.user_id : null
}

/** Esta pessoa pode abrir ESTE documento? Usado no detalhe e nos impressos. */
export function podeVerDocumento(quem: QuemOlha, doc: { vendedor_id?: string | null }): boolean {
  const escopo = escopoCarteira(quem)
  if (escopo == null) return true
  return doc.vendedor_id === escopo
}
