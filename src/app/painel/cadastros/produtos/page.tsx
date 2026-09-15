// Cadastros → Produtos: lista (spec-catalogo §7.2).

import Link from 'next/link'
import { db, fmtNum } from '@/lib/data'
import { Badge, Card, PageHeader, Tabela, Td, Th, Vazio } from '@/components/ui'
import { guardCadastros, rotuloTipoProduto, type ProdutoRow } from '@/app/painel/cadastros/shared'
import { rotuloTipoTelha } from '@/domain/precificacao'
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
                  {/* O TIPO É O DA MATRIZ DE PREÇO (Rodrigo, 04/08/2026: "o TIPO
                      é o PRODUTO. Tipo da telha = PRODUTO").
                      `p.tipo` guarda o perfil interno (TRAPEZIO_25, SANDUICHE…),
                      que ficou obsoleto quando os produtos viraram genéricos:
                      "Telha Galvalume" aparecia como "TRAPÉZIO 25", e Galvalume
                      não é perfil — pode ser qualquer um. O campo continua no
                      banco porque máquinas e receitas indexam por ele; só deixou
                      de ser o que se mostra. */}
                  {/* Peça mostra o próprio tipo: a cumieira guarda "Telha Simples" como
                      referência de PREÇO, e o selo "Simples" diria que ela é telha. */}
                  <Badge v="azul">
                    {p.unidade_venda === 'UN' ? rotuloTipoProduto(p.tipo) : p.matriz_tipo ? rotuloTipoTelha(p.matriz_tipo) : rotuloTipoProduto(p.tipo)}
                  </Badge>
                  {p.unidade_venda === 'UN' && (
                    <span className="ml-1.5 text-xs text-gray-500">
                      por peça{p.preco_unitario != null ? ` · R$ ${fmtNum(Number(p.preco_unitario))}` : ''}
                    </span>
                  )}
                </Td>
                <Td className="text-right">{p.unidade_venda === 'UN' ? '—' : fmtNum(Number(p.largura_util_m))}</Td>
                <Td className="text-right">{p.unidade_venda === 'UN' ? '—' : fmtNum(Number(p.comprimento_max_m))}</Td>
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
