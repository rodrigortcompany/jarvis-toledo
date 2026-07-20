// Dashboard da área PRODUÇÃO (PCP) — só leitura. Server Component, sem interação.
// KPIs prontos + filtro de período + gráfico de OPs por status + m² produzidos e
// máquinas fora de operação. Acesso: pcp / producao (admin sempre passa).

import Link from 'next/link'
import { fmtNum } from '@/lib/data'
import { Badge, Card, Kpi, PageHeader, Tabela, Td, Th, Vazio } from '@/components/ui'
import { BarrasH } from '@/components/graficos'
import { FiltroPeriodo } from '@/app/painel/dashboards/filtro-periodo'
import { dashboardProducao } from '@/app/painel/dashboards/metricas'
import { AREA_TITULO, guardArea } from '@/app/painel/dashboards/shared'
import { intervaloPeriodo } from '@/domain/dashboard'
import { hojeSP } from '@/domain/kanban'

export default async function DashboardProducaoPage({
  searchParams,
}: {
  searchParams: Promise<{ periodo?: string; de?: string; ate?: string }>
}) {
  await guardArea('pcp', 'producao')
  const sp = await searchParams
  const range = intervaloPeriodo(sp.periodo ?? '30d', hojeSP(), sp.de, sp.ate)
  const dash = await dashboardProducao(range)

  return (
    <div>
      <PageHeader
        titulo={AREA_TITULO.producao}
        sub="Visão da fábrica — ordens de produção, metragem do período e máquinas paradas"
        acoes={
          <Link
            href="/painel/pcp"
            className="inline-block rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
          >
            Ver kanban do PCP
          </Link>
        }
      />

      {/* Filtro de período */}
      <Card className="mb-6 p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <FiltroPeriodo />
          <p className="text-xs uppercase tracking-wide text-gray-400">Período: {dash.periodoRotulo}</p>
        </div>
      </Card>

      {/* KPIs */}
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {dash.kpis.map((k, i) => (
          <Kpi key={i} titulo={k.titulo} valor={k.valor} sub={k.sub} v={k.tom} />
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Gráfico: ordens por status */}
        <Card className="p-5 lg:col-span-1">
          <h2 className="text-xs font-bold uppercase tracking-wide text-gray-500">Ordens por status</h2>
          <div className="mt-1 h-0.5 w-9 rounded-full bg-verde" />
          <div className="mt-4">
            <BarrasH dados={dash.graficoOps} formato={(n) => fmtNum(n, 0)} />
          </div>
        </Card>

        {/* OPs por status */}
        <Card className="p-5">
          <h2 className="font-bold text-grafite">Ordens de produção</h2>
          <div className="mt-1 h-0.5 w-9 rounded-full bg-verde" />
          <dl className="mt-4 space-y-3">
            <div className="flex items-center justify-between">
              <dt className="flex items-center gap-2 text-sm text-gray-600">
                <Badge v="cinza">Fila</Badge>
                Pendente
              </dt>
              <dd className="tnum text-lg font-extrabold text-grafite">{fmtNum(dash.ops.pendente, 0)}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="flex items-center gap-2 text-sm text-gray-600">
                <Badge v="laranja">Rodando</Badge>
                Em produção
              </dt>
              <dd className="tnum text-lg font-extrabold text-orange-600">{fmtNum(dash.ops.em_producao, 0)}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="flex items-center gap-2 text-sm text-gray-600">
                <Badge v="verde">Pronto</Badge>
                Finalizado
              </dt>
              <dd className="tnum text-lg font-extrabold text-verde-escuro">{fmtNum(dash.ops.finalizado, 0)}</dd>
            </div>
          </dl>
        </Card>

        {/* Produção do período */}
        <Card className="p-5">
          <h2 className="font-bold text-grafite">Produzido no período</h2>
          <div className="mt-1 h-0.5 w-9 rounded-full bg-verde" />
          <p className="mt-4 tnum text-4xl font-extrabold text-verde-escuro">{fmtNum(dash.producaoM2, 0)} m²</p>
          <p className="mt-1 text-xs uppercase tracking-wide text-gray-400">{dash.periodoRotulo}</p>
          <p className="mt-3 text-sm text-gray-500">Metragem das ordens finalizadas dentro do período selecionado.</p>
        </Card>
      </div>

      {/* Resumo das máquinas */}
      <div className="mt-4">
        <Card className="p-5">
          <h2 className="font-bold text-grafite">Máquinas</h2>
          <div className="mt-1 h-0.5 w-9 rounded-full bg-verde" />
          <div className="mt-4 flex items-baseline gap-4">
            <div>
              <p className="tnum text-3xl font-extrabold text-verde-escuro">{fmtNum(dash.maquinas.operando, 0)}</p>
              <p className="text-xs uppercase tracking-wide text-gray-400">operando</p>
            </div>
            <div>
              <p className={dash.maquinas.fora > 0 ? 'tnum text-3xl font-extrabold text-red-700' : 'tnum text-3xl font-extrabold text-grafite'}>
                {fmtNum(dash.maquinas.fora, 0)}
              </p>
              <p className="text-xs uppercase tracking-wide text-gray-400">fora</p>
            </div>
          </div>
          <p className="mt-3 text-sm text-gray-500">
            {dash.maquinas.fora > 0
              ? 'Há máquinas paradas — veja os motivos abaixo.'
              : 'Todas as máquinas ativas estão em operação.'}
          </p>
        </Card>
      </div>

      {/* Máquinas fora de operação */}
      <div className="mt-6">
        <h2 className="mb-3 font-bold text-grafite">Máquinas fora de operação</h2>
        {dash.maquinas.lista.length === 0 ? (
          <Card>
            <Vazio msg="Nenhuma máquina parada. Toda a linha está operando." />
          </Card>
        ) : (
          <Tabela>
            <thead>
              <tr>
                <Th>Máquina</Th>
                <Th>Situação</Th>
                <Th>Motivo</Th>
              </tr>
            </thead>
            <tbody>
              {dash.maquinas.lista.map((m, i) => (
                <tr key={i}>
                  <Td className="font-medium text-grafite">{m.nome}</Td>
                  <Td>
                    <Badge v="vermelho">{m.status}</Badge>
                  </Td>
                  <Td className="text-gray-600">{m.motivo ?? '—'}</Td>
                </tr>
              ))}
            </tbody>
          </Tabela>
        )}
      </div>
    </div>
  )
}
