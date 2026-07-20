// Cadastros → Produtos: lista (spec-catalogo §7.2).

import Link from 'next/link'
import { db, fmtNum } from '@/lib/data'
import { Badge, Card, PageHeader, Tabela, Td, Th, Vazio } from '@/components/ui'
import { guardCadastros, rotuloTipoProduto, type ProdutoRow } from '@/app/painel/cadastros/shared'
import { Banner, CadastrosTabs, LinkBtn } from '@/app/painel/cadastros/partes'

export default async function ProdutosPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string; ok?: string }>
}) {
  await guardCadastros()
  const sp = await searchParams

  const { data, error } = await db().from('toledo_produtos').select('*').order('nome')
  if (error) throw new Error(`Erro ao carregar produtos: ${error.message}`)
  const produtos = (data ?? []) as unknown as ProdutoRow[]

  return (
    <div>
      <PageHeader
        titulo="Produtos"
        sub="Perfis de telha: largura útil, comprimento máximo, cores e isolantes válidos"
        acoes={<LinkBtn href="/painel/cadastros/produtos/novo">+ Novo produto</LinkBtn>}
      />
      <CadastrosTabs ativa="produtos" />
      <Banner erro={sp.erro} ok={sp.ok} />

      {produtos.length === 0 ? (
        <Card>
          <Vazio msg="Nenhum produto cadastrado — comece pelo catálogo de telhas." />
        </Card>
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Produto</Th>
              <Th>Tipo</Th>
              <Th className="text-right">Largura útil (m)</Th>
              <Th className="text-right">Compr. máx (m)</Th>
              <Th>Cores</Th>
              <Th>Isolantes</Th>
              <Th>Situação</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {produtos.map((p) => (
              <tr key={p.id} className={p.ativo ? '' : 'opacity-60'}>
                <Td className="font-medium">
                  <Link href={`/painel/cadastros/produtos/${p.id}`} className="hover:text-verde">
                    {p.nome}
                  </Link>
                </Td>
                <Td>
                  <Badge v="azul">{rotuloTipoProduto(p.tipo)}</Badge>
                </Td>
                <Td className="text-right">{fmtNum(Number(p.largura_util_m))}</Td>
                <Td className="text-right">{fmtNum(Number(p.comprimento_max_m))}</Td>
                <Td className="text-gray-500 text-xs max-w-56">{(p.atributos.cores ?? []).join(', ') || '—'}</Td>
                <Td className="text-gray-500 text-xs max-w-56">
                  {(p.atributos.isolantes ?? []).map((i) => `${i.tipo} ${i.espessuras_mm.join('/')}`).join(' · ') ||
                    'sem isolante (simples)'}
                </Td>
                <Td>{p.ativo ? <Badge v="verde">ATIVO</Badge> : <Badge v="vermelho">INATIVO</Badge>}</Td>
                <Td>
                  <Link href={`/painel/cadastros/produtos/${p.id}`} className="text-sm font-semibold text-verde hover:underline">
                    Editar
                  </Link>
                </Td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      )}
    </div>
  )
}
