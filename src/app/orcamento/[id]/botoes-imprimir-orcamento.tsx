// OS DOIS IMPRESSOS NO TOPO DO DOCUMENTO — simples e completo, lado a lado.
//
// 🔴 PEDIDO DO RODRIGO (14/09/2026, print do cabeçalho "Voltar · Ligar ·
// Imprimir orçamento · PDF de Produção"): "os botões Orçamento Simples e
// Orçamento completo devem ficar aqui: AMBOS". Antes havia um botão só, que abria
// a versão simples e deixava a escolha escondida dentro da outra aba.
//
// Cada botão abre a versão já pedindo a impressão (`imprimir=1`): quem clica em
// "completo" quer o completo no papel, sem um segundo clique na aba nova. A barra
// de lá continua servindo para trocar de versão.
//
// Usado no negócio do CRM e no detalhe do orçamento/pedido — um lugar só para os
// dois não divergirem de novo.

import Link from 'next/link'

const CLASSE =
  'inline-flex items-center whitespace-nowrap rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50'

export function BotoesImprimirOrcamento({
  negocioId,
  palavra = 'Orçamento',
}: {
  negocioId: string
  /** "Orçamento" ou "Pedido" — a palavra segue o documento (`palavraDocumento`). */
  palavra?: string
}) {
  return (
    <>
      <Link href={`/orcamento/${negocioId}?modelo=simples&imprimir=1`} target="_blank" className={CLASSE}>
        🖨 {palavra} simples
      </Link>
      <Link href={`/orcamento/${negocioId}?modelo=completo&imprimir=1`} target="_blank" className={CLASSE}>
        🖨 {palavra} completo
      </Link>
    </>
  )
}
