// Cadastros → Produtos → Novo.

import { PageHeader } from '@/components/ui'
import { db } from '@/lib/data'
import { guardCadastros } from '@/app/painel/cadastros/shared'
import { Banner, CadastrosTabs } from '@/app/painel/cadastros/partes'
import { criarProduto } from '@/app/painel/cadastros/actions'
import { FormProduto } from '@/app/painel/cadastros/produtos/form'

export default async function NovoProdutoPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string }>
}) {
  await guardCadastros()
  const sp = await searchParams
  const { data: materiais } = await db().from('toledo_materiais').select('id, nome').eq('categoria', 'OUTRO').eq('unidade', 'un').eq('ativo', true).order('nome')

  return (
    <div>
      <PageHeader titulo="Novo produto" sub="Cadastre o perfil de telha e o que pode ser vendido dele" />
      <CadastrosTabs ativa="produtos" />
      <Banner erro={sp.erro} />
      <FormProduto action={criarProduto} textoBotao="Criar produto" materiaisRevenda={(materiais ?? []) as { id: string; nome: string }[]} />
    </div>
  )
}
