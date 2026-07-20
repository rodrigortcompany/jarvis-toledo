// Editar cadência — Server Component. Carrega a cadência e seus passos e entrega
// ao editor (Client). Gestão apenas (admin + pcp) via guardComercial.

import { notFound } from 'next/navigation'
import { db } from '@/lib/data'
import { PageHeader } from '@/components/ui'
import { guardComercial } from '../../shared'
import type { CadenciaRow, PassoRow } from '../../tipos'
import { EditorCadencia } from '../editor-cadencia'

export default async function EditarCadenciaPage({ params }: { params: Promise<{ id: string }> }) {
  await guardComercial()
  const { id } = await params

  const svc = db()
  const { data: cadencia } = await svc
    .from('toledo_cadencias')
    .select('id, nome, descricao, ativo, tipo_funil, padrao')
    .eq('id', id)
    .maybeSingle()
  if (!cadencia) notFound()

  const { data: passos } = await svc
    .from('toledo_cadencia_passos')
    .select('id, cadencia_id, ordem, offset_dias, canal, titulo')
    .eq('cadencia_id', id)
    .order('ordem')

  return (
    <div>
      <PageHeader
        titulo="Editar cadência"
        sub="Ajuste os passos do follow-up — as mudanças valem para os próximos leads que entrarem"
      />
      <EditorCadencia cadencia={cadencia as unknown as CadenciaRow} passos={(passos ?? []) as unknown as PassoRow[]} />
    </div>
  )
}
