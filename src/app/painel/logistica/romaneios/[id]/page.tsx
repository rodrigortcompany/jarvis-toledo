// Romaneio (Fase 3) — DETALHE de UMA carga. Server Component. Mostra status +
// régua de avanço (cada avanço já dispara a notificação do cliente via
// moverStatusRomaneio), os pedidos da carga e, enquanto MONTANDO, a gestão de
// pedidos (adicionar/remover). Logística + PCP (admin passa) via guardLogistica().

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { db, fmtData } from '@/lib/data'
import { Badge, Btn, Card, PageHeader, Select, Tabela, Td, Th, Vazio } from '@/components/ui'
import { guardLogistica } from '@/app/painel/logistica/shared'
import { listarPedidosProntos } from '@/app/painel/logistica/dados'
import {
  adicionarPedidoRomaneio,
  moverStatusRomaneio,
  removerPedidoRomaneio,
} from '@/app/painel/logistica/romaneio-actions'
import {
  podeAvancarRomaneio,
  proximoStatus,
  statusInfo,
  type StatusRomaneio,
} from '@/domain/romaneio'

interface RomaneioDetalhe {
  id: string
  status: StatusRomaneio
  data_prevista: string | null
  observacoes: string | null
  veiculo: { identificacao: string; capacidade_peso_kg: number | string | null } | null
  motorista: { nome: string } | null
}

interface PedidoCargaRow {
  pedido_id: string
  ordem: number | null
  pedido: {
    numero: number
    cliente: { nome: string } | null
    endereco: { cidade: string | null } | null
  } | null
}

export default async function RomaneioDetalhePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ ok?: string; erro?: string }>
}) {
  await guardLogistica()
  const { id } = await params
  const sp = await searchParams

  const { data: romData } = await db()
    .from('toledo_romaneios')
    .select(
      'id, status, data_prevista, observacoes, veiculo:veiculo_id(identificacao, capacidade_peso_kg), motorista:motorista_id(nome)',
    )
    .eq('id', id)
    .maybeSingle()
  if (!romData) notFound()
  const rom = romData as unknown as RomaneioDetalhe

  const { data: pedData } = await db()
    .from('toledo_romaneio_pedidos')
    .select(
      'pedido_id, ordem, pedido:pedido_id(numero, cliente:cliente_id(nome), endereco:endereco_entrega_id(cidade))',
    )
    .eq('romaneio_id', id)
    .order('ordem')
  const pedidos = (pedData ?? []) as unknown as PedidoCargaRow[]

  const info = statusInfo(rom.status)
  const proximo = proximoStatus(rom.status)
  const proximoInfo = proximo ? statusInfo(proximo) : undefined
  const podeCancelar = podeAvancarRomaneio(rom.status, 'CANCELADO')
  const montando = rom.status === 'MONTANDO'

  // Pedidos prontos disponíveis (só faz sentido enquanto MONTANDO).
  // Sem passar o id: exclui os pedidos que JÁ estão nesta carga (evita duplicar no dropdown).
  const disponiveis = montando ? await listarPedidosProntos() : []

  return (
    <div>
      <PageHeader
        titulo="Romaneio"
        sub={info?.rotulo}
        acoes={
          <>
            <Link
              href="/painel/logistica/romaneios"
              className="inline-block rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
            >
              ← Voltar
            </Link>
            <Link
              href={`/romaneio-entrega/${rom.id}`}
              className="inline-block rounded-lg bg-grafite px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-grafite-800"
            >
              🖨️ Imprimir p/ motorista
            </Link>
          </>
        }
      />

      {sp.erro && (
        <Card className="mb-4 border-red-300 bg-red-50 p-3 text-sm text-red-800">{sp.erro}</Card>
      )}
      {sp.ok && (
        <Card className="mb-4 border-verde/40 bg-verde-claro p-3 text-sm text-verde-escuro">{sp.ok}</Card>
      )}

      {/* ── Status + régua de avanço ── */}
      <Card className="mb-6 p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="text-[11px] font-bold uppercase tracking-wide text-gray-500">Status</span>
            <Badge v={info?.cor ?? 'cinza'}>{info?.rotulo ?? rom.status}</Badge>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {proximo && proximoInfo && (
              <form action={moverStatusRomaneio}>
                <input type="hidden" name="id" value={rom.id} />
                <input type="hidden" name="para" value={proximo} />
                <Btn>{proximoInfo.acao}</Btn>
              </form>
            )}
            {podeCancelar && (
              <form action={moverStatusRomaneio}>
                <input type="hidden" name="id" value={rom.id} />
                <input type="hidden" name="para" value="CANCELADO" />
                <Btn variante="perigo">Cancelar</Btn>
              </form>
            )}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-gray-100 pt-4 sm:grid-cols-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500">Veículo</p>
            <p className="mt-1 text-sm font-medium text-grafite">{rom.veiculo?.identificacao ?? '—'}</p>
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500">Motorista</p>
            <p className="mt-1 text-sm font-medium text-grafite">{rom.motorista?.nome ?? '—'}</p>
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500">Data prevista</p>
            <p className="mt-1 text-sm font-medium text-grafite">
              {rom.data_prevista ? fmtData(rom.data_prevista) : '—'}
            </p>
          </div>
        </div>

        {rom.observacoes && (
          <p className="mt-4 border-t border-gray-100 pt-4 text-sm text-gray-600">{rom.observacoes}</p>
        )}
      </Card>

      {/* ── Pedidos da carga ── */}
      <Card className="mb-6 p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-bold text-grafite">Pedidos da carga</h2>
          <span className="text-xs text-gray-400">{pedidos.length} pedido(s)</span>
        </div>

        {pedidos.length === 0 ? (
          <Vazio msg="Nenhum pedido nesta carga ainda." />
        ) : (
          <Tabela>
            <thead>
              <tr>
                <Th>Nº</Th>
                <Th>Cliente</Th>
                <Th>Cidade</Th>
                {montando && <Th className="text-right">Ação</Th>}
              </tr>
            </thead>
            <tbody>
              {pedidos.map((p) => (
                <tr key={p.pedido_id}>
                  <Td className="font-medium text-grafite">{p.pedido?.numero ?? '—'}</Td>
                  <Td>{p.pedido?.cliente?.nome ?? '—'}</Td>
                  <Td>{p.pedido?.endereco?.cidade ?? '—'}</Td>
                  {montando && (
                    <Td className="text-right">
                      <form action={removerPedidoRomaneio} className="inline-block">
                        <input type="hidden" name="romaneio_id" value={rom.id} />
                        <input type="hidden" name="pedido_id" value={p.pedido_id} />
                        <Btn variante="perigo" className="px-3 py-1.5 text-xs">
                          Remover
                        </Btn>
                      </form>
                    </Td>
                  )}
                </tr>
              ))}
            </tbody>
          </Tabela>
        )}
      </Card>

      {/* ── Adicionar pedido (só enquanto MONTANDO) ── */}
      {montando && (
        <Card className="p-5">
          <h2 className="mb-3 font-bold text-grafite">Adicionar pedido</h2>
          {disponiveis.length === 0 ? (
            <p className="text-sm text-gray-400">Nenhum pedido pronto disponível.</p>
          ) : (
            <form action={adicionarPedidoRomaneio} className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="romaneio_id" value={rom.id} />
              <label className="block min-w-64 flex-1">
                <span className="mb-1 block text-sm font-medium text-gray-700">Pedido pronto</span>
                <Select name="pedido_id" defaultValue="">
                  <option value="" disabled>
                    Escolha um pedido…
                  </option>
                  {disponiveis.map((d) => (
                    <option key={d.id} value={d.id}>
                      #{d.numero} — {d.cliente}
                      {d.cidade ? ` (${d.cidade})` : ''} — {d.peso_kg} kg
                    </option>
                  ))}
                </Select>
              </label>
              <Btn>Adicionar</Btn>
            </form>
          )}
        </Card>
      )}
    </div>
  )
}
