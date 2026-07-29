// ADENDO A2 — Capacidade de produção: quanto m² de cada produto dá pra fazer com
// as bobinas que estão no chão hoje. Regra pura em domain/bobina.ts. PCP/admin.

import Link from 'next/link'
import { redirect } from 'next/navigation'
import { db, exigirTelaDaRota, fmtNum } from '@/lib/data'
import { Badge, Card, Kpi, PageHeader, Tabela, Td, Th, Vazio } from '@/components/ui'
import { capacidadeProducao, ordenarPorCapacidade, type ProdutoBobinas } from '@/domain/bobina'

interface ReceitaRow {
  produto: { id: string; nome: string; ativo: boolean } | null
  itens: { qtd_por_metro: number | string; material: { id: string; nome: string; categoria: string; estoque_atual: number | string | null } | null }[]
}

export default async function CapacidadePage() {
  try {
    await exigirTelaDaRota('pcp')
  } catch {
    redirect('/sem-acesso')
  }

  const { data, error } = await db()
    .from('toledo_receitas')
    .select('produto:produto_id(id, nome, ativo), itens:toledo_receita_base_itens(qtd_por_metro, material:material_id(id, nome, categoria, estoque_atual))')
  if (error) throw new Error(`Erro ao carregar receitas: ${error.message}`)

  const rows = (data ?? []) as unknown as ReceitaRow[]
  const produtos: ProdutoBobinas[] = rows
    .filter((r) => r.produto && r.produto.ativo !== false)
    .map((r) => ({
      produtoId: r.produto!.id,
      nome: r.produto!.nome,
      bobinas: (r.itens ?? [])
        .filter((i) => i.material?.categoria === 'BOBINA')
        .map((i) => ({
          materialId: i.material!.id,
          materialNome: i.material!.nome,
          qtdPorM2: Number(i.qtd_por_metro),
          estoqueKg: Number(i.material!.estoque_atual ?? 0),
        })),
    }))

  const caps = ordenarPorCapacidade(capacidadeProducao(produtos))
  const comBobina = caps.filter((c) => !c.semBobina)
  const totalM2 = comBobina.reduce((s, c) => s + c.m2Produzivel, 0)

  return (
    <div>
      <PageHeader
        titulo="Capacidade de produção"
        sub="Com as bobinas em estoque hoje, quanto m² dá pra produzir de cada produto"
        acoes={
          <Link href="/painel/estoque" className="inline-block rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50">
            ← Voltar ao estoque
          </Link>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Kpi titulo="Produtos com bobina" valor={String(comBobina.length)} sub="têm receita de bobina" v="azul" />
        <Kpi titulo="Capacidade somada" valor={`${fmtNum(totalM2, 0)} m²`} sub="soma de todos (referencial)" v="verde" />
      </div>

      {caps.length === 0 ? (
        <Card>
          <Vazio msg="Nenhum produto com receita cadastrada. Cadastre as receitas (bobina + kg/m²) para ver a capacidade." />
        </Card>
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Produto</Th>
              <Th className="text-right">Dá pra produzir</Th>
              <Th>Limitado pela bobina</Th>
              <Th className="text-right">Estoque da bobina</Th>
              <Th className="text-right">Consumo</Th>
            </tr>
          </thead>
          <tbody>
            {caps.map((c) => (
              <tr key={c.produtoId}>
                <Td className="font-medium text-grafite">{c.nome}</Td>
                <Td className="text-right">
                  {c.semBobina ? (
                    <Badge v="cinza">sem bobina na receita</Badge>
                  ) : (
                    <span className="tnum font-bold text-verde-escuro">{fmtNum(c.m2Produzivel, 0)} m²</span>
                  )}
                </Td>
                <Td>{c.limitante ? c.limitante.materialNome : <span className="text-gray-400">—</span>}</Td>
                <Td className="tnum text-right">{c.limitante ? `${fmtNum(c.limitante.estoqueKg, 0)} kg` : '—'}</Td>
                <Td className="tnum text-right text-gray-500">{c.limitante ? `${fmtNum(c.limitante.qtdPorM2, 3)} kg/m²` : '—'}</Td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      )}

      <p className="mt-4 text-xs text-gray-400">
        Cálculo: para cada produto, o m² produzível é limitado pela bobina mais escassa (estoque em kg ÷ consumo em kg/m² da receita).
        A capacidade somada é referencial — as mesmas bobinas podem servir a mais de um produto.
      </p>
    </div>
  )
}
