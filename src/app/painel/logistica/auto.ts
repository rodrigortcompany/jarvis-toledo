// Encadeamento automático da logística (server-only). Quando TODAS as OPs de um
// pedido finalizam, ele é jogado sozinho numa CARGA AUTOMÁTICA (romaneio MONTANDO
// marcado com [AUTO]) — sem ninguém montar romaneio na mão. A logística só confirma
// o caminhão e despacha (avança o status), o que já avisa o cliente.
import 'server-only'
import { db } from '@/lib/data'

async function pedidoTotalmenteFinalizado(pedidoId: string): Promise<boolean> {
  const { data } = await db().from('toledo_ordens_producao').select('status').eq('pedido_id', pedidoId)
  const ops = data ?? []
  return ops.length > 0 && ops.every((o) => o.status === 'FINALIZADO')
}

async function jaEmCargaAtiva(pedidoId: string): Promise<boolean> {
  const { data } = await db().from('toledo_romaneio_pedidos').select('romaneio:romaneio_id(status)').eq('pedido_id', pedidoId)
  return (data ?? []).some((r) => {
    const st = (r as unknown as { romaneio: { status: string } | null }).romaneio?.status
    return st != null && st !== 'ENTREGUE' && st !== 'CANCELADO'
  })
}

/**
 * Aloca o pedido numa carga automática se ele finalizou por inteiro e ainda não
 * está em carga ativa. Best-effort — nunca lança (não pode derrubar a transição
 * de status da OP no PCP).
 */
export async function alocarPedidoEmCarga(pedidoId: string): Promise<void> {
  try {
    if (!(await pedidoTotalmenteFinalizado(pedidoId))) return
    if (await jaEmCargaAtiva(pedidoId)) return

    // Reusa a carga automática em montagem, ou cria uma nova.
    const { data: bucket } = await db()
      .from('toledo_romaneios')
      .select('id')
      .eq('status', 'MONTANDO')
      .ilike('observacoes', '[AUTO]%')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    let romaneioId = bucket?.id as string | undefined

    if (!romaneioId) {
      const { data: novo } = await db()
        .from('toledo_romaneios')
        .insert({ status: 'MONTANDO', observacoes: '[AUTO] Carga montada automaticamente — pedidos prontos para entrega.' })
        .select('id')
        .maybeSingle()
      romaneioId = novo?.id as string | undefined
    }
    if (!romaneioId) return

    await db().from('toledo_romaneio_pedidos').insert({ romaneio_id: romaneioId, pedido_id: pedidoId })
  } catch (e) {
    console.error('[auto-carga] falhou', e)
  }
}
