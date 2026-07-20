// Cadastros → Materiais → Novo.

import { PageHeader } from '@/components/ui'
import { guardCadastros } from '@/app/painel/cadastros/shared'
import { Banner, CadastrosTabs } from '@/app/painel/cadastros/partes'
import { criarMaterial } from '@/app/painel/cadastros/actions'
import { FormMaterial } from '@/app/painel/cadastros/materiais/form'

export default async function NovoMaterialPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string }>
}) {
  await guardCadastros()
  const sp = await searchParams

  return (
    <div>
      <PageHeader titulo="Novo material" sub="Bobina, isolante, cola ou filme — com peso por unidade e mínimos" />
      <CadastrosTabs ativa="materiais" />
      <Banner erro={sp.erro} />
      <FormMaterial action={criarMaterial} textoBotao="Criar material" />
    </div>
  )
}
