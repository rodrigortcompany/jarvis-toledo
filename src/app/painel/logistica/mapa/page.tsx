// Mapa de entregas (Fase 3 / Logística) — Server Component. Junta os pedidos com
// endereço GEOCODIFICADO (lat/lng) e pinta um pino por entrega, colorido pela carga
// (romaneio) a que pertence — ou cinza se ainda não está em nenhuma carga. É a base
// visual da distribuição por caminhão; a IA de rota entra por cima disso.

import Link from 'next/link'
import { db } from '@/lib/data'
import { Card, PageHeader, Vazio } from '@/components/ui'
import { guardLogistica } from '@/app/painel/logistica/shared'
import { statusInfo } from '@/domain/romaneio'
import MapaEntregas, { type PinEntrega } from './mapa-entregas'

// Paleta de cores por caminhão/carga (cicla se houver mais cargas que cores).
const CORES = ['#2563eb', '#dc2626', '#7c3aed', '#ea580c', '#0891b2', '#c026d3', '#65a30d', '#db2777']
const CINZA = '#9ca3af'
const ATIVOS = ['MONTANDO', 'CARREGANDO', 'EM_ROTA']

interface RomaneioRow {
  id: string
  status: string
  veiculo: { identificacao: string } | null
}
interface PedidoRow {
  id: string
  numero: number
  cliente: { nome: string } | null
  endereco: { cidade: string | null; lat: number | string | null; lng: number | string | null } | null
}

function rotuloCarga(r: RomaneioRow): string {
  return r.veiculo?.identificacao ?? `Carga ${r.id.replace(/-/g, '').slice(-6).toUpperCase()}`
}

export default async function MapaLogisticaPage() {
  await guardLogistica()

  const [rRoms, rPeds] = await Promise.all([
    db().from('toledo_romaneios').select('id, status, veiculo:veiculo_id(identificacao)').in('status', ATIVOS).order('created_at'),
    db()
      .from('toledo_pedidos')
      .select('id, numero, cliente:cliente_id(nome), endereco:endereco_entrega_id(cidade, lat, lng)')
      .not('endereco_entrega_id', 'is', null),
  ])

  const romaneios = (rRoms.data ?? []) as unknown as RomaneioRow[]
  const romIds = romaneios.map((r) => r.id)

  const { data: vincData } = romIds.length
    ? await db().from('toledo_romaneio_pedidos').select('pedido_id, romaneio_id').in('romaneio_id', romIds)
    : { data: [] as { pedido_id: string; romaneio_id: string }[] }
  const romPorPedido = new Map<string, string>()
  for (const v of (vincData ?? []) as { pedido_id: string; romaneio_id: string }[]) romPorPedido.set(v.pedido_id, v.romaneio_id)

  const corPorRom = new Map<string, string>()
  romaneios.forEach((r, i) => corPorRom.set(r.id, CORES[i % CORES.length]))

  const pedidos = (rPeds.data ?? []) as unknown as PedidoRow[]
  const pins: PinEntrega[] = []
  let semCarga = 0
  for (const p of pedidos) {
    const lat = p.endereco?.lat
    const lng = p.endereco?.lng
    if (lat == null || lng == null) continue
    const romId = romPorPedido.get(p.id) ?? null
    const rom = romId ? romaneios.find((r) => r.id === romId) : null
    if (!rom) semCarga += 1
    pins.push({
      lat: Number(lat),
      lng: Number(lng),
      cor: rom ? corPorRom.get(rom.id)! : CINZA,
      titulo: `Pedido Nº ${p.numero} — ${p.cliente?.nome ?? '—'}`,
      sub: `${p.endereco?.cidade ?? 'Sem cidade'}${rom ? ` · ${rotuloCarga(rom)}` : ' · sem carga'}`,
    })
  }

  const legenda = romaneios.map((r) => ({
    cor: corPorRom.get(r.id)!,
    label: rotuloCarga(r),
    status: statusInfo(r.status)?.rotulo ?? r.status,
    n: [...romPorPedido.values()].filter((x) => x === r.id).length,
  }))

  return (
    <div>
      <PageHeader
        titulo="Mapa de entregas"
        sub="Um pino por entrega, colorido pelo caminhão — base da distribuição e da rota"
        acoes={
          <Link
            href="/painel/logistica/romaneios"
            className="inline-flex items-center rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
          >
            Romaneios
          </Link>
        }
      />

      {/* Legenda: cada caminhão uma cor + sem carga */}
      <Card className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 p-3">
        {legenda.length === 0 && semCarga === 0 ? (
          <span className="text-sm text-gray-400">Nenhuma entrega localizada ainda.</span>
        ) : (
          <>
            {legenda.map((l) => (
              <span key={l.label} className="inline-flex items-center gap-1.5 text-sm text-gray-700">
                <span className="inline-block h-3 w-3 rounded-full ring-2 ring-white" style={{ background: l.cor }} />
                <span className="font-semibold">{l.label}</span>
                <span className="text-gray-400">
                  · {l.status} · {l.n} entrega{l.n === 1 ? '' : 's'}
                </span>
              </span>
            ))}
            {semCarga > 0 && (
              <span className="inline-flex items-center gap-1.5 text-sm text-gray-700">
                <span className="inline-block h-3 w-3 rounded-full ring-2 ring-white" style={{ background: CINZA }} />
                <span className="font-semibold">Sem carga</span>
                <span className="text-gray-400">
                  · {semCarga} pedido{semCarga === 1 ? '' : 's'} aguardando
                </span>
              </span>
            )}
          </>
        )}
      </Card>

      {pins.length === 0 ? (
        <Card>
          <Vazio msg="Nenhuma entrega com endereço localizado no mapa. Assim que os pedidos com endereço entrarem, os pinos aparecem aqui." />
        </Card>
      ) : (
        <MapaEntregas pins={pins} />
      )}
    </div>
  )
}
