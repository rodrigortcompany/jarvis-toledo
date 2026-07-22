// Financeiro → Fornecedores (lista + cadastro rápido). Base das contas a pagar.

import Link from 'next/link'
import { db } from '@/lib/data'
import { Badge, Card, Kpi, PageHeader, Tabela, Td, Th, Vazio } from '@/components/ui'
import { guardFinanceiro } from '@/app/painel/financeiro/shared'
import { formatarCNPJ, rotuloCategoria } from '@/domain/fornecedor'
import { FormFornecedor } from './form'
import { toggleFornecedorAtivo } from './actions'

interface Row {
  id: string
  razao_social: string
  nome_fantasia: string | null
  cnpj: string | null
  categoria_compra: string | null
  prazo_medio_dias: number | null
  ativo: boolean
}

export default async function FornecedoresPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string; ok?: string }>
}) {
  await guardFinanceiro()
  const sp = await searchParams

  const { data, error } = await db()
    .from('toledo_fin_fornecedores')
    .select('id, razao_social, nome_fantasia, cnpj, categoria_compra, prazo_medio_dias, ativo')
    .order('ativo', { ascending: false })
    .order('razao_social')
  if (error) throw new Error(`Erro ao carregar os fornecedores: ${error.message}`)
  const fornecedores = (data ?? []) as unknown as Row[]
  const ativos = fornecedores.filter((f) => f.ativo).length

  return (
    <div>
      <PageHeader titulo="Fornecedores" sub="Quem a fábrica paga — a base das contas a pagar" />

      {sp.erro && <Card className="mb-4 border-red-300 bg-red-50 p-3 text-sm text-red-800">{sp.erro}</Card>}
      {sp.ok && <Card className="mb-4 border-verde/40 bg-verde-claro p-3 text-sm text-verde-escuro">{sp.ok}</Card>}

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Kpi titulo="Fornecedores" valor={String(fornecedores.length)} sub="cadastrados" />
        <Kpi titulo="Ativos" valor={String(ativos)} sub="disponíveis p/ compra" v="verde" />
      </div>

      <Card className="mb-6 p-4">
        <details>
          <summary className="cursor-pointer select-none font-bold text-grafite">＋ Novo fornecedor</summary>
          <div className="mt-4 border-t border-gray-100 pt-4">
            <FormFornecedor />
          </div>
        </details>
      </Card>

      {fornecedores.length === 0 ? (
        <Card>
          <Vazio msg="Nenhum fornecedor ainda. Cadastre acima (aço/bobina, isolante, energia, transporte, contador) para começar a lançar contas a pagar." />
        </Card>
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Fornecedor</Th>
              <Th>CNPJ</Th>
              <Th>Categoria</Th>
              <Th>Prazo</Th>
              <Th>Status</Th>
              <Th className="text-right">Ação</Th>
            </tr>
          </thead>
          <tbody>
            {fornecedores.map((f) => (
              <tr key={f.id} className={f.ativo ? '' : 'opacity-60'}>
                <Td className="font-medium text-grafite">
                  <div className="flex flex-wrap items-center gap-2">
                    <span>{f.razao_social}</span>
                    {f.nome_fantasia && <span className="text-xs text-gray-400">“{f.nome_fantasia}”</span>}
                  </div>
                </Td>
                <Td className="tnum text-gray-600">{f.cnpj ? formatarCNPJ(f.cnpj) : <span className="text-gray-400">—</span>}</Td>
                <Td>
                  {f.categoria_compra ? <Badge v="cinza">{rotuloCategoria(f.categoria_compra)}</Badge> : <span className="text-gray-400">—</span>}
                </Td>
                <Td className="tnum text-gray-600">{f.prazo_medio_dias != null ? `${f.prazo_medio_dias}d` : <span className="text-gray-400">—</span>}</Td>
                <Td>{f.ativo ? <Badge v="verde">Ativo</Badge> : <Badge v="cinza">Inativo</Badge>}</Td>
                <Td className="text-right">
                  <div className="flex items-center justify-end gap-2">
                    <Link
                      href={`/painel/financeiro/fornecedores/${f.id}`}
                      className="inline-block rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 transition hover:bg-gray-50"
                    >
                      Editar
                    </Link>
                    <form action={toggleFornecedorAtivo}>
                      <input type="hidden" name="id" value={f.id} />
                      <input type="hidden" name="ativar" value={f.ativo ? '0' : '1'} />
                      <button
                        type="submit"
                        className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-600 transition hover:bg-gray-50"
                      >
                        {f.ativo ? 'Desativar' : 'Reativar'}
                      </button>
                    </form>
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      )}
    </div>
  )
}
