// Encadeamento automático da logística (server-only). Quando TODAS as OPs de um
// pedido finalizam, ele é jogado sozinho numa CARGA AUTOMÁTICA (romaneio MONTANDO
// marcado com [AUTO]) — sem ninguém montar romaneio na mão. A logística só confirma
// o caminhão e despacha (avança o status), o que já avisa o cliente.
import 'server-only'
import { db } from '@/lib/data'
import { chaveCidade } from '@/domain/carga'

/** Cidade de entrega do pedido (normalizada) — chave de agrupamento da carga. */
async function cidadeDoPedido(pedidoId: string): Promise<string> {
  const { data } = await db().from('toledo_pedidos').select('endereco:endereco_entrega_id(cidade)').eq('id', pedidoId).maybeSingle()
  const cidade = (data as unknown as { endereco: { cidade: string | null } | null } | null)?.endereco?.cidade ?? null
  return chaveCidade(cidade)
}

async function pedidoTotalmenteFinalizado(pedidoId: string): Promise<boolean> {
  const { data } = await db().from('toledo_ordens_producao').select('status').eq('pedido_id', pedidoId)
  // OPs canceladas NÃO contam: um item cancelado não pode prender o pedido inteiro
  // fora da carga para sempre. Pronto = todas as OPs ATIVAS finalizaram (e há ≥1).
  const ativas = (data ?? []).filter((o) => o.status !== 'CANCELADO')
  return ativas.length > 0 && ativas.every((o) => o.status === 'FINALIZADO')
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

    // Agrupa por CIDADE de destino: reusa a carga automática em montagem daquela
    // cidade, ou cria uma nova. Tag `[AUTO:<CIDADE>]` no início das observações.
    const cidade = await cidadeDoPedido(pedidoId)
    const tag = `[AUTO:${cidade}]`
    const { data: bucket } = await db()
      .from('toledo_romaneios')
      .select('id')
      .eq('status', 'MONTANDO')
      .ilike('observacoes', `${tag}%`)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    let romaneioId = bucket?.id as string | undefined

    if (!romaneioId) {
      const { data: novo } = await db()
        .from('toledo_romaneios')
        .insert({ status: 'MONTANDO', observacoes: `${tag} Carga automática — ${cidade}. Pedidos prontos para entrega.` })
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
