// Nova cadência — Server Component. Só carrega o editor (Client) em modo criação.
// Gestão apenas (admin + pcp) via guardComercial.

import { PageHeader } from '@/components/ui'
import { guardComercial } from '../../shared'
import { EditorCadencia } from '../editor-cadencia'

export default async function NovaCadenciaPage() {
  await guardComercial()

  return (
    <div>
      <PageHeader
        titulo="Nova cadência"
        sub="Monte a sequência de tarefas que a vendedora vai receber automaticamente quando um lead entrar"
      />
      <EditorCadencia />
    </div>
  )
}
