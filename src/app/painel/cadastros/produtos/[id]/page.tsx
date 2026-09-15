// Cadastros → Produtos → Editar (+ inativar/reativar + atalho pra receita).

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { db } from '@/lib/data'
import { Badge, Btn, Card, PageHeader } from '@/components/ui'
import { guardCadastros, rotuloTipoProduto, type ProdutoRow } from '@/app/painel/cadastros/shared'
import { Banner, CadastrosTabs } from '@/app/painel/cadastros/partes'
import { alternarAtivoProduto, atualizarProduto } from '@/app/painel/cadastros/actions'
import { FormProduto } from '@/app/painel/cadastros/produtos/form'

export default async function EditarProdutoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ erro?: string; ok?: string }>
}) {
  await guardCadastros()
  const { id } = await params
  const sp = await searchParams

  const svc = db()
  const [{ data: produto }, { data: receita }, { data: materiais }] = await Promise.all([
    svc.from('toledo_produtos').select('*').eq('id', id).maybeSingle(),
    svc.from('toledo_receitas').select('id').eq('produto_id', id).maybeSingle(),
    svc.from('toledo_materiais').select('id, nome').eq('categoria', 'OUTRO').eq('unidade', 'un').eq('ativo', true).order('nome'),
  ])
  if (!produto) notFound()
  const p = produto as unknown as ProdutoRow
  // O material atual SEMPRE na lista, mesmo inativo ou fora do filtro: senão
  // salvar o produto por outro motivo apagava o vínculo em silêncio.
  const materiaisRevenda = ((materiais ?? []) as { id: string; nome: string }[]).slice()
  if (p.material_revenda_id && !materiaisRevenda.some((m) => m.id === p.material_revenda_id)) {
    const { data: atual } = await svc.from('toledo_materiais').select('id, nome').eq('id', p.material_revenda_id).maybeSingle()
    if (atual) materiaisRevenda.unshift(atual as { id: string; nome: string })
  }

  return (
    <div>
      <PageHeader
        titulo={p.nome}
        sub={`Produto · ${rotuloTipoProduto(p.tipo)}`}
        acoes={
          <div className="flex items-center gap-2">
            {p.ativo ? <Badge v="verde">ATIVO</Badge> : <Badge v="vermelho">INATIVO</Badge>}
            <Link
              href={`/painel/cadastros/receitas/${p.id}`}
              className="inline-block rounded-lg px-3.5 py-2 text-sm font-semibold bg-gray-900 text-white hover:bg-gray-800 transition"
            >
              {receita ? 'Editar receita' : 'Montar receita'}
            </Link>
          </div>
        }
      />
      <CadastrosTabs ativa="produtos" />
      <Banner erro={sp.erro} ok={sp.ok} />

      <FormProduto produto={p} action={atualizarProduto} textoBotao="Salvar produto" materiaisRevenda={materiaisRevenda} />

      <Card className="p-5 mt-4 flex items-center justify-between gap-4 flex-wrap">
        <p className="text-sm text-gray-500">
          {p.ativo
            ? 'Inativar tira o produto das telas de venda e produção — o histórico continua intacto.'
            : 'Reativar volta o produto para as telas de venda e produção.'}
        </p>
        <form action={alternarAtivoProduto}>
          <input type="hidden" name="id" value={p.id} />
          <input type="hidden" name="ativo" value={p.ativo ? '0' : '1'} />
          <Btn variante={p.ativo ? 'perigo' : 'secundario'}>{p.ativo ? 'Inativar produto' : 'Reativar produto'}</Btn>
        </form>
      </Card>
    </div>
  )
}
