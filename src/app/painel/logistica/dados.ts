// Logística — leituras server-only compartilhadas. Lista os pedidos PRONTOS PARA
// CARGA (com OP finalizada e fora de romaneio ativo) para montar/editar romaneios.
import 'server-only'
import { db } from '@/lib/data'
import type { PedidoProntoOpcao } from '@/app/painel/logistica/tipos'

/**
 * Pedidos prontos para carga: têm ao menos uma OP FINALIZADA e não estão presos
 * num romaneio ativo (≠ ENTREGUE/CANCELADO). `incluirRomaneioId` mantém disponíveis
 * os pedidos já no romaneio que está sendo editado.
 */
export async function listarPedidosProntos(incluirRomaneioId?: string | null): Promise<PedidoProntoOpcao[]> {
  const { data: ops } = await db().from('toledo_ordens_producao').select('pedido_id').eq('status', 'FINALIZADO')
  const finalizados = [...new Set((ops ?? []).map((o) => o.pedido_id as string).filter(Boolean))]
  if (finalizados.length === 0) return []

  const { data: emCarga } = await db()
    .from('toledo_romaneio_pedidos')
    .select('pedido_id, romaneio_id, romaneio:romaneio_id(status)')
    .in('pedido_id', finalizados)
  const presos = new Set<string>()
  for (const r of emCarga ?? []) {
    const st = (r as unknown as { romaneio: { status: string } | null }).romaneio?.status
    if (st && st !== 'ENTREGUE' && st !== 'CANCELADO' && r.romaneio_id !== incluirRomaneioId) presos.add(r.pedido_id as string)
  }
  const livres = finalizados.filter((id) => !presos.has(id))
  if (livres.length === 0) return []

  const [{ data: peds }, { data: itens }] = await Promise.all([
    db().from('toledo_pedidos').select('id, numero, cliente:cliente_id(nome), endereco:endereco_entrega_id(cidade)').in('id', livres),
    db().from('toledo_itens_pedido').select('pedido_id, peso_kg, area_m2').in('pedido_id', livres),
  ])
  const peso = new Map<string, number>()
  const area = new Map<string, number>()
  for (const it of itens ?? []) {
    peso.set(it.pedido_id as string, (peso.get(it.pedido_id as string) ?? 0) + Number(it.peso_kg ?? 0))
    area.set(it.pedido_id as string, (area.get(it.pedido_id as string) ?? 0) + Number(it.area_m2 ?? 0))
  }
  return (peds ?? []).map((p) => ({
    id: p.id as string,
    numero: (p as { numero: number }).numero,
    cliente: (p as unknown as { cliente: { nome: string } | null }).cliente?.nome ?? '—',
    cidade: (p as unknown as { endereco: { cidade: string | null } | null }).endereco?.cidade ?? null,
    peso_kg: Math.round((peso.get(p.id as string) ?? 0) * 100) / 100,
    area_m2: Math.round((area.get(p.id as string) ?? 0) * 100) / 100,
  }))
}
