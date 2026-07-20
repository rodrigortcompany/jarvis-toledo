// Tela inicial EXECUTIVA — o cockpit do dia. Um retrato de TODAS as áreas que o
// papel enxerga num relance: KPIs por área + atalho para o dashboard cheio.
// Server Component, só leitura. Dados exclusivamente via metricas.ts.

import Link from 'next/link'
import { redirect } from 'next/navigation'
import { usuarioAtual } from '@/lib/supabase/server'
import { Card, Kpi, PageHeader } from '@/components/ui'
import {
  dashboardComercial,
  dashboardProducao,
  dashboardFinanceiro,
  dashboardEstoque,
} from '@/app/painel/dashboards/metricas'
import { areasVisiveis, AREA_TITULO } from '@/app/painel/dashboards/shared'
import type { Kpi as KpiTipo } from '@/domain/dashboard'

/** Bloco de uma área: título com faixinha verde, grade de KPIs e atalho. */
function BlocoArea({ area, kpis }: { area: string; kpis: KpiTipo[] }) {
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
    </section>
  )
}

export default async function PainelPage() {
  const u = await usuarioAtual()
  if (!u) redirect('/sem-acesso')
  const { perfil } = u

  const vis = areasVisiveis(perfil.papel)
  const [com, prod, fin, est] = await Promise.all([
    vis.includes('comercial') ? dashboardComercial() : Promise.resolve(null),
    vis.includes('producao') ? dashboardProducao() : Promise.resolve(null),
    vis.includes('financeiro') ? dashboardFinanceiro() : Promise.resolve(null),
    vis.includes('estoque') ? dashboardEstoque() : Promise.resolve(null),
  ])

  const mostrarLogistica = perfil.papel === 'admin' || perfil.papel === 'pcp'

  return (
    <div>
      <PageHeader
        titulo="Painel"
        sub={`Bem-vindo, ${perfil.nome.split(' ')[0]} — visão geral do dia`}
      />

      <div className="space-y-8">
        {com && <BlocoArea area="comercial" kpis={com.kpis} />}
        {prod && <BlocoArea area="producao" kpis={prod.kpis} />}
        {fin && <BlocoArea area="financeiro" kpis={fin.kpis} />}
        {est && <BlocoArea area="estoque" kpis={est.kpis} />}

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
