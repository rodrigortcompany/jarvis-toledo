// Comercial → Vendedoras → Configurar. Edita a config comercial (metas, alçada,
// contato, cadência) de UMA vendedora e mostra um retrato rápido da carteira dela.

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { db } from '@/lib/data'
import { Badge, Card, Kpi, PageHeader } from '@/components/ui'
import { guardComercial } from '@/app/painel/comercial/shared'
import type { CadenciaRow, VendedorConfigRow } from '@/app/painel/comercial/tipos'
import { FormVendedor } from '@/app/painel/comercial/vendedores/form'

export default async function ConfigurarVendedoraPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ erro?: string; ok?: string }>
}) {
  await guardComercial()
  const { id } = await params
  const sp = await searchParams

  const { data: pessoa } = await db()
    .from('toledo_profiles')
    .select('user_id, nome, papel, ativo')
    .eq('user_id', id)
    .eq('papel', 'vendedor')
    .maybeSingle()
  if (!pessoa) notFound()

  const [configRes, cadenciasRes, clientesRes, abertosRes, vendidosRes] = await Promise.all([
    db().from('toledo_vendedores').select('*').eq('user_id', id).maybeSingle(),
    db().from('toledo_cadencias').select('id, nome, descricao, ativo, tipo_funil, padrao').eq('ativo', true).order('nome'),
    db().from('toledo_clientes').select('id', { count: 'exact', head: true }).eq('vendedor_dono_id', id),
    db()
      .from('toledo_negocios')
      .select('id', { count: 'exact', head: true })
      .eq('vendedor_id', id)
      .not('etapa', 'in', '(VENDIDO,PERDIDO)'),
    db().from('toledo_negocios').select('id', { count: 'exact', head: true }).eq('vendedor_id', id).eq('etapa', 'VENDIDO'),
  ])

  const config = (configRes.data ?? null) as unknown as VendedorConfigRow | null
  const cadencias = (cadenciasRes.data ?? []) as unknown as CadenciaRow[]

  return (
    <div>
      <PageHeader
        titulo={pessoa.nome}
        sub="Configuração comercial da vendedora — metas, alçada, contato e cadência de follow-up"
        acoes={pessoa.ativo ? <Badge v="verde">ACESSO ATIVO</Badge> : <Badge v="cinza">ACESSO INATIVO</Badge>}
      />

      {sp.erro && <Card className="mb-4 border-red-300 bg-red-50 p-3 text-sm text-red-800">{sp.erro}</Card>}
      {sp.ok && <Card className="mb-4 border-verde/40 bg-verde-claro p-3 text-sm text-verde-escuro">{sp.ok}</Card>}

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Kpi titulo="Clientes na carteira" valor={String(clientesRes.count ?? 0)} sub="com esta vendedora como dona" />
        <Kpi titulo="Negócios abertos" valor={String(abertosRes.count ?? 0)} sub="no funil do CRM" v="azul" />
        <Kpi titulo="Negócios vendidos" valor={String(vendidosRes.count ?? 0)} sub="etapa VENDIDO" v="verde" />
      </div>

      <FormVendedor perfilNome={pessoa.nome} userId={id} config={config} cadencias={cadencias} />

      <p className="mt-4 text-xs text-gray-400">
        <Link href="/painel/comercial/vendedores" className="text-verde-escuro underline">← Voltar para a lista de vendedoras</Link>
      </p>
    </div>
  )
}
