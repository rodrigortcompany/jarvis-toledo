// Logística — leituras server-only compartilhadas. Lista os pedidos PRONTOS PARA
// CARGA (com OP finalizada e fora de romaneio ativo) para montar/editar romaneios.
import 'server-only'
import { db } from '@/lib/data'
import { ehRetirada, pedidoProntoParaCarga } from '@/domain/carga'
import type { PedidoProntoOpcao } from '@/app/painel/logistica/tipos'

/**
 * Pedidos prontos para carga: TODAS as OPs ativas finalizadas (regra única em
 * domain/carga.pedidoProntoParaCarga) e não presos num romaneio ativo
 * (≠ ENTREGUE/CANCELADO). `incluirRomaneioId` mantém disponíveis os pedidos já
 * no romaneio que está sendo editado.
 *
 * ⚠️ Aqui pedia UMA OP finalizada enquanto a carga automática pedia TODAS —
 * meio pedido subia no caminhão com o peso do pedido inteiro. Agora as duas
 * portas usam a mesma regra.
 */
export async function listarPedidosProntos(incluirRomaneioId?: string | null): Promise<PedidoProntoOpcao[]> {
  // Traz TODAS as OPs (não só as finalizadas): sem as outras não dá para saber
  // se o pedido terminou por inteiro.
  const { data: ops } = await db().from('toledo_ordens_producao').select('pedido_id, status')
  const statusPorPedido = new Map<string, string[]>()
  for (const o of ops ?? []) {
    const id = o.pedido_id as string
    if (!id) continue
    const lista = statusPorPedido.get(id) ?? []
    lista.push(o.status as string)
    statusPorPedido.set(id, lista)
  }
  const finalizados = [...statusPorPedido.entries()].filter(([, st]) => pedidoProntoParaCarga(st)).map(([id]) => id)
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
    // 🔴 `cliente_retira` e `retirada_cliente` entram no select porque a lista
    // MANUAL de montar romaneio precisa saber o que o automático já sabe: quem
    // busca na fábrica não entra em caminhão. Sem isso o pedido de retirada
    // aparecia aqui igual a uma entrega, alguém o punha numa carga por não ter
    // como saber, e ele saía "em rota" para um endereço que não existe —
    // exatamente o "fingir um frete" que a correção do automático evitou.
    db().from('toledo_pedidos').select('id, numero, previsao_entrega, cliente_retira, retirada_cliente, cliente:cliente_id(nome), endereco:endereco_entrega_id(cidade)').in('id', livres),
    db().from('toledo_itens_pedido').select('pedido_id, peso_kg, area_m2').in('pedido_id', livres),
  ])
  const peso = new Map<string, number>()
  const area = new Map<string, number>()
  for (const it of itens ?? []) {
    peso.set(it.pedido_id as string, (peso.get(it.pedido_id as string) ?? 0) + Number(it.peso_kg ?? 0))
    area.set(it.pedido_id as string, (area.get(it.pedido_id as string) ?? 0) + Number(it.area_m2 ?? 0))
  }
  return (peds ?? [])
    .filter((p) => !ehRetirada(p as { cliente_retira?: boolean | null; retirada_cliente?: boolean | null }))
    .map((p) => ({
    id: p.id as string,
    numero: (p as { numero: number }).numero,
    cliente: (p as unknown as { cliente: { nome: string } | null }).cliente?.nome ?? '—',
    cidade: (p as unknown as { endereco: { cidade: string | null } | null }).endereco?.cidade ?? null,
    peso_kg: Math.round((peso.get(p.id as string) ?? 0) * 100) / 100,
    area_m2: Math.round((area.get(p.id as string) ?? 0) * 100) / 100,
    previsao_entrega: (p as { previsao_entrega: string | null }).previsao_entrega ?? null,
  }))
}
