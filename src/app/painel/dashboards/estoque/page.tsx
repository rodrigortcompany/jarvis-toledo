// Dashboard da área ESTOQUE MP — só leitura. Server Component (sem 'use client').
// KPIs prontos de dashboardEstoque() + detalhe: materiais abaixo do mínimo,
// contagem por categoria e valor em estoque. Acesso: pcp (admin sempre passa).

import Link from 'next/link'
import { fmtNum } from '@/lib/data'
import { Badge, Card, Kpi, PageHeader, Tabela, Td, Th, Vazio } from '@/components/ui'
import { dashboardEstoque } from '@/app/painel/dashboards/metricas'
import { guardArea, AREA_TITULO } from '@/app/painel/dashboards/shared'

export default async function DashboardEstoquePage() {
  await guardArea('pcp')
  const dash = await dashboardEstoque()

  const categorias = Object.entries(dash.porCategoria).sort((a, b) => b[1] - a[1])

  return (
    <div>
      <PageHeader
        titulo={AREA_TITULO.estoque}
        sub="Panorama da matéria-prima — reposição, categorias e valor imobilizado"
        acoes={
          <Link
            href="/painel/estoque"
            className="inline-block rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 shadow-sm transition hover:bg-gray-50"
          >
            Ver estoque
          </Link>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {dash.kpis.map((k, i) => (
          <Kpi key={i} titulo={k.titulo} valor={k.valor} sub={k.sub} v={k.tom} />
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Materiais abaixo do mínimo (2/3) */}
        <div className="lg:col-span-2">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wide text-gray-500">
              Abaixo do mínimo
            </h2>
            {dash.baixos.length > 0 && (
              <Badge v="vermelho">{fmtNum(dash.baixos.length, 0)} para repor</Badge>
            )}
          </div>

          {dash.baixos.length === 0 ? (
            <Card>
              <Vazio msg="Nenhum material abaixo do mínimo. Estoque saudável." />
            </Card>
          ) : (
            <Tabela>
              <thead>
                <tr>
                  <Th>Material</Th>
                  <Th>Categoria</Th>
                  <Th className="text-right">Estoque</Th>
                  <Th className="text-right">Mínimo</Th>
                </tr>
              </thead>
              <tbody>
                {dash.baixos.map((m, i) => (
                  <tr key={i}>
                    <Td className="font-medium text-grafite">{m.nome}</Td>
                    <Td>
                      <Badge v="cinza">{m.categoria}</Badge>
                    </Td>
                    <Td className="text-right tnum font-semibold text-red-700">
                      {fmtNum(m.estoque, 0)} kg
                    </Td>
                    <Td className="text-right tnum text-gray-500">{fmtNum(m.minimo, 0)} kg</Td>
                  </tr>
                ))}
              </tbody>
            </Tabela>
          )}
        </div>

        {/* Lateral: categorias + valor em estoque (1/3) */}
        <div className="space-y-6">
          <Card className="p-5">
            <h2 className="text-sm font-bold uppercase tracking-wide text-gray-500">Por categoria</h2>
            <div className="mt-1 h-0.5 w-9 rounded-full bg-verde" />
            {categorias.length === 0 ? (
              <p className="mt-4 text-sm text-gray-400">Nenhum material ativo.</p>
            ) : (
              <div className="mt-4 flex flex-wrap gap-2">
                {categorias.map(([cat, n]) => (
                  <Badge key={cat} v="azul">
                    {cat} · {fmtNum(n, 0)}
                  </Badge>
                ))}
              </div>
            )}
            <p className="mt-4 text-xs text-gray-400">
              {fmtNum(dash.total, 0)} materiais ativos no total
            </p>
          </Card>

          <Card className="p-5">
            <h2 className="text-sm font-bold uppercase tracking-wide text-gray-500">
              Valor em estoque
            </h2>
            <div className="mt-1 h-0.5 w-9 rounded-full bg-verde" />
            <p className="mt-3 text-2xl font-extrabold tnum text-blue-700">
              R$ {fmtNum(dash.valorEstoque, 0)}
            </p>
            <p className="mt-0.5 text-xs text-gray-400">custo estimado da matéria-prima</p>
          </Card>
        </div>
      </div>
    </div>
  )
}
