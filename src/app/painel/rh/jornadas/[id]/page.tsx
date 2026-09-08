// Jornadas → Editar + desativar/reativar.

import { notFound } from 'next/navigation'
import { Btn, Card, PageHeader } from '@/components/ui'
import { guardaRh, jornadas, funcionarios } from '@/app/painel/rh/shared'
import { alternarAtivoJornada } from '@/app/painel/rh/jornadas/actions'
import { FormJornada } from '@/app/painel/rh/jornadas/form'

export const dynamic = 'force-dynamic'

export default async function EditarJornadaPage({ params }: { params: Promise<{ id: string }> }) {
  await guardaRh()
  const { id } = await params
  const [listaJornadas, pessoal] = await Promise.all([jornadas(), funcionarios()])
  const jornada = listaJornadas.find((j) => j.id === id)
  if (!jornada) notFound()

  const emUso = pessoal.filter((f) => f.jornadaId === id).length

  return (
    <div className="p-4 sm:p-6">
      <PageHeader titulo={jornada.nome} sub="Editar jornada" />
      <FormJornada jornada={{ id: jornada.id, nome: jornada.nome, horarios: jornada.horarios }} />

      <Card className="mt-4 flex flex-wrap items-center justify-between gap-4 p-5">
        <p className="text-sm text-gray-500">
          {jornada.ativo ? (
            emUso > 0 ? (
              <>
                <strong className="text-grafite">
                  {emUso} funcionário{emUso > 1 ? 's usam' : ' usa'}
                </strong>{' '}
                esta jornada — desativar não tira ela de quem já está com ela, só some das opções para um cadastro novo.
              </>
            ) : (
              'Nenhum funcionário usa esta jornada ainda.'
            )
          ) : (
            'Reativar volta a jornada para as opções de cadastro.'
          )}
        </p>
        <form action={alternarAtivoJornada}>
          <input type="hidden" name="id" value={jornada.id} />
          <input type="hidden" name="ativo" value={jornada.ativo ? '0' : '1'} />
          <Btn variante={jornada.ativo ? 'perigo' : 'secundario'}>{jornada.ativo ? 'Desativar jornada' : 'Reativar jornada'}</Btn>
        </form>
      </Card>
    </div>
  )
}
