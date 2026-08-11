// Hub do módulo Comercial — porta de entrada para Vendedoras e Cadências.
// Gestão apenas (admin + pcp) via guardComercial.

import Link from 'next/link'
import { db } from '@/lib/data'
import { Card, Kpi, PageHeader } from '@/components/ui'
import { guardComercial } from './shared'

export default async function ComercialPage() {
  await guardComercial()

  const [vend, cad] = await Promise.all([
    db().from('toledo_profiles').select('user_id', { count: 'exact', head: true }).eq('papel', 'vendedor').eq('ativo', true),
    db().from('toledo_cadencias').select('id', { count: 'exact', head: true }).eq('ativo', true),
  ])

  const cards = [
    {
      // Aponta para a tela REAL, não para a rota aposentada em
      // `/painel/comercial/painel` — ela redireciona para cá desde a fusão de
      // 11/08, e o card com outro nome faria a mesma tela ter dois nomes: o
      // problema que a fusão veio matar.
      href: '/painel/dashboards/comercial',
      titulo: 'Painel Comercial',
      sub: 'Faturamento, funil, ciclo de venda, desempenho e atividades — com filtro de período',
    },
    {
      href: '/painel/comercial/vendedores',
      titulo: 'Vendedoras',
      sub: 'Metas, alçada de desconto, carteira e cadência padrão de cada vendedora',
    },
    {
      href: '/painel/comercial/cadencias',
      titulo: 'Cadências de follow-up',
      sub: 'Sequências de tarefas que disparam automaticamente na entrada de um lead',
    },
    {
      href: '/painel/comercial/metas',
      titulo: 'Metas',
      sub: 'Meta geral da empresa e meta mensal de cada vendedora, com o realizado do mês',
    },
    {
      href: '/painel/comercial/etapas',
      titulo: 'Etapas do funil',
      sub: 'Ordem das colunas, nome de cada etapa e desativação com destino dos leads',
    },
  ]

  return (
    <div>
      <PageHeader titulo="Comercial" sub="Configuração do time de vendas — o motor do CRM" />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Kpi titulo="Vendedoras ativas" valor={String(vend.count ?? 0)} v="verde" />
        <Kpi titulo="Cadências ativas" valor={String(cad.count ?? 0)} sub="playbooks de follow-up" v="azul" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {cards.map((c) => (
          <Link key={c.href} href={c.href} className="group block">
            <Card className="h-full p-5 transition hover:border-verde/50 hover:shadow-md">
              <h2 className="font-bold text-grafite group-hover:text-verde-escuro">{c.titulo}</h2>
              <div className="mt-1 h-0.5 w-9 rounded-full bg-verde" />
              <p className="mt-2 text-sm text-gray-500">{c.sub}</p>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  )
}
