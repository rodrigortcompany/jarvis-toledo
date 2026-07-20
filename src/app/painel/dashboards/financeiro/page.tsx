// Dashboard da área FINANCEIRO — só leitura. Server Component (sem 'use client').
// Números vêm de dashboardFinanceiro(); a página apenas exibe. Guard no topo:
// admin sempre passa; senão exige papel pcp ou financeiro.

import Link from 'next/link'
import { fmtNum } from '@/lib/data'
import { Badge, Card, Kpi, PageHeader, Tabela, Td, Th, Vazio } from '@/components/ui'
import { dashboardFinanceiro } from '@/app/painel/dashboards/metricas'
import { AREA_TITULO, guardArea } from '@/app/painel/dashboards/shared'

const reais = (v: number) => `R$ ${fmtNum(v, 0)}`

export default async function FinanceiroDashboardPage() {
  await guardArea('pcp', 'financeiro')
  const dash = await dashboardFinanceiro()

  const statuses = [
    { chave: 'PENDENTE', rotulo: 'Sem pagamento', n: dash.pagamento.pendente, v: 'vermelho' as const },
    { chave: 'PARCIAL', rotulo: 'Pagamento parcial', n: dash.pagamento.parcial, v: 'amarelo' as const },
    { chave: 'PAGO', rotulo: 'Pago', n: dash.pagamento.pago, v: 'verde' as const },
  ]
  const totalPedidos = dash.pagamento.pendente + dash.pagamento.parcial + dash.pagamento.pago

  return (
    <div>
      <PageHeader
        titulo={AREA_TITULO.financeiro}
        sub={`Faturamento e recebíveis — ${dash.mesRotulo}`}
        acoes={
          <Link
            href="/painel/pedidos"
            className="inline-block rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 shadow-sm transition hover:bg-gray-50"
          >
            Ver pedidos
          </Link>
        }
      />

      {/* KPIs da área */}
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {dash.kpis.map((k, i) => (
          <Kpi key={i} titulo={k.titulo} valor={k.valor} sub={k.sub} v={k.tom} />
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Pedidos por status de pagamento */}
        <Card className="lg:col-span-2">
          <div className="flex items-baseline justify-between px-4 pt-4">
            <h2 className="text-sm font-bold text-grafite">Pedidos por status de pagamento</h2>
            <span className="tnum text-xs text-gray-400">{fmtNum(totalPedidos, 0)} no total</span>
          </div>
          <div className="mt-3">
            {totalPedidos === 0 ? (
              <Vazio msg="Nenhum pedido registrado ainda." />
            ) : (
              <Tabela className="rounded-none border-0 border-t border-gray-200">
                <thead>
                  <tr>
                    <Th>Status</Th>
                    <Th className="text-right">Pedidos</Th>
                    <Th className="text-right">Participação</Th>
                  </tr>
                </thead>
                <tbody>
                  {statuses.map((s) => (
                    <tr key={s.chave}>
                      <Td>
                        <Badge v={s.v}>{s.rotulo}</Badge>
                      </Td>
                      <Td className="tnum text-right font-semibold text-grafite">{fmtNum(s.n, 0)}</Td>
                      <Td className="tnum text-right text-gray-500">
                        {totalPedidos > 0 ? `${fmtNum((s.n / totalPedidos) * 100, 0)}%` : '—'}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Tabela>
            )}
          </div>
        </Card>

        {/* Resumo financeiro do mês */}
        <Card className="p-4">
          <h2 className="text-sm font-bold text-grafite">Resumo do mês</h2>
          <div className="mt-1 h-0.5 w-9 rounded-full bg-verde" />

          <dl className="mt-4 space-y-4">
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-sm text-gray-500">Valor a receber</dt>
              <dd className="tnum text-lg font-extrabold text-orange-600">{reais(dash.valorEmAberto)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-2 border-t border-gray-100 pt-4">
              <dt className="text-sm text-gray-500">Faturado no mês</dt>
              <dd className="tnum text-lg font-extrabold text-verde-escuro">{reais(dash.faturadoMes)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-2 border-t border-gray-100 pt-4">
              <dt className="text-sm text-gray-500">Pedidos prioritários</dt>
              <dd className="flex items-center gap-2">
                <span className="tnum text-lg font-extrabold text-grafite">{fmtNum(dash.prioritarios, 0)}</span>
                {dash.prioritarios > 0 && <Badge v="amarelo">Aguardando</Badge>}
              </dd>
            </div>
          </dl>

          <p className="mt-5 text-xs text-gray-400">
            A receber soma os pedidos com pagamento pendente ou parcial. Faturado considera pedidos pagos no mês
            corrente.
          </p>
        </Card>
      </div>
    </div>
  )
}
