// Dashboard da área COMERCIAL — só leitura/exibição (Server Component).
// Números vêm de dashboardComercial(); a página não consulta o banco direto.
// Acesso: vendedor, pcp, financeiro (admin sempre passa) via guardArea.

import Link from 'next/link'
import { fmtNum } from '@/lib/data'
import { Badge, Card, Kpi, PageHeader, Tabela, Td, Th, Vazio } from '@/components/ui'
import { guardArea } from '@/app/painel/dashboards/shared'
import { dashboardComercial } from '@/app/painel/dashboards/metricas'

const reais = (v: number) => `R$ ${fmtNum(v, 0)}`

export default async function DashboardComercialPage() {
  await guardArea('vendedor', 'pcp', 'financeiro')
  const dash = await dashboardComercial()

  const totalFunil = dash.funil.reduce((s, e) => s + e.n, 0)

  return (
    <div>
      <PageHeader
        titulo="Comercial"
        sub="Visão do funil de vendas — leads, negociações e fechamento do mês"
        acoes={
          <Link
            href="/painel/crm"
            className="inline-block rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
          >
            Ver funil
          </Link>
        }
      />

      {/* KPIs da área */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {dash.kpis.map((k, i) => (
          <Kpi key={i} titulo={k.titulo} valor={k.valor} sub={k.sub} v={k.tom} />
        ))}
      </div>

      {/* Detalhe: funil + fechamento do mês */}
      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        {/* Funil por etapa */}
        <Card className="lg:col-span-2 p-5">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="font-bold text-grafite">Funil por etapa</h2>
            <span className="text-xs text-gray-400 tnum">{fmtNum(totalFunil, 0)} negócios</span>
          </div>
          {totalFunil === 0 ? (
            <Vazio msg="Nenhum negócio no funil ainda." />
          ) : (
            <Tabela>
              <thead>
                <tr>
                  <Th>Etapa</Th>
                  <Th className="text-right">Nº</Th>
                  <Th className="text-right">Valor</Th>
                </tr>
              </thead>
              <tbody>
                {dash.funil.map((e) => (
                  <tr key={e.etapa}>
                    <Td className="font-medium text-grafite">{e.etapa}</Td>
                    <Td className="text-right tnum">{fmtNum(e.n, 0)}</Td>
                    <Td className="text-right tnum text-gray-600">{reais(e.valor)}</Td>
                  </tr>
                ))}
              </tbody>
            </Tabela>
          )}
        </Card>

        {/* Fechamento do mês + tarefas */}
        <div className="grid gap-4 content-start">
          <Card className="p-5">
            <h2 className="font-bold text-grafite">Fechamento do mês</h2>
            <div className="mt-1 h-0.5 w-9 rounded-full bg-verde" />

            <div className="mt-4 flex items-baseline gap-2">
              <span className="text-3xl font-extrabold text-verde-escuro tnum">
                {fmtNum(dash.conversao, 0)}%
              </span>
              <span className="text-sm text-gray-500">de conversão</span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-lg bg-verde-claro px-3 py-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wide text-verde-escuro">Vendidos</p>
                <p className="text-xl font-extrabold text-verde-escuro tnum">{fmtNum(dash.vendidosMes, 0)}</p>
              </div>
              <div className="rounded-lg bg-gray-100 px-3 py-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500">Perdidos</p>
                <p className="text-xl font-extrabold text-grafite tnum">{fmtNum(dash.perdidosMes, 0)}</p>
              </div>
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="font-bold text-grafite">Tarefas</h2>
            <div className="mt-1 h-0.5 w-9 rounded-full bg-verde" />
            <div className="mt-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-600">Atrasadas</span>
                <Badge v={dash.tarefas.atrasadas > 0 ? 'vermelho' : 'cinza'}>
                  {fmtNum(dash.tarefas.atrasadas, 0)}
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-600">Para hoje</span>
                <Badge v={dash.tarefas.hoje > 0 ? 'amarelo' : 'cinza'}>
                  {fmtNum(dash.tarefas.hoje, 0)}
                </Badge>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}
