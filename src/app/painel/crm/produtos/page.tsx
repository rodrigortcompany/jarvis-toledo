// Catálogo de Produtos do CRM (só leitura). Server Component: guardCRM no topo,
// lista os produtos com o preço VIGENTE hoje (catalogoProdutosCRM). É referência
// — para usar numa venda, abre-se o negócio e anexa-se o produto pela sua tela.
// Nada de mutação aqui.

import Link from 'next/link'
import { fmtNum } from '@/lib/data'
import { Badge, PageHeader, Tabela, Td, Th, Vazio } from '@/components/ui'
import { catalogoProdutosCRM, guardCRM } from '@/app/painel/crm/shared'
import { rotuloTipoTelha } from '@/domain/precificacao'

export default async function ProdutosCrmPage() {
  await guardCRM()
  const produtos = await catalogoProdutosCRM()

  return (
    <div>
      <PageHeader
        titulo="Produtos"
        sub="Catálogo do CRM com o preço vigente hoje (R$ por metro linear)."
        acoes={
          <Link
            href="/painel/crm"
            className="inline-block rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
          >
            ← Voltar ao funil
          </Link>
        }
      />

      {produtos.length === 0 ? (
        <Vazio msg="Nenhum produto no catálogo." />
      ) : (
        <>
          <Tabela>
            <thead>
              <tr>
                <Th>Produto</Th>
                <Th>Tipo</Th>
                <Th className="text-right">Preço vigente</Th>
              </tr>
            </thead>
            <tbody>
              {produtos.map((p) => (
                <tr key={p.id}>
                  <Td className="font-semibold text-grafite">{p.nome}</Td>
                  <Td>
                    <Badge v="azul">{p.tipo}</Badge>
                  </Td>
                  <Td className="text-right tnum">
                    {p.precoUnitario != null ? (
                      // Parafuso: preço final por peça (15/09/2026).
                      <span className="font-semibold text-grafite">
                        R$ {fmtNum(p.precoUnitario)}
                        <span className="ml-1 text-xs font-normal text-gray-400">/peça</span>
                      </span>
                    ) : p.unidadeVenda === 'UN' ? (
                      <span className="text-xs text-gray-500">preço do metro da {p.matrizTipo ? rotuloTipoTelha(p.matrizTipo) : 'telha'}, por peça</span>
                    ) : p.precoM2 != null ? (
                      <span className="font-semibold text-grafite">
                        R$ {fmtNum(p.precoM2)}
                        <span className="ml-1 text-xs font-normal text-gray-400">/m</span>
                      </span>
                    ) : (
                      <Badge v="cinza">sem preço</Badge>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Tabela>

          <p className="mt-4 text-xs text-gray-400">
            Para usar numa venda, abra o negócio e anexe o produto.
          </p>
        </>
      )}
    </div>
  )
}
