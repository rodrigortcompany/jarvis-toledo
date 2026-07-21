// Romaneio (Fase 3) — LISTA das cargas dos caminhões. Server Component: lista os
// romaneios (mais recentes primeiro) com veículo/motorista e a contagem de pedidos
// de cada carga. Cada avanço de status avisa o cliente. Logística + PCP (admin passa).

import Link from 'next/link'
import { db, fmtData } from '@/lib/data'
import { Badge, Card, Kpi, PageHeader, Tabela, Td, Th, Vazio, type BadgeVariante } from '@/components/ui'
import { guardLogistica } from '@/app/painel/logistica/shared'
import { statusInfo } from '@/domain/romaneio'

interface RomaneioLinha {
  id: string
  status: string
  created_at: string
  veiculo: { identificacao: string } | null
  motorista: { nome: string } | null
}

export default async function RomaneiosPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; erro?: string }>
}) {
  await guardLogistica()
  const sp = await searchParams

  const { data, error } = await db()
    .from('toledo_romaneios')
    .select('id, status, created_at, veiculo:veiculo_id(identificacao), motorista:motorista_id(nome)')
    .order('created_at', { ascending: false })
  if (error) throw new Error(`Erro ao carregar os romaneios: ${error.message}`)
  const romaneios = (data ?? []) as unknown as RomaneioLinha[]

  // Contagem de pedidos por romaneio (2ª query, agrupada em JS).
  const contagem = new Map<string, number>()
  if (romaneios.length > 0) {
    const { data: vinculos } = await db()
      .from('toledo_romaneio_pedidos')
      .select('romaneio_id')
      .in('romaneio_id', romaneios.map((r) => r.id))
    for (const v of vinculos ?? []) {
      const rid = v.romaneio_id as string
      contagem.set(rid, (contagem.get(rid) ?? 0) + 1)
    }
  }

  const total = romaneios.length
  const emRota = romaneios.filter((r) => r.status === 'EM_ROTA').length
  const entregues = romaneios.filter((r) => r.status === 'ENTREGUE').length

  return (
    <div>
      <PageHeader
        titulo="Romaneios"
        sub="Cargas dos caminhões — cada avanço de status avisa o cliente"
        acoes={
          <div className="flex items-center gap-2">
            <Link
              href="/painel/logistica/veiculos"
              className="inline-block rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
            >
              Frota
            </Link>
            <Link
              href="/painel/logistica/romaneios/nova"
              className="inline-block rounded-lg bg-verde px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-verde-escuro"
            >
              ＋ Novo romaneio
            </Link>
          </div>
        }
      />

      {sp.erro && (
        <Card className="mb-4 border-red-300 bg-red-50 p-3 text-sm text-red-800">{sp.erro}</Card>
      )}
      {sp.ok && (
        <Card className="mb-4 border-verde/40 bg-verde-claro p-3 text-sm text-verde-escuro">{sp.ok}</Card>
      )}

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Kpi titulo="Romaneios" valor={String(total)} sub="cargas registradas" />
        <Kpi titulo="Em rota" valor={String(emRota)} sub="a caminho do cliente" v="azul" />
        <Kpi titulo="Entregues" valor={String(entregues)} sub="cargas concluídas" v="verde" />
      </div>

      {romaneios.length === 0 ? (
        <Card>
          <Vazio msg="Nenhum romaneio ainda. Clique em “＋ Novo romaneio” para montar a primeira carga." />
        </Card>
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Criado</Th>
              <Th>Veículo</Th>
              <Th>Motorista</Th>
              <Th>Pedidos</Th>
              <Th>Status</Th>
              <Th className="text-right">Ação</Th>
            </tr>
          </thead>
          <tbody>
            {romaneios.map((r) => {
              const info = statusInfo(r.status)
              const cor: BadgeVariante = info?.cor ?? 'cinza'
              const qtd = contagem.get(r.id) ?? 0
              return (
                <tr key={r.id}>
                  <Td className="whitespace-nowrap text-gray-600">{fmtData(r.created_at)}</Td>
                  <Td className="font-medium text-grafite">{r.veiculo?.identificacao ?? '—'}</Td>
                  <Td className="text-gray-600">{r.motorista?.nome ?? '—'}</Td>
                  <Td>
                    <Badge v={qtd > 0 ? 'azul' : 'cinza'}>{qtd} pedido{qtd === 1 ? '' : 's'}</Badge>
                  </Td>
                  <Td>
                    <Badge v={cor}>{info?.rotulo ?? r.status}</Badge>
                  </Td>
                  <Td className="text-right">
                    <Link
                      href={`/painel/logistica/romaneios/${r.id}`}
                      className="inline-block rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 transition hover:bg-gray-50"
                    >
                      Abrir
                    </Link>
                  </Td>
                </tr>
              )
            })}
          </tbody>
        </Tabela>
      )}
    </div>
  )
}
