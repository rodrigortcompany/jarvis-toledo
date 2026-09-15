// Importador-ponte (PLANO 3.8): sobe o PDF do pedido de venda do ERP, o parser
// (domain puro) roda no client, o operador confere no preview e confirma.
// Carrega o catálogo pra casar cada telha do PDF com um produto cadastrado.

import Link from 'next/link'
import { db } from '@/lib/data'
import { PageHeader } from '@/components/ui'
import { guardMutacaoPedidos } from '@/app/painel/pedidos/shared'
import { normalizarProdutoOpcao, type ProdutoOpcao } from '@/app/painel/pedidos/tipos'
import { FormImportar } from '@/app/painel/pedidos/importar/form-importar'

export async function TelaImportarOrcamento() {
  await guardMutacaoPedidos()

  const { data } = await db()
    .from('toledo_produtos')
    .select('id, nome, tipo, largura_util_m, comprimento_max_m, atributos')
    .eq('ativo', true)
    // O papel do ERP antigo vira telha com medida; peça por unidade não casa aqui.
    .eq('unidade_venda', 'M')
    .order('nome')

  const produtos: ProdutoOpcao[] = (data ?? []).map((r) =>
    normalizarProdutoOpcao(r as Parameters<typeof normalizarProdutoOpcao>[0]),
  )

  return (
    <>
      <PageHeader
        titulo="Importar orçamento do ERP"
        sub="Ponte enquanto o comercial não migra: sobe o PDF do pedido de venda, confere e entra como orçamento — vira pedido quando o financeiro liberar"
        acoes={
          <Link href="/painel/orcamentos" className="inline-flex items-center rounded-lg px-3.5 py-2 text-sm font-semibold border border-gray-300 bg-white text-gray-700 hover:bg-gray-50">
            ← Voltar
          </Link>
        }
      />
      {produtos.length === 0 ? (
        <p className="text-sm text-amber-700">
          Cadastre os produtos (telhas) em{' '}
          <Link href="/painel/cadastros/produtos" className="underline">Cadastros → Produtos</Link>{' '}
          antes de importar — o importador precisa casar cada telha do PDF com um produto.
        </p>
      ) : (
        <FormImportar produtos={produtos} />
      )}
    </>
  )
}
