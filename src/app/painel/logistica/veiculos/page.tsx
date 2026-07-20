// Logística (Fase 3, ADENDO A3) — LISTA da frota de entrega. Server Component:
// lista toledo_veiculos (ativos primeiro) com o motorista associado e a contagem
// de capacidades por produto (2 queries, agrupamento em JS — sem N+1). Editar leva
// ao editor; ativar/desativar inline via server action. Guard logística + PCP.

import Link from 'next/link'
import { db, fmtNum } from '@/lib/data'
import { Badge, Btn, Card, Kpi, PageHeader, Tabela, Td, Th, Vazio } from '@/components/ui'
import { guardLogistica } from '@/app/painel/logistica/shared'
import { alternarAtivoVeiculo } from '@/app/painel/logistica/actions'
import type { VeiculoRow } from '@/app/painel/logistica/tipos'

type VeiculoComMotorista = VeiculoRow & { motorista?: { nome: string | null } | null }

const toNum = (v: number | string | null | undefined): number | null => {
  if (v == null || v === '') return null
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

export default async function VeiculosPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string; ok?: string }>
}) {
  await guardLogistica()
  const sp = await searchParams

  const { data, error } = await db()
    .from('toledo_veiculos')
    .select('id, identificacao, placa, tipo, capacidade_peso_kg, comprimento_util_m, motorista_id, ativo, observacoes, motorista:motorista_id(nome)')
    .order('ativo', { ascending: false })
    .order('identificacao')
  if (error) throw new Error(`Erro ao carregar os veículos: ${error.message}`)
  const veiculos = (data ?? []) as unknown as VeiculoComMotorista[]

  // Contagem de capacidades por produto — 2ª query, agrupada em JS (sem N+1).
  const { data: capsData, error: capsErro } = await db()
    .from('toledo_veiculo_capacidades')
    .select('veiculo_id')
  if (capsErro) throw new Error(`Erro ao carregar as capacidades: ${capsErro.message}`)
  const contagemCaps = new Map<string, number>()
  for (const c of (capsData ?? []) as { veiculo_id: string }[]) {
    contagemCaps.set(c.veiculo_id, (contagemCaps.get(c.veiculo_id) ?? 0) + 1)
  }

  const total = veiculos.length
  const ativos = veiculos.filter((v) => v.ativo).length

  return (
    <div>
      <PageHeader
        titulo="Veículos"
        sub="Frota de entrega — capacidade por peso, comprimento e por produto"
        acoes={
          <Link
            href="/painel/logistica/veiculos/nova"
            className="inline-block rounded-lg bg-verde px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-verde-escuro"
          >
            ＋ Novo veículo
          </Link>
        }
      />

      {sp.erro && (
        <Card className="mb-4 border-red-300 bg-red-50 p-3 text-sm text-red-800">{sp.erro}</Card>
      )}
      {sp.ok && (
        <Card className="mb-4 border-verde/40 bg-verde-claro p-3 text-sm text-verde-escuro">{sp.ok}</Card>
      )}

      <div className="mb-6 grid grid-cols-2 gap-4">
        <Kpi titulo="Veículos" valor={String(total)} sub="na frota" />
        <Kpi titulo="Ativos" valor={String(ativos)} sub="disponíveis para rota" v="verde" />
      </div>

      {veiculos.length === 0 ? (
        <Card>
          <Vazio msg="Nenhum veículo cadastrado ainda. Clique em “＋ Novo veículo” para montar a frota." />
        </Card>
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Veículo</Th>
              <Th>Tipo</Th>
              <Th className="text-right">Peso</Th>
              <Th className="text-right">Comprimento</Th>
              <Th>Motorista</Th>
              <Th className="text-center">Produtos</Th>
              <Th>Situação</Th>
              <Th className="text-right">Ações</Th>
            </tr>
          </thead>
          <tbody>
            {veiculos.map((v) => {
              const peso = toNum(v.capacidade_peso_kg)
              const compr = toNum(v.comprimento_util_m)
              const nProdutos = contagemCaps.get(v.id) ?? 0
              const motorista = v.motorista?.nome ?? null
              return (
                <tr key={v.id} className={v.ativo ? '' : 'opacity-60'}>
                  <Td className="font-medium text-grafite">
                    <span>{v.identificacao}</span>
                    {v.placa && <span className="ml-2 text-xs font-normal text-gray-400">{v.placa}</span>}
                  </Td>
                  <Td>{v.tipo ? <Badge v="cinza">{v.tipo}</Badge> : <span className="text-gray-400">—</span>}</Td>
                  <Td className="text-right tnum">{peso == null ? '—' : `${fmtNum(peso, 0)} kg`}</Td>
                  <Td className="text-right tnum">{compr == null ? '—' : `${fmtNum(compr)} m`}</Td>
                  <Td>{motorista ?? <span className="text-gray-400">—</span>}</Td>
                  <Td className="text-center">
                    {nProdutos > 0 ? (
                      <Badge v="azul">{nProdutos}</Badge>
                    ) : (
                      <span className="text-gray-400">—</span>
                    )}
                  </Td>
                  <Td>{v.ativo ? <Badge v="verde">Ativo</Badge> : <Badge v="cinza">Inativo</Badge>}</Td>
                  <Td className="text-right">
                    <div className="flex items-center justify-end gap-2">
                      <Link
                        href={`/painel/logistica/veiculos/${v.id}`}
                        className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 transition hover:bg-gray-50"
                      >
                        Editar
                      </Link>
                      <form action={alternarAtivoVeiculo} className="inline-block">
                        <input type="hidden" name="id" value={v.id} />
                        <input type="hidden" name="ativar" value={String(!v.ativo)} />
                        {v.ativo ? (
                          <Btn variante="perigo" className="px-3 py-1.5 text-xs">
                            Desativar
                          </Btn>
                        ) : (
                          <Btn variante="primario" className="px-3 py-1.5 text-xs">
                            Reativar
                          </Btn>
                        )}
                      </form>
                    </div>
                  </Td>
                </tr>
              )
            })}
          </tbody>
        </Tabela>
      )}

      <p className="mt-4 text-xs text-gray-400">
        A coluna <b>Produtos</b> mostra quantos produtos têm capacidade específica definida para o veículo.
        Peso e comprimento são os limites úteis usados no planejamento de carga.
      </p>
    </div>
  )
}
