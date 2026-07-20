// Logística → Veículos → Novo — Server Component. Carrega os catálogos (produtos
// ativos + motoristas) e entrega ao EditorVeiculo (Client) em modo criação.
// Gestão da frota (logística + pcp; admin passa) via guardLogistica.

import { PageHeader } from '@/components/ui'
import { db } from '@/lib/data'
import { guardLogistica } from '@/app/painel/logistica/shared'
import type { MotoristaOpcao, ProdutoOpcao } from '@/app/painel/logistica/tipos'
import { EditorVeiculo } from '../editor-veiculo'

export default async function NovoVeiculoPage() {
  await guardLogistica()

  const [produtosRes, motoristasRes] = await Promise.all([
    db().from('toledo_produtos').select('id, nome').eq('ativo', true).order('nome'),
    db()
      .from('toledo_profiles')
      .select('user_id, nome')
      .eq('papel', 'motorista')
      .eq('ativo', true)
      .order('nome'),
  ])

  if (produtosRes.error) throw new Error(`Erro ao carregar os produtos: ${produtosRes.error.message}`)
  if (motoristasRes.error) throw new Error(`Erro ao carregar os motoristas: ${motoristasRes.error.message}`)

  const produtos = (produtosRes.data ?? []) as unknown as ProdutoOpcao[]
  const motoristas = (motoristasRes.data ?? []) as unknown as MotoristaOpcao[]

  return (
    <div>
      <PageHeader
        titulo="Novo veículo"
        sub="Cadastre um caminhão da frota — capacidade de peso, dimensões, motorista e o quanto cabe de cada produto"
      />
      <EditorVeiculo produtos={produtos} motoristas={motoristas} />
    </div>
  )
}
