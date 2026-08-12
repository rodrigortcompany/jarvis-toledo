// Romaneio (Fase 3) — LISTA das cargas dos caminhões. Server Component: lista os
// romaneios (mais recentes primeiro) com veículo/motorista e a contagem de pedidos
// de cada carga. Cada avanço de status avisa o cliente. Logística + PCP (admin passa).

import Link from 'next/link'
import { db, fmtData } from '@/lib/data'
import { Badge, Card, Kpi, PageHeader, Tabela, Td, Th, Vazio, type BadgeVariante } from '@/components/ui'
import { guardLogistica } from '@/app/painel/logistica/shared'
import { listarFilaDeRetirada } from '@/app/painel/logistica/dados'
import { rotuloRetirada } from '@/domain/retirada'
import { confirmarRetirada } from '@/app/painel/logistica/romaneio-actions'
import { agruparPorDataPrevista, statusInfo } from '@/domain/romaneio'
import { dataPorExtenso } from '@/domain/entrega'
import MapaEntregas from '@/app/painel/logistica/mapa-entregas'

interface RomaneioLinha {
  id: string
  status: string
  created_at: string
  data_prevista: string | null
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
    .select('id, status, created_at, data_prevista, veiculo:veiculo_id(identificacao), motorista:motorista_id(nome)')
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

  // CLIENTE RETIRA — a outra metade da expedição. Não entra em romaneio (não
  // sai de caminhão), mas precisa de desfecho: até 11/08 ele ficava sem baixa
  // nenhuma, e a fábrica não tinha como dizer que o cliente veio buscar.
  const filaRetirada = await listarFilaDeRetirada()
  const aguardandoRetirada = filaRetirada.filter((p) => p.situacao !== 'RETIRADO').length

  // Agrupamento por data prevista (mapa mental 7.2).
  const grupos = agruparPorDataPrevista(romaneios)

  const total = romaneios.length
  const emRota = romaneios.filter((r) => r.status === 'EM_ROTA').length
  const entregues = romaneios.filter((r) => r.status === 'ENTREGUE').length

  // Mapa de entregas: verde = já numa carga ativa (pra entrega), cinza = sem carga.
  const CARGA_ATIVA = ['MONTANDO', 'CARREGANDO', 'EM_ROTA']
  const [rPedGeo, rVincMapa] = await Promise.all([
    db()
      .from('toledo_pedidos')
      .select('id, numero, cliente:cliente_id(nome), endereco:endereco_entrega_id(cidade, lat, lng)')
      .not('endereco_entrega_id', 'is', null)
      // O endereço é gravado já na criação, então orçamento não liberado
      // aparecia como pin "sem carga" — entrega fantasma de venda que não houve.
      .not('liberado_em', 'is', null),
    db().from('toledo_romaneio_pedidos').select('pedido_id, romaneio:romaneio_id(status)'),
  ])
  const emCargaMapa = new Set<string>()
  for (const v of (rVincMapa.data ?? []) as unknown as { pedido_id: string; romaneio: { status: string } | null }[]) {
    if (v.romaneio && CARGA_ATIVA.includes(v.romaneio.status)) emCargaMapa.add(v.pedido_id)
  }
  const pinsMapa = ((rPedGeo.data ?? []) as unknown as {
    id: string
    numero: number
    cliente: { nome: string } | null
    endereco: { cidade: string | null; lat: number | string | null; lng: number | string | null } | null
  }[])
    .filter((p) => p.endereco?.lat != null && p.endereco?.lng != null)
    .map((p) => {
      const pra = emCargaMapa.has(p.id)
      return {
        lat: Number(p.endereco!.lat),
        lng: Number(p.endereco!.lng),
        cor: pra ? '#23803e' : '#9ca3af',
        titulo: `Pedido Nº ${p.numero} — ${p.cliente?.nome ?? '—'}`,
        sub: `${p.endereco!.cidade ?? 'Sem cidade'} · ${pra ? 'pra entrega' : 'sem carga'}`,
      }
    })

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

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi titulo="Romaneios" valor={String(total)} sub="cargas registradas" />
        <Kpi titulo="Em rota" valor={String(emRota)} sub="a caminho do cliente" v="azul" />
        <Kpi titulo="Entregues" valor={String(entregues)} sub="cargas concluídas" v="verde" />
        <Kpi
          titulo="Cliente retira"
          valor={String(aguardandoRetirada)}
          sub={aguardandoRetirada === 1 ? 'esperando o cliente buscar' : 'esperando o cliente buscar'}
          v={aguardandoRetirada > 0 ? 'amarelo' : 'cinza'}
        />
      </div>

      {/* CLIENTE RETIRA — fila própria, fora da régua do caminhão.
          Pedido de retirada não tem endereço, não tem frete e não anda
          MONTANDO → CARREGANDO → EM_ROTA → ENTREGUE. O desfecho dele é aqui. */}
      {filaRetirada.length > 0 && (
        <Card className="mb-6 p-5">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-bold uppercase tracking-wide text-grafite">Cliente retira na fábrica</h2>
            <span className="text-xs text-gray-500">
              Não sai de caminhão — a baixa é a confirmação de que o cliente veio buscar.
            </span>
          </div>
          <Tabela>
            <thead>
              <tr>
                <Th>Pedido</Th>
                <Th>Cliente</Th>
                <Th className="text-right">Peso</Th>
                <Th>Situação</Th>
                <Th className="text-right">Confirmar</Th>
              </tr>
            </thead>
            <tbody>
              {filaRetirada.map((p) => (
                <tr key={p.id} className="hover:bg-gray-50">
                  <Td className="font-medium">
                    <Link href={`/painel/pedidos/${p.id}`} className="text-verde-escuro hover:underline">
                      Nº {p.numero}
                    </Link>
                  </Td>
                  <Td>{p.cliente}</Td>
                  <Td className="text-right tnum text-gray-600">{p.peso_kg > 0 ? `${p.peso_kg} kg` : '—'}</Td>
                  <Td>
                    <Badge v={p.situacao === 'RETIRADO' ? 'verde' : p.situacao === 'NAO_RETIRADO' ? 'laranja' : 'amarelo'}>
                      {rotuloRetirada(p.situacao)}
                    </Badge>
                    {p.retirado_em && (
                      <span className="ml-2 text-xs text-gray-400">{fmtData(p.retirado_em, true)}</span>
                    )}
                    {p.retirada_obs && <p className="mt-0.5 text-xs text-gray-500">{p.retirada_obs}</p>}
                  </Td>
                  <Td className="text-right">
                    {p.situacao === 'RETIRADO' ? (
                      <span className="text-xs text-gray-400">baixa dada</span>
                    ) : (
                      <div className="flex items-center justify-end gap-2">
                        <form action={confirmarRetirada}>
                          <input type="hidden" name="pedido_id" value={p.id} />
                          <input type="hidden" name="retirou" value="sim" />
                          <button
                            type="submit"
                            className="rounded-lg bg-verde px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-verde-escuro"
                          >
                            Retirou
                          </button>
                        </form>
                        <form action={confirmarRetirada}>
                          <input type="hidden" name="pedido_id" value={p.id} />
                          <input type="hidden" name="retirou" value="nao" />
                          <button
                            type="submit"
                            className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 transition hover:bg-gray-50"
                          >
                            Não veio
                          </button>
                        </form>
                      </div>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Tabela>
        </Card>
      )}

      {romaneios.length === 0 ? (
        <Card>
          <Vazio msg="Nenhum romaneio ainda. Clique em “＋ Novo romaneio” para montar a primeira carga." />
        </Card>
      ) : (
        /* Agrupado por DATA PREVISTA (mapa mental 7.2) — é como a logística pensa:
           "quem que vai na quarta-feira?". Cargas sem data ficam num grupo no fim. */
        grupos.map((g) => (
        <div key={g.data ?? 'sem-data'} className="mb-6">
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-grafite">
            {g.data ? dataPorExtenso(g.data) : 'Sem data prevista'}
            <span className="ml-2 font-semibold text-gray-400">
              {g.itens.length} carga{g.itens.length === 1 ? '' : 's'}
            </span>
          </h2>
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
            {g.itens.map((r) => {
              const info = statusInfo(r.status)
              const cor: BadgeVariante = info?.cor ?? 'cinza'
              const qtd = contagem.get(r.id) ?? 0
              return (
                <tr key={r.id}>
                  <Td className="whitespace-nowrap text-gray-600">{fmtData(r.created_at)}</Td>
                  <Td className="font-medium">
                    <Link href={`/painel/logistica/romaneios/${r.id}`} className="text-grafite transition hover:text-verde-escuro hover:underline">
                      {r.veiculo?.identificacao ?? 'Abrir carga'}
                    </Link>
                  </Td>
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
        </div>
        ))
      )}

      {pinsMapa.length > 0 && (
        <Card className="mt-6 p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="font-bold text-grafite">Mapa de entregas</h2>
            <div className="flex items-center gap-3 text-xs text-gray-500">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: '#23803e' }} /> pra entrega
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: '#9ca3af' }} /> sem carga
              </span>
            </div>
          </div>
          <MapaEntregas pins={pinsMapa} />
        </Card>
      )}
    </div>
  )
}
