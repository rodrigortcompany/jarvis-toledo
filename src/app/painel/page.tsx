// Tela inicial EXECUTIVA — o cockpit do dia. Um retrato de TODAS as áreas que o
// papel enxerga num relance: filtro de período + KPIs por área + um gráfico
// representativo + atalho para o dashboard cheio.
// Server Component, só leitura. Dados exclusivamente via metricas.ts.

import type { ReactNode } from 'react'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { usuarioAtual } from '@/lib/supabase/server'
import { db, fmtNum } from '@/lib/data'
import { progressoMeta } from '@/domain/meta'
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

  // ── METAS DE VENDA (Rodrigo, 04/08/2026: "coloca a META de vendas aqui
  //    também: uma GERAL, e um gráfico de barra de cada vendedora") ──
  const mesAtual = hojeSP().slice(0, 7)
  const [{ data: metasCfg }, { data: metaEmp }, { data: ganhosMes }, { data: perfisTime }] = await Promise.all([
    db().from('toledo_vendedores').select('user_id, meta_mensal_valor').eq('ativo', true),
    db().from('toledo_metas_empresa').select('valor').eq('mes', mesAtual).maybeSingle(),
    db()
      .from('toledo_negocios')
      .select('vendedor_id, valor_estimado')
      .eq('etapa', 'VENDIDO')
      .gte('ganho_em', `${mesAtual}-01T00:00:00-03:00`),
    db().from('toledo_profiles').select('user_id, nome').eq('ativo', true),
  ])

  const nomePor = new Map((perfisTime ?? []).map((p) => [p.user_id as string, p.nome as string]))
  const realizadoPor = new Map<string, number>()
  for (const g of (ganhosMes ?? []) as { vendedor_id: string | null; valor_estimado: number | string | null }[]) {
    if (!g.vendedor_id) continue
    realizadoPor.set(g.vendedor_id, (realizadoPor.get(g.vendedor_id) ?? 0) + Number(g.valor_estimado ?? 0))
  }
  const barras = ((metasCfg ?? []) as { user_id: string; meta_mensal_valor: number | string | null }[])
    .map((m) => {
      const meta = Number(m.meta_mensal_valor) || 0
      const feito = realizadoPor.get(m.user_id) ?? 0
      return {
        nome: nomePor.get(m.user_id) ?? '—',
        meta,
        feito,
        prog: progressoMeta(meta > 0 ? meta : null, feito, hojeSP()),
      }
    })
    .filter((b) => b.meta > 0)
    .sort((a, b) => b.prog.percentual - a.prog.percentual)

  const metaGeral = Number(metaEmp?.valor ?? 0) || barras.reduce((a, b) => a + b.meta, 0)
  const realizadoGeral = barras.reduce((a, b) => a + b.feito, 0)
  const progGeral = progressoMeta(metaGeral > 0 ? metaGeral : null, realizadoGeral, hojeSP())
  const verTudo = perfil.papel !== 'vendedor'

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
        {/* ── METAS DO MÊS ────────────────────────────────────────────────
            Meta geral em destaque e uma barra por vendedora (Rodrigo,
            04/08/2026). A marca de ritmo mostra onde a barra DEVERIA estar
            hoje: sem ela, 40% no dia 5 e 40% no dia 25 parecem a mesma coisa. */}
        {verTudo && metaGeral > 0 && (
          <section className="mb-8">
            <h2 className="mb-3 text-lg font-bold text-grafite">Metas do mês</h2>

            <Card className="mb-4 p-5">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-gray-400">Meta geral da empresa</p>
                  <p className="mt-1 text-2xl font-extrabold text-grafite">
                    R$ {fmtNum(realizadoGeral, 0)}{' '}
                    <span className="text-base font-semibold text-gray-400">de R$ {fmtNum(metaGeral, 0)}</span>
                  </p>
                </div>
                <p className={`text-3xl font-extrabold ${progGeral.noRitmo ? 'text-verde-escuro' : 'text-amber-600'}`}>
                  {fmtNum(progGeral.percentual, 1)}%
                </p>
              </div>
              <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-gray-100">
                <div
                  className={progGeral.percentual >= 100 ? 'h-full bg-verde' : progGeral.noRitmo ? 'h-full bg-blue-500' : 'h-full bg-amber-400'}
                  style={{ width: `${Math.min(100, Math.max(0, progGeral.percentual))}%` }}
                />
              </div>
              <p className="mt-1.5 text-[11px] text-gray-400">
                {fmtNum(progGeral.ritmoEsperado * 100, 0)}% do mês corrido — a barra deveria estar por aí
              </p>
            </Card>

            {barras.length > 0 && (
              <Card className="p-5">
                <p className="mb-3 text-xs font-bold uppercase tracking-wide text-gray-400">Por vendedora</p>
                <div className="space-y-3">
                  {barras.map((b) => (
                    <div key={b.nome}>
                      <div className="mb-1 flex items-baseline justify-between text-sm">
                        <span className="font-semibold text-grafite">{b.nome}</span>
                        <span className="text-gray-500">
                          R$ {fmtNum(b.feito, 0)} <span className="text-gray-300">/</span> R$ {fmtNum(b.meta, 0)} ·{' '}
                          <strong className={b.prog.noRitmo ? 'text-verde-escuro' : 'text-amber-600'}>
                            {fmtNum(b.prog.percentual, 1)}%
                          </strong>
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-gray-100">
                        <div
                          className={b.prog.percentual >= 100 ? 'h-full bg-verde' : b.prog.noRitmo ? 'h-full bg-blue-500' : 'h-full bg-amber-400'}
                          style={{ width: `${Math.min(100, Math.max(0, b.prog.percentual))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            )}
          </section>
        )}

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
