// Financeiro → Fornecedores → editar.

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { db } from '@/lib/data'
import { Card, PageHeader } from '@/components/ui'
import { guardFinanceiro } from '@/app/painel/financeiro/shared'
import { FormFornecedor, type FornecedorInicial } from '../form'

export default async function EditarFornecedorPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ erro?: string }>
}) {
  await guardFinanceiro()
  const { id } = await params
  const sp = await searchParams

  const { data } = await db()
    .from('toledo_fin_fornecedores')
    .select('id, razao_social, nome_fantasia, cnpj, categoria_compra, prazo_medio_dias, contato, dados_bancarios, observacoes')
    .eq('id', id)
    .maybeSingle()
  if (!data) notFound()

  return (
    <div>
      <PageHeader
        titulo="Editar fornecedor"
        acoes={
          <Link href="/painel/financeiro/fornecedores" className="text-sm text-gray-500 underline hover:text-gray-700">
            ← Voltar
          </Link>
        }
      />
      {sp.erro && <Card className="mb-4 border-red-300 bg-red-50 p-3 text-sm text-red-800">{sp.erro}</Card>}
      <Card className="p-4">
        <FormFornecedor inicial={data as unknown as FornecedorInicial} />
      </Card>
    </div>
  )
}
