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

/**
 * Lê a seleção de vendedoras da URL (`?vendedoras=a,b`).
 *
 * 🔴 MORA NO DOMÍNIO, e não junto do componente de filtro, porque QUEM CHAMA É O
 * SERVIDOR. Ela nasceu exportada de `filtro-vendedora.tsx`, que tem
 * `'use client'` — e o painel inteiro caiu em produção com "Attempted to call
 * vendedorasDaUrl() from the server but vendedorasDaUrl is on the client"
 * (11/08/2026). O `npm run build` passa limpo nesse caso: só o runtime acusa.
 *
 * Regra: função que o servidor chama não pode viver em módulo `'use client'`,
 * mesmo que seja pura. De um arquivo client o servidor só pode receber
 * componente ou tipo.
 *
 * Devolve `[]` para "todas" — nunca a ambiguidade `null` vs `[]`. Compatível com
 * o `?vendedora=<id>` antigo (era seleção única), para link já mandado no
 * WhatsApp continuar funcionando.
 */
export function vendedorasDaUrl(sp: { vendedoras?: string; vendedora?: string }): string[] {
  const bruto = sp.vendedoras?.trim() || sp.vendedora?.trim() || ''
  if (!bruto) return []
  return bruto
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean)
}

/** Esta pessoa pode abrir ESTE documento? Usado no detalhe e nos impressos. */
export function podeVerDocumento(quem: QuemOlha, doc: { vendedor_id?: string | null }): boolean {
  const escopo = escopoCarteira(quem)
  if (escopo == null) return true
  return doc.vendedor_id === escopo
}
