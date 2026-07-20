// Romaneio (Fase 3) — Montar romaneio (a carga de UM caminhão). Server Component:
// carrega veículos ativos, motoristas e os pedidos prontos pra carga, e entrega
// tudo ao editor client <MontarRomaneio/>. Logística + PCP (admin passa).

import Link from 'next/link'
import { db } from '@/lib/data'
import { PageHeader } from '@/components/ui'
import { guardLogistica } from '@/app/painel/logistica/shared'
import { listarPedidosProntos } from '@/app/painel/logistica/dados'
import { MontarRomaneio } from '@/app/painel/logistica/romaneios/montar-romaneio'
import type { MotoristaOpcao, VeiculoOpcao } from '@/app/painel/logistica/tipos'

export default async function NovoRomaneioPage() {
  await guardLogistica()

  const [{ data: veic }, { data: mot }, pedidos] = await Promise.all([
    db()
      .from('toledo_veiculos')
      .select('id, identificacao, capacidade_peso_kg')
      .eq('ativo', true)
      .order('identificacao'),
    db()
      .from('toledo_profiles')
      .select('user_id, nome')
      .eq('papel', 'motorista')
      .eq('ativo', true)
      .order('nome'),
    listarPedidosProntos(),
  ])

  const veiculos = (veic ?? []) as unknown as VeiculoOpcao[]
  const motoristas = (mot ?? []) as unknown as MotoristaOpcao[]

  return (
    <div>
      <PageHeader
        titulo="Novo romaneio"
        sub="Escolha o caminhão, o motorista e marque os pedidos que vão nesta carga"
        acoes={
          <Link
            href="/painel/logistica/romaneios"
            className="inline-block rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
          >
            ← Voltar
          </Link>
        }
      />

      <MontarRomaneio veiculos={veiculos} motoristas={motoristas} pedidos={pedidos} />
    </div>
  )
}
