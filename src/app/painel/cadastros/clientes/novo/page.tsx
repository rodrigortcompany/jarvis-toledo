// Cadastros → Clientes → Novo (após criar, redireciona pra cadastrar endereço).

import { PageHeader } from '@/components/ui'
import { guardCadastros } from '@/app/painel/cadastros/shared'
import { Banner, CadastrosTabs } from '@/app/painel/cadastros/partes'
import { criarCliente } from '@/app/painel/cadastros/actions'
import { FormCliente } from '@/app/painel/cadastros/clientes/form'

export default async function NovoClientePage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string }>
}) {
  await guardCadastros()
  const sp = await searchParams

  return (
    <div>
      <PageHeader titulo="Novo cliente" sub="Depois de criar, cadastre o endereço de entrega" />
      <CadastrosTabs ativa="clientes" />
      <Banner erro={sp.erro} />
      <FormCliente action={criarCliente} textoBotao="Criar cliente" />
    </div>
  )
}
