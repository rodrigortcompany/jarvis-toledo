// Cadastros → Máquinas → Nova.

import { PageHeader } from '@/components/ui'
import { guardCadastros } from '@/app/painel/cadastros/shared'
import { Banner, CadastrosTabs } from '@/app/painel/cadastros/partes'
import { criarMaquina } from '@/app/painel/cadastros/actions'
import { FormMaquina } from '@/app/painel/cadastros/maquinas/form'

export default async function NovaMaquinaPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string }>
}) {
  await guardCadastros()
  const sp = await searchParams

  return (
    <div>
      <PageHeader titulo="Nova máquina" sub="Cadastre a máquina e os modelos de telha que ela fabrica" />
      <CadastrosTabs ativa="maquinas" />
      <Banner erro={sp.erro} />
      <FormMaquina action={criarMaquina} textoBotao="Criar máquina" />
    </div>
  )
}
