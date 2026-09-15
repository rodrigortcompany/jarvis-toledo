// Encadeamento automático da logística (server-only). Quando TODAS as OPs de um
// pedido finalizam, ele é jogado sozinho numa CARGA AUTOMÁTICA (romaneio MONTANDO
// marcado com [AUTO]) — sem ninguém montar romaneio na mão. A logística só confirma
// o caminhão e despacha (avança o status), o que já avisa o cliente.
import 'server-only'
import { db } from '@/lib/data'
import { chaveCidade, ehRetirada, pedidoProntoParaCarga } from '@/domain/carga'

/** Cidade de entrega do pedido (normalizada) — chave de agrupamento da carga. */
async function cidadeDoPedido(pedidoId: string): Promise<string> {
  const { data } = await db().from('toledo_pedidos').select('endereco:endereco_entrega_id(cidade)').eq('id', pedidoId).maybeSingle()
  const cidade = (data as unknown as { endereco: { cidade: string | null } | null } | null)?.endereco?.cidade ?? null
  return chaveCidade(cidade)
}

async function pedidoTotalmenteFinalizado(pedidoId: string): Promise<boolean> {
  // Pedido só de peças de revenda não tem OP: está pronto desde a liberação.
  const { data: ped } = await db().from('toledo_pedidos').select('sem_producao').eq('id', pedidoId).maybeSingle()
  const { data } = await db().from('toledo_ordens_producao').select('status').eq('pedido_id', pedidoId)
  if (ped?.sem_producao && (data ?? []).length === 0) return true
  // Mesma regra da lista de "prontos para carga" (domain/carga) — era aqui que
  // a versão CERTA morava, enquanto a tela de montar romaneio usava outra.
  return pedidoProntoParaCarga((data ?? []).map((o) => o.status as string))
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

    // 🔴 QUEM RETIRA NA FÁBRICA NÃO ENTRA NA FILA DO CAMINHÃO.
    //
    // Até 11/08/2026 esta função não lia campo de retirada nenhum. O pedido de
    // retirada não grava endereço (por regra), então caía no balde
    // `[AUTO:SEM CIDADE]` em MONTANDO — e a régua do romaneio não tem atalho
    // (MONTANDO → CARREGANDO → EM_ROTA → ENTREGUE, sem pular). O pedido ficava
    // preso para sempre, a menos que alguém fingisse um frete que não existe.
    // Pior: a trava que evita carga duplicada passava a mantê-lo lá.
    //
    // `ehRetirada` lê os DOIS campos porque eles nascem dessincronizados —
    // ver a nota em `domain/carga`.
    const { data: ped, error: erroRetira } = await db()
      .from('toledo_pedidos')
      .select('cliente_retira, retirada_cliente')
      .eq('id', pedidoId)
      .maybeSingle()

    // ⚠️ FALHA FECHADO. Se a leitura errar, NÃO se monta carga. O `ehRetirada`
    // existe justamente porque alocar quem vai buscar prende o pedido num
    // romaneio que nunca fecha — deixar o erro passar reto recriaria o bug que
    // esta checagem corrige, e em silêncio. Não alocar é reversível: a próxima
    // transição de OP chama isto de novo. Alocar errado não é.
    if (erroRetira || !ped) {
      console.error(`[auto-carga] não deu para saber se ${pedidoId} é retirada — carga não montada:`, erroRetira?.message)
      return
    }
    if (ehRetirada(ped)) return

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
