// Editar veículo — Server Component. Carrega o veículo e suas capacidades por produto
// e entrega ao editor (Client), junto do catálogo de produtos e da lista de motoristas.
// Gestão da frota (admin + logística/pcp) via guardLogistica.

import { notFound } from 'next/navigation'
import { db } from '@/lib/data'
import { PageHeader } from '@/components/ui'
import { guardLogistica } from '@/app/painel/logistica/shared'
import type {
  VeiculoRow,
  CapacidadeRow,
  ProdutoOpcao,
  MotoristaOpcao,
} from '@/app/painel/logistica/tipos'
import { EditorVeiculo } from '../editor-veiculo'

export default async function EditarVeiculoPage({ params }: { params: Promise<{ id: string }> }) {
  await guardLogistica()
  const { id } = await params

  const svc = db()

  const { data: veiculo } = await svc
    .from('toledo_veiculos')
    .select('id, identificacao, placa, tipo, capacidade_peso_kg, comprimento_util_m, motorista_id, ativo, observacoes')
    .eq('id', id)
    .maybeSingle()
  if (!veiculo) notFound()

  const [{ data: capacidades }, { data: produtos }, { data: motoristas }] = await Promise.all([
    svc
      .from('toledo_veiculo_capacidades')
      .select('id, veiculo_id, produto_id, quantidade_max')
      .eq('veiculo_id', id),
    svc
      .from('toledo_produtos')
      .select('id, nome')
      .eq('ativo', true)
      .order('nome'),
    svc
      .from('toledo_profiles')
      .select('user_id, nome')
      .eq('papel', 'motorista')
      .eq('ativo', true)
      .order('nome'),
  ])

  return (
    <div>
      <PageHeader
        titulo="Editar veículo"
        sub="Ajuste os dados do veículo e a capacidade por produto — usados no planejamento das cargas"
      />
      <EditorVeiculo
        veiculo={veiculo as unknown as VeiculoRow}
        capacidades={(capacidades ?? []) as unknown as CapacidadeRow[]}
        produtos={(produtos ?? []) as unknown as ProdutoOpcao[]}
        motoristas={(motoristas ?? []) as unknown as MotoristaOpcao[]}
      />
    </div>
  )
}
