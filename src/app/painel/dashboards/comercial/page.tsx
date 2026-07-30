// Dashboard da área COMERCIAL — só leitura/exibição (Server Component).
// Números vêm de dashboardComercial(range); a página não consulta o banco direto.
// Acesso: vendedor, pcp, financeiro (admin sempre passa) via guardArea.

import Link from 'next/link'
import { fmtNum } from '@/lib/data'
import { Badge, Card, Kpi, PageHeader, Tabela, Td, Th, Vazio } from '@/components/ui'
import { BarrasH, FunilAvanco } from '@/components/graficos'
import { guardArea } from '@/app/painel/dashboards/shared'
import { avancoFunilComercial, dashboardComercial } from '@/app/painel/dashboards/metricas'
import { FiltroPeriodo } from '@/app/painel/dashboards/filtro-periodo'
import { intervaloPeriodo } from '@/domain/dashboard'
import { hojeSP } from '@/domain/kanban'

const reais = (v: number) => `R$ ${fmtNum(v, 0)}`

export default async function DashboardComercialPage({
  searchParams,
}: {
  searchParams: Promise<{ periodo?: string; de?: string; ate?: string }>
}) {
  await guardArea('vendedor', 'pcp', 'financeiro')
  const sp = await searchParams
  const range = intervaloPeriodo(sp.periodo ?? '30d', hojeSP(), sp.de, sp.ate)
  const [dash, avanco] = await Promise.all([dashboardComercial(range), avancoFunilComercial(range)])

  const totalFunil = dash.funil.reduce((s, e) => s + e.n, 0)

  return (
    <div>
      <PageHeader
        titulo="Comercial"
        sub="Visão do funil de vendas — leads, negociações e fechamento do período"
        acoes={
          <Link
            href="/painel/crm"
            className="inline-block rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
          >
            Ver funil
          </Link>
        }
      />

      {/* Filtro de período */}
      <Card className="mb-6 p-4">
        <FiltroPeriodo />
        <p className="mt-3 text-xs text-gray-400">Período: {dash.periodoRotulo}</p>
      </Card>

      {/* KPIs da área */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {dash.kpis.map((k, i) => (
          <Kpi key={i} titulo={k.titulo} valor={k.valor} sub={k.sub} v={k.tom} />
        ))}
      </div>

      {/* RELATÓRIO DE AVANÇO — a safra que entrou no período.
          Pedido do Kaique: "quantos leads chegou e quanto fechou". Fica ANTES
          da foto do funil porque é a pergunta que se faz primeiro; o gráfico de
          baixo responde outra coisa (onde a carteira está parada agora). */}
      <Card className="mt-6 p-5">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xs font-bold uppercase tracking-wide text-gray-500">
            Avanço do funil — quem entrou {dash.periodoRotulo ? `· ${dash.periodoRotulo}` : ''}
          </h2>
          <span className="text-sm text-gray-600">
            Taxa de ganho: <strong className="text-verde-escuro">{fmtNum(avanco.taxaGanhoPct, 1)}%</strong>
          </span>
        </div>
        <FunilAvanco etapas={avanco.etapas.map((e) => ({ rotulo: e.rotulo, valor: e.alcancaram, conversaoPct: e.conversaoPct }))} />
        <p className="mt-4 text-xs text-gray-500">
          {avanco.total} lead(s) entraram no período · {avanco.ganhos} ganho(s) · {avanco.perdidos} perdido(s) ·{' '}
          {avanco.emAberto} ainda em aberto. A porcentagem entre as barras é quanto passou de uma etapa para a
          seguinte.
        </p>
      </Card>

      {/* Gráfico: funil por etapa (foto de agora) */}
      <Card className="mt-6 p-5">
        <h2 className="mb-4 text-xs font-bold uppercase tracking-wide text-gray-500">Funil por etapa (negócios)</h2>
        <BarrasH dados={dash.graficoFunil} formato={(n) => fmtNum(n, 0)} />
      </Card>

      {/* Detalhe: funil + fechamento do período */}
      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        {/* Funil por etapa (tabela) */}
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

        {/* Fechamento do período + tarefas */}
        <div className="grid gap-4 content-start">
          <Card className="p-5">
            <h2 className="font-bold text-grafite">Fechamento do período</h2>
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
                <p className="text-xl font-extrabold text-verde-escuro tnum">{fmtNum(dash.vendidos, 0)}</p>
              </div>
              <div className="rounded-lg bg-gray-100 px-3 py-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500">Perdidos</p>
                <p className="text-xl font-extrabold text-grafite tnum">{fmtNum(dash.perdidos, 0)}</p>
              </div>
            </div>

            <p className="mt-3 text-xs text-gray-400">{dash.periodoRotulo}</p>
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
