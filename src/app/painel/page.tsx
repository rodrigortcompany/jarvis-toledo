// Tela inicial EXECUTIVA — o cockpit do dia. Um retrato de TODAS as áreas que o
// papel enxerga num relance: filtro de período + KPIs por área + um gráfico
// representativo + atalho para o dashboard cheio.
// Server Component, só leitura. Dados exclusivamente via metricas.ts.

import type { ReactNode } from 'react'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { usuarioAtual } from '@/lib/supabase/server'
import { Card, Kpi, PageHeader } from '@/components/ui'
import { BarrasH, Rosca } from '@/components/graficos'
import {
  dashboardComercial,
  dashboardProducao,
  dashboardFinanceiro,
  dashboardEstoque,
} from '@/app/painel/dashboards/metricas'
import { FiltroPeriodo } from '@/app/painel/dashboards/filtro-periodo'
import { areasVisiveis, AREA_TITULO } from '@/app/painel/dashboards/shared'
import { intervaloPeriodo } from '@/domain/dashboard'
import { hojeSP } from '@/domain/kanban'
import type { Kpi as KpiTipo } from '@/domain/dashboard'

/** Bloco de uma área: título com faixinha verde, grade de KPIs, um gráfico e atalho. */
function BlocoArea({
  area,
  kpis,
  tituloGrafico,
  grafico,
}: {
  area: string
  kpis: KpiTipo[]
  tituloGrafico: string
  grafico: ReactNode
}) {
  return (
    <section>
      <div className="mb-3 flex items-end justify-between gap-4">
        <div>
          <h2 className="text-base font-bold tracking-tight text-grafite">{AREA_TITULO[area] ?? area}</h2>
          <div className="mt-1 h-0.5 w-9 rounded-full bg-verde" />
        </div>
        <Link
          href={`/painel/dashboards/${area}`}
          className="shrink-0 text-sm font-semibold text-verde-escuro transition hover:text-verde"
        >
          Abrir dashboard →
        </Link>
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {kpis.map((k, i) => (
          <Kpi key={i} titulo={k.titulo} valor={k.valor} sub={k.sub} v={k.tom} />
        ))}
      </div>
      <Card className="mt-4 p-5">
        <h3 className="mb-4 text-[11px] font-bold uppercase tracking-wide text-gray-500">{tituloGrafico}</h3>
        {grafico}
      </Card>
    </section>
  )
}

export default async function PainelPage({
  searchParams,
}: {
  searchParams: Promise<{ periodo?: string; de?: string; ate?: string }>
}) {
  const u = await usuarioAtual()
  if (!u) redirect('/sem-acesso')
  const { perfil } = u

  const sp = await searchParams
  const range = intervaloPeriodo(sp.periodo ?? '30d', hojeSP(), sp.de, sp.ate)

  const vis = areasVisiveis(perfil)
  const [com, prod, fin, est] = await Promise.all([
    vis.includes('comercial') ? dashboardComercial(range) : Promise.resolve(null),
    vis.includes('producao') ? dashboardProducao(range) : Promise.resolve(null),
    vis.includes('financeiro') ? dashboardFinanceiro(range) : Promise.resolve(null),
    vis.includes('estoque') ? dashboardEstoque() : Promise.resolve(null),
  ])

  const mostrarLogistica = perfil.papel === 'admin' || perfil.telas.includes('/painel/logistica/romaneios')

  return (
    <div>
      <PageHeader
        titulo="Painel"
        sub={`Bem-vindo, ${perfil.nome.split(' ')[0]} — visão geral do dia`}
      />

      <Card className="mb-8 p-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <FiltroPeriodo />
          <p className="text-xs text-gray-500">
            Período: <span className="font-semibold text-grafite">{range.rotulo}</span>
          </p>
        </div>
      </Card>

      <div className="space-y-8">
        {com && (
          <BlocoArea
            area="comercial"
            kpis={com.kpis}
            tituloGrafico="Funil por etapa"
            grafico={<BarrasH dados={com.graficoFunil} />}
          />
        )}
        {prod && (
          <BlocoArea
            area="producao"
            kpis={prod.kpis}
            tituloGrafico="Ordens de produção"
            grafico={<BarrasH dados={prod.graficoOps} />}
          />
        )}
        {fin && (
          <BlocoArea
            area="financeiro"
            kpis={fin.kpis}
            tituloGrafico="Status de pagamento"
            grafico={<Rosca dados={fin.graficoPagamento} />}
          />
        )}
        {est && (
          <BlocoArea
            area="estoque"
            kpis={est.kpis}
            tituloGrafico="Materiais por categoria"
            grafico={<BarrasH dados={est.graficoCategoria} />}
          />
        )}

        {mostrarLogistica && (
          <section>
            <div className="mb-3">
              <h2 className="text-base font-bold tracking-tight text-grafite">Logística</h2>
              <div className="mt-1 h-0.5 w-9 rounded-full bg-verde" />
            </div>
            <Card className="border-dashed p-5">
              <p className="text-sm text-gray-500">
                Expedição, romaneios e rotas chegam na Fase 3.
              </p>
            </Card>
          </section>
        )}
      </div>
    </div>
  )
}
