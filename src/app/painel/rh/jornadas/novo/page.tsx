// Jornadas → Nova.

import { PageHeader } from '@/components/ui'
import { guardaRh } from '@/app/painel/rh/shared'
import { FormJornada } from '@/app/painel/rh/jornadas/form'

export const dynamic = 'force-dynamic'

export default async function NovaJornadaPage() {
  await guardaRh()

  return (
    <div className="p-4 sm:p-6">
      <PageHeader titulo="Nova jornada" sub="Uma linha por dia da semana — deixe os quatro campos vazios para folga." />
      <FormJornada />
    </div>
  )
}
