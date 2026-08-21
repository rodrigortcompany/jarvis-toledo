// Romaneio (Fase 3) — DETALHE de UMA carga. Server Component. Mostra status +
// régua de avanço (cada avanço já dispara a notificação do cliente via
// moverStatusRomaneio), os pedidos da carga e, enquanto MONTANDO, a gestão de
// pedidos (adicionar/remover). Logística + PCP (admin passa) via guardLogistica().

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { db, fmtData, fmtNum } from '@/lib/data'
import { dataPorExtenso } from '@/domain/entrega'
import { Badge, Btn, Card, Label, PageHeader, Select, Tabela, Td, Th, Vazio } from '@/components/ui'
import { guardLogistica } from '@/app/painel/logistica/shared'
import { listarPedidosProntos } from '@/app/painel/logistica/dados'
import {
  adicionarPedidoRomaneio,
  atribuirVeiculoRomaneio,
  moverStatusRomaneio,
  removerPedidoRomaneio,
  reordenarParada,
} from '@/app/painel/logistica/romaneio-actions'
import {
  podeAvancarRomaneio,
  proximoStatus,
  statusInfo,
  type StatusRomaneio,
} from '@/domain/romaneio'
import { sugerirVeiculo, type VeiculoCapacidade } from '@/domain/carga'
import MapaEntregas from '@/app/painel/logistica/mapa-entregas'
import BotaoOtimizarRota from '@/app/painel/logistica/romaneios/[id]/botao-otimizar-rota'

interface RomaneioDetalhe {
  id: string
  status: StatusRomaneio
  data_prevista: string | null
  observacoes: string | null
  veiculo_id: string | null
  motorista_id: string | null
  veiculo: { identificacao: string; capacidade_peso_kg: number | string | null } | null
  motorista: { nome: string } | null
  rota_km: number | string | null
  rota_min: number | null
  rota_otimizada_em: string | null
}

interface PedidoCargaRow {
  pedido_id: string
  ordem: number | null
  pedido: {
    numero: number
    cliente: { nome: string } | null
    endereco: { cidade: string | null; lat: number | string | null; lng: number | string | null } | null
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
      'id, status, data_prevista, observacoes, rota_km, rota_min, rota_otimizada_em, veiculo_id, motorista_id, veiculo:veiculo_id(identificacao, capacidade_peso_kg), motorista:motorista_id(nome)',
    )
    .eq('id', id)
    .maybeSingle()
  if (!romData) notFound()
  const rom = romData as unknown as RomaneioDetalhe

  const { data: pedData } = await db()
    .from('toledo_romaneio_pedidos')
    .select(
      'pedido_id, ordem, pedido:pedido_id(numero, cliente:cliente_id(nome), endereco:endereco_entrega_id(cidade, lat, lng))',
    )
    .eq('romaneio_id', id)
    .order('ordem')
  const pedidos = (pedData ?? []) as unknown as PedidoCargaRow[]

  // Em quantos LOTES cada pedido saiu da produção — ver o comentário na célula
  // do número, abaixo. Uma consulta só para a carga inteira.
  const idsDaCarga = pedidos.map((p) => p.pedido_id)
  const { data: opsDaCarga } = idsDaCarga.length
    ? await db().from('toledo_ordens_producao').select('pedido_id, partes_total').in('pedido_id', idsDaCarga)
    : { data: [] as { pedido_id: string; partes_total: number | null }[] }
  const partesPorPedido = new Map<string, number>()
  for (const o of (opsDaCarga ?? []) as { pedido_id: string; partes_total: number | null }[]) {
    const n = Number(o.partes_total ?? 1)
    partesPorPedido.set(o.pedido_id, Math.max(partesPorPedido.get(o.pedido_id) ?? 1, Number.isFinite(n) && n > 0 ? n : 1))
  }

  // Mapa da carga: um pino VERDE por entrega localizada (já está na carga = pra entrega).
  const pinsCarga = pedidos
    .filter((p) => p.pedido?.endereco?.lat != null && p.pedido?.endereco?.lng != null)
    .map((p) => ({
      lat: Number(p.pedido!.endereco!.lat),
      lng: Number(p.pedido!.endereco!.lng),
      cor: '#23803e',
      titulo: `Pedido Nº ${p.pedido!.numero} — ${p.pedido!.cliente?.nome ?? '—'}`,
      sub: p.pedido!.endereco!.cidade ?? 'Sem cidade',
    }))

  // Paradas na ORDEM (já vem ordenado por `ordem`) → link do Google Maps (origem =
  // onde o motorista estiver) e Waze (1ª parada). A otimização grava essa ordem.
  const coordsOrdem = pinsCarga.map((p) => ({ lat: p.lat, lng: p.lng }))
  const mapsUrl =
    coordsOrdem.length > 0
      ? `https://www.google.com/maps/dir/?api=1&travelmode=driving${
          coordsOrdem.length > 1 ? `&waypoints=${coordsOrdem.slice(0, -1).map((c) => `${c.lat},${c.lng}`).join('|')}` : ''
        }&destination=${coordsOrdem[coordsOrdem.length - 1].lat},${coordsOrdem[coordsOrdem.length - 1].lng}`
      : null
  const wazeUrl = coordsOrdem.length > 0 ? `https://waze.com/ul?ll=${coordsOrdem[0].lat},${coordsOrdem[0].lng}&navigate=yes` : null

  const info = statusInfo(rom.status)
  const proximo = proximoStatus(rom.status)
  const proximoInfo = proximo ? statusInfo(proximo) : undefined
  const podeCancelar = podeAvancarRomaneio(rom.status, 'CANCELADO')
  const montando = rom.status === 'MONTANDO'

  // Pedidos prontos disponíveis (só faz sentido enquanto MONTANDO).
  // Sem passar o id: exclui os pedidos que JÁ estão nesta carga (evita duplicar no dropdown).
  const disponiveis = montando ? await listarPedidosProntos() : []

  // A4 — peso da carga + frota + motoristas p/ atribuir o caminhão (com sugestão).
  const pedidoIds = pedidos.map((p) => p.pedido_id)
  const [frotaRes, motoristasRes, itensRes] = await Promise.all([
    db().from('toledo_veiculos').select('id, identificacao, capacidade_peso_kg').eq('ativo', true).order('identificacao'),
    db().from('toledo_profiles').select('user_id, nome').eq('papel', 'motorista').eq('ativo', true).order('nome'),
    pedidoIds.length ? db().from('toledo_itens_pedido').select('peso_kg').in('pedido_id', pedidoIds) : Promise.resolve({ data: [] as { peso_kg: number | string | null }[] }),
  ])
  const frota: VeiculoCapacidade[] = ((frotaRes.data ?? []) as { id: string; identificacao: string; capacidade_peso_kg: number | string | null }[]).map((v) => ({
    id: v.id,
    identificacao: v.identificacao,
    capacidadeKg: v.capacidade_peso_kg != null ? Number(v.capacidade_peso_kg) : null,
  }))
  const motoristas = (motoristasRes.data ?? []) as { user_id: string; nome: string }[]
  const itensCarga = (itensRes.data ?? []) as { peso_kg: number | string | null }[]
  const pesoTotal = itensCarga.reduce((s, i) => s + Number(i.peso_kg ?? 0), 0)
  const pesoIncompleto = itensCarga.some((i) => Number(i.peso_kg ?? 0) === 0)
  const sugestao = montando ? sugerirVeiculo(pesoTotal, frota) : null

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
              {dataPorExtenso(rom.data_prevista)}
            </p>
          </div>
        </div>

        {rom.observacoes && (
          <p className="mt-4 border-t border-gray-100 pt-4 text-sm text-gray-600">{rom.observacoes}</p>
        )}
      </Card>

      {/* ── A4: atribuir veículo (com sugestão do sistema) — só enquanto MONTANDO ── */}
      {montando && (
        <Card className="mb-6 p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-bold text-grafite">Veículo & motorista</h2>
            <span className="tnum text-xs text-gray-400">carga ~{fmtNum(pesoTotal, 0)} kg</span>
          </div>
          {sugestao && (
            <div
              className={
                'mb-3 rounded-lg border px-3 py-2 text-sm ' +
                (sugestao.cabe ? 'border-verde/40 bg-verde-claro text-verde-escuro' : 'border-amber-300 bg-amber-50 text-amber-800')
              }
            >
              💡 Sugestão do sistema: <b>{sugestao.veiculo.identificacao}</b>{' '}
              {sugestao.cabe ? '— comporta a carga.' : '— a carga passa da capacidade; considere dividir ou usar um maior.'}
            </div>
          )}
          {pesoIncompleto && (
            <p className="mb-3 text-xs font-medium text-amber-700">
              ⚠️ Algum item da carga está sem peso cadastrado (receita/peso) — o peso total pode estar subestimado; confira o caminhão.
            </p>
          )}
          {frota.length === 0 ? (
            <p className="text-sm text-gray-400">Nenhum veículo cadastrado. Cadastre a frota em Logística › Veículos.</p>
          ) : (
            <form action={atribuirVeiculoRomaneio} className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="id" value={rom.id} />
              <label className="block">
                <Label>Caminhão</Label>
                <Select name="veiculo_id" defaultValue={rom.veiculo_id ?? sugestao?.veiculo.id ?? ''} className="w-56">
                  <option value="">Sem veículo</option>
                  {frota.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.identificacao}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="block">
                <Label>Motorista</Label>
                <Select name="motorista_id" defaultValue={rom.motorista_id ?? ''} className="w-56">
                  <option value="">Sem motorista</option>
                  {motoristas.map((m) => (
                    <option key={m.user_id} value={m.user_id}>
                      {m.nome}
                    </option>
                  ))}
                </Select>
              </label>
              <Btn variante="secundario">Atribuir</Btn>
            </form>
          )}
        </Card>
      )}

      {/* ── Rota otimizada (OSRM, grátis) ── */}
      {coordsOrdem.length >= 2 && (
        <Card className="mb-6 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-grafite">Rota otimizada</h2>
              {rom.rota_otimizada_em ? (
                <p className="mt-0.5 text-sm text-gray-500">
                  {coordsOrdem.length} paradas · {rom.rota_km != null ? `${fmtNum(Number(rom.rota_km), 0)} km` : '—'} · ~{rom.rota_min ?? '—'} min
                </p>
              ) : (
                <p className="mt-0.5 text-sm text-gray-500">Ordene as entregas pelo melhor caminho — sem desperdício de rota.</p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {mapsUrl && (
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center rounded-lg bg-verde px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-verde-escuro"
                >
                  Abrir no Google Maps
                </a>
              )}
              {wazeUrl && (
                <a
                  href={wazeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
                >
                  Waze (1ª parada)
                </a>
              )}
              <BotaoOtimizarRota romaneioId={rom.id} label={rom.rota_otimizada_em ? 'Reotimizar' : 'Otimizar rota'} />
            </div>
          </div>
        </Card>
      )}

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
                {/* Ordem de ENTREGA — a pessoa manda (mapa mental 7.1). O
                    carregamento dita a sequência, não só a distância. */}
                <Th className="w-24">Ordem</Th>
                <Th>Nº</Th>
                <Th>Cliente</Th>
                <Th>Cidade</Th>
                {montando && <Th className="text-right">Ação</Th>}
              </tr>
            </thead>
            <tbody>
              {pedidos.map((p, i) => (
                <tr key={p.pedido_id}>
                  <Td>
                    <div className="flex items-center gap-1">
                      <span className="tnum w-5 font-bold text-grafite">{i + 1}º</span>
                      {montando && (
                        <>
                          <form action={reordenarParada} className="inline-block">
                            <input type="hidden" name="romaneio_id" value={rom.id} />
                            <input type="hidden" name="pedido_id" value={p.pedido_id} />
                            <input type="hidden" name="direcao" value="cima" />
                            <button
                              type="submit"
                              disabled={i === 0}
                              aria-label="Subir na ordem de entrega"
                              className="rounded border border-gray-300 px-1.5 py-0.5 text-xs font-bold text-gray-600 transition hover:bg-gray-50 disabled:opacity-30"
                            >
                              ↑
                            </button>
                          </form>
                          <form action={reordenarParada} className="inline-block">
                            <input type="hidden" name="romaneio_id" value={rom.id} />
                            <input type="hidden" name="pedido_id" value={p.pedido_id} />
                            <input type="hidden" name="direcao" value="baixo" />
                            <button
                              type="submit"
                              disabled={i === pedidos.length - 1}
                              aria-label="Descer na ordem de entrega"
                              className="rounded border border-gray-300 px-1.5 py-0.5 text-xs font-bold text-gray-600 transition hover:bg-gray-50 disabled:opacity-30"
                            >
                              ↓
                            </button>
                          </form>
                        </>
                      )}
                    </div>
                  </Td>
                  <Td className="font-medium text-grafite">
                    {p.pedido?.numero ?? '—'}
                    {/* 🔴 QUANTOS LOTES PROCURAR NO PÁTIO.
                        Pedido com dois modelos de telha saiu da produção em duas
                        ordens, e quem carrega batia o número na primeira e ia
                        embora — a outra metade ficava, e a segunda viagem saía
                        do bolso da fábrica (Rodrigo, 19/08/2026). O romaneio
                        leva o pedido inteiro; faltava dizer que ele está
                        partido. */}
                    {(partesPorPedido.get(p.pedido_id) ?? 1) > 1 && (
                      <span className="ml-2 inline-block rounded bg-red-100 px-1.5 py-0.5 align-middle text-[11px] font-bold uppercase tracking-wide text-red-700 ring-1 ring-inset ring-red-300">
                        são {partesPorPedido.get(p.pedido_id)} lotes
                      </span>
                    )}
                  </Td>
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

      {/* ── Mapa da carga ── */}
      {pinsCarga.length > 0 && (
        <Card className="mb-6 p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-bold text-grafite">Mapa da carga</h2>
            <span className="text-xs text-gray-400">{pinsCarga.length} entrega(s) localizada(s)</span>
          </div>
          <MapaEntregas pins={pinsCarga} />
        </Card>
      )}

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
