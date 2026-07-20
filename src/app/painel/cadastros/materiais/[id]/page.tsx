// Cadastros → Materiais → Editar (+ inativar/reativar).

import { notFound } from 'next/navigation'
import { db, fmtNum } from '@/lib/data'
import { Badge, Btn, Card, PageHeader } from '@/components/ui'
import { guardCadastros, rotuloUnidade, type MaterialRow } from '@/app/painel/cadastros/shared'
import { Banner, CadastrosTabs } from '@/app/painel/cadastros/partes'
import { alternarAtivoMaterial, atualizarMaterial } from '@/app/painel/cadastros/actions'
import { FormMaterial } from '@/app/painel/cadastros/materiais/form'

export default async function EditarMaterialPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ erro?: string; ok?: string }>
}) {
  await guardCadastros()
  const { id } = await params
  const sp = await searchParams

  const { data: material } = await db().from('toledo_materiais').select('*').eq('id', id).maybeSingle()
  if (!material) notFound()
  const m = material as unknown as MaterialRow

  return (
    <div>
      <PageHeader
        titulo={m.nome}
        sub={`Material · estoque atual ${fmtNum(Number(m.estoque_atual), 0)} ${rotuloUnidade(m.unidade)} (movimente em Estoque MP)`}
        acoes={m.ativo ? <Badge v="verde">ATIVO</Badge> : <Badge v="vermelho">INATIVO</Badge>}
      />
      <CadastrosTabs ativa="materiais" />
      <Banner erro={sp.erro} ok={sp.ok} />

      <FormMaterial material={m} action={atualizarMaterial} textoBotao="Salvar material" />

      <Card className="p-5 mt-4 flex items-center justify-between gap-4 flex-wrap">
        <p className="text-sm text-gray-500">
          {m.ativo
            ? 'Material em receita não pode ser inativado — tire das receitas primeiro.'
            : 'Reativar volta o material para os selects de receita e estoque.'}
        </p>
        <form action={alternarAtivoMaterial}>
          <input type="hidden" name="id" value={m.id} />
          <input type="hidden" name="ativo" value={m.ativo ? '0' : '1'} />
          <Btn variante={m.ativo ? 'perigo' : 'secundario'}>{m.ativo ? 'Inativar material' : 'Reativar material'}</Btn>
        </form>
      </Card>
    </div>
  )
}
