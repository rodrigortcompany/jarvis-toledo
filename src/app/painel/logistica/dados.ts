// Logística — leituras server-only compartilhadas. Lista os pedidos PRONTOS PARA
// CARGA (com OP finalizada e fora de romaneio ativo) para montar/editar romaneios.
import 'server-only'
import { db } from '@/lib/data'
import {
  comPedidosSemProducao,
  ehRetirada,
  motivoDeRecusaNaCarga,
  pedidoProntoParaCarga,
  pedidosComProducaoPronta,
  pedidosPresosEmCarga,
  pedidosProntosParaCarregar,
  type MotivoRecusaCarga,
  type OpDoPedido,
  type VinculoDeCarga,
} from '@/domain/carga'
import { situacaoRetirada, type StatusRetirada } from '@/domain/retirada'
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
 *
 * 🔴 A DECISÃO mora em `domain/carga.pedidosProntosParaCarregar`, a mesma conta
 * do "Prontos para carregar" da parede da TV. Aqui só as consultas, em etapas
 * (cada uma recorta a seguinte); a equivalência com a versão de antes da
 * extração está travada por teste em `domain/carga.test.ts`.
 */
/**
 * Pedidos liberados que não passam pela fábrica (só peças de revenda) e ainda
 * não saíram — para as leituras de carga os tratarem como produção pronta.
 */
async function idsSemProducao(): Promise<string[]> {
  const { data } = await db().from('toledo_pedidos').select('id').eq('sem_producao', true).is('retirado_em', null).limit(1000)
  return (data ?? []).map((p) => p.id as string)
}

export async function listarPedidosProntos(incluirRomaneioId?: string | null): Promise<PedidoProntoOpcao[]> {
  // Traz TODAS as OPs (não só as finalizadas): sem as outras não dá para saber
  // se o pedido terminou por inteiro.
  const [{ data: ops }, semProducao] = await Promise.all([
    db().from('toledo_ordens_producao').select('pedido_id, status, partes_total'),
    idsSemProducao(),
  ])
  const opsLidas = comPedidosSemProducao((ops ?? []) as OpDoPedido[], semProducao)
  const finalizados = pedidosComProducaoPronta(opsLidas)
  if (finalizados.length === 0) return []

  const { data: emCarga } = await db()
    .from('toledo_romaneio_pedidos')
    .select('pedido_id, romaneio_id, romaneio:romaneio_id(status)')
    .in('pedido_id', finalizados)
  // O PostgREST tipa o embed `romaneio:romaneio_id(...)` como lista; na prática é um objeto.
  const vinculos = (emCarga ?? []) as unknown as VinculoDeCarga[]
  const presos = pedidosPresosEmCarga(vinculos, incluirRomaneioId)
  const livres = finalizados.filter((id) => !presos.has(id))
  if (livres.length === 0) return []

  const [{ data: peds }, { data: itens }] = await Promise.all([
    // 🔴 `cliente_retira` e `retirada_cliente` entram no select porque a lista
    // MANUAL de montar romaneio precisa saber o que o automático já sabe: quem
    // busca na fábrica não entra em caminhão. Sem isso o pedido de retirada
    // aparecia aqui igual a uma entrega, alguém o punha numa carga por não ter
    // como saber, e ele saía "em rota" para um endereço que não existe —
    // exatamente o "fingir um frete" que a correção do automático evitou.
    db().from('toledo_pedidos').select('id, numero, previsao_entrega, cliente_retira, retirada_cliente, veiculo_previsto_id, veiculo:veiculo_previsto_id(identificacao, capacidade_peso_kg), cliente:cliente_id(nome), endereco:endereco_entrega_id(cidade)').in('id', livres),
    db().from('toledo_itens_pedido').select('pedido_id, peso_kg, area_m2').in('pedido_id', livres),
  ])
  const peso = new Map<string, number>()
  const area = new Map<string, number>()
  for (const it of itens ?? []) {
    peso.set(it.pedido_id as string, (peso.get(it.pedido_id as string) ?? 0) + Number(it.peso_kg ?? 0))
    area.set(it.pedido_id as string, (area.get(it.pedido_id as string) ?? 0) + Number(it.area_m2 ?? 0))
  }
  const partesPorPedido = new Map<string, number>()
  for (const o of (ops ?? []) as { pedido_id: string; partes_total: number | null }[]) {
    const n = Number(o.partes_total ?? 1)
    partesPorPedido.set(o.pedido_id, Math.max(partesPorPedido.get(o.pedido_id) ?? 1, Number.isFinite(n) && n > 0 ? n : 1))
  }

  return pedidosProntosParaCarregar({
    ops: opsLidas,
    vinculos,
    pedidos: (peds ?? []) as (NonNullable<typeof peds>[number] & { id: string; cliente_retira: boolean | null; retirada_cliente: boolean | null })[],
    incluirRomaneioId,
  })
    .map((p) => ({
    id: p.id as string,
    numero: (p as { numero: number }).numero,
    cliente: (p as unknown as { cliente: { nome: string } | null }).cliente?.nome ?? '—',
    cidade: (p as unknown as { endereco: { cidade: string | null } | null }).endereco?.cidade ?? null,
    peso_kg: Math.round((peso.get(p.id as string) ?? 0) * 100) / 100,
    area_m2: Math.round((area.get(p.id as string) ?? 0) * 100) / 100,
    previsao_entrega: (p as { previsao_entrega: string | null }).previsao_entrega ?? null,
    // Quantos LOTES este pedido tem no pátio — ver o comentário do campo em
    // `tipos.ts`. Máximo entre as OPs: se uma linha vier com dado velho, errar
    // para mais gera um aviso a mais; errar para menos deixa telha para trás.
    partes: partesPorPedido.get(p.id as string) ?? 1,
    // O caminhão JÁ foi escolhido no PCP ao programar a produção. A tela de
    // carregamento só torna visível o que o sistema já sabia.
    veiculoId: (p as { veiculo_previsto_id: string | null }).veiculo_previsto_id ?? null,
    veiculoNome: (p as unknown as { veiculo: { identificacao: string } | null }).veiculo?.identificacao ?? null,
    veiculoCapacidadeKg:
      (p as unknown as { veiculo: { capacidade_peso_kg: number | string | null } | null }).veiculo?.capacidade_peso_kg != null
        ? Number((p as unknown as { veiculo: { capacidade_peso_kg: number | string } }).veiculo.capacidade_peso_kg)
        : null,
  }))
}

/** Um pedido de retirada esperando (ou não) o cliente aparecer. */
export interface PedidoRetiradaFila {
  id: string
  numero: number
  cliente: string
  peso_kg: number
  situacao: StatusRetirada
  retirado_em: string | null
  retirada_obs: string | null
}

/**
 * A FILA DE QUEM BUSCA NA FÁBRICA.
 *
 * Mesmo critério de "pronto" da carga (todas as OPs finalizadas), mas o oposto
 * do filtro: aqui só entra quem retira. É a outra metade de
 * `listarPedidosProntos`, que agora exclui esses — juntos, os dois cobrem todo
 * pedido produzido, sem sobra e sem duplicata.
 *
 * ⚠️ Mostra também quem já foi retirado no período recente: sumir na hora da
 * confirmação tira da expedição a chance de conferir o que deu baixa hoje.
 */
export async function listarFilaDeRetirada(): Promise<PedidoRetiradaFila[]> {
  const [{ data: opsBrutas }, semProducao] = await Promise.all([
    db().from('toledo_ordens_producao').select('pedido_id, status'),
    // Retirada de pedido só de parafuso também entra na fila (15/09/2026).
    db().from('toledo_pedidos').select('id').eq('sem_producao', true).limit(1000),
  ])
  const ops = comPedidosSemProducao((opsBrutas ?? []) as OpDoPedido[], (semProducao.data ?? []).map((p) => p.id as string))
  const statusPorPedido = new Map<string, string[]>()
  for (const o of ops) {
    const id = o.pedido_id as string
    if (!id) continue
    const lista = statusPorPedido.get(id) ?? []
    lista.push(o.status as string)
    statusPorPedido.set(id, lista)
  }
  const prontos = [...statusPorPedido.entries()].filter(([, st]) => pedidoProntoParaCarga(st)).map(([id]) => id)
  if (prontos.length === 0) return []

  const [{ data: peds }, { data: itens }] = await Promise.all([
    db()
      .from('toledo_pedidos')
      .select('id, numero, cliente_retira, retirada_cliente, retirada_status, retirado_em, retirada_obs, cliente:cliente_id(nome)')
      .in('id', prontos),
    db().from('toledo_itens_pedido').select('pedido_id, peso_kg').in('pedido_id', prontos),
  ])
  const peso = new Map<string, number>()
  for (const it of itens ?? []) {
    peso.set(it.pedido_id as string, (peso.get(it.pedido_id as string) ?? 0) + Number(it.peso_kg ?? 0))
  }

  return (peds ?? [])
    .filter((p) => ehRetirada(p as { cliente_retira?: boolean | null; retirada_cliente?: boolean | null }))
    .map((p) => {
      const row = p as unknown as {
        id: string
        numero: number
        retirada_status: string | null
        retirado_em: string | null
        retirada_obs: string | null
        cliente: { nome: string } | null
      }
      return {
        id: row.id,
        numero: row.numero,
        cliente: row.cliente?.nome ?? '—',
        peso_kg: Math.round((peso.get(row.id) ?? 0) * 100) / 100,
        situacao: situacaoRetirada(row),
        retirado_em: row.retirado_em,
        retirada_obs: row.retirada_obs,
      }
    })
    .sort((a, b) => {
      // Quem ainda não saiu vem primeiro — é o trabalho do dia.
      const peso = (s: StatusRetirada) => (s === 'RETIRADO' ? 2 : s === 'NAO_RETIRADO' ? 1 : 0)
      return peso(a.situacao) - peso(b.situacao) || b.numero - a.numero
    })
}

/**
 * QUEM DOS `ids` NÃO PODE ENTRAR NUMA CARGA — e por quê. Lista vazia = todos podem.
 *
 * 🔴 O PORTÃO DO LADO DA ESCRITA (auditoria 21/08/2026). `pedidoProntoParaCarga`
 * já era a régua única das LEITURAS, mas `criarRomaneio` e
 * `adicionarPedidoRomaneio` — quem de fato insere em `toledo_romaneio_pedidos` —
 * não a consultavam: a única checagem era "já está em outra carga?". Ninguém
 * furava pela tela, porque a tela só oferece o que a leitura filtrou; o portão
 * ficava no MENU, não na PORTA. Um botão novo, um import ou uma integração
 * montariam carga pela metade em silêncio.
 *
 * A decisão em si é pura (`domain/carga.motivoDeRecusaNaCarga`); aqui só se
 * busca o que ela precisa.
 */
export async function recusadosParaCarga(
  ids: string[],
): Promise<{ id: string; numero: number | null; motivo: MotivoRecusaCarga }[]> {
  const alvo = [...new Set(ids.filter(Boolean))]
  if (alvo.length === 0) return []

  const [{ data: ops }, { data: peds }] = await Promise.all([
    db().from('toledo_ordens_producao').select('pedido_id, status').in('pedido_id', alvo),
    db().from('toledo_pedidos').select('id, numero, cliente_retira, retirada_cliente, sem_producao').in('id', alvo),
  ])

  const semProducao = ((peds ?? []) as { id: string; sem_producao: boolean | null }[]).filter((p) => p.sem_producao).map((p) => p.id)
  const statusPorPedido = new Map<string, string[]>()
  for (const o of comPedidosSemProducao((ops ?? []) as OpDoPedido[], semProducao)) {
    const id = o.pedido_id as string
    if (!id) continue
    const lista = statusPorPedido.get(id) ?? []
    lista.push(o.status as string)
    statusPorPedido.set(id, lista)
  }
  const pedidoPorId = new Map(
    ((peds ?? []) as unknown as { id: string; numero: number; cliente_retira: boolean | null; retirada_cliente: boolean | null }[]).map((p) => [p.id, p]),
  )

  const fora: { id: string; numero: number | null; motivo: MotivoRecusaCarga }[] = []
  for (const id of alvo) {
    const p = pedidoPorId.get(id)
    // Id que não existe é recusa, não silêncio: inserir uma FK morta deixaria a
    // carga com uma linha que nenhuma tela sabe desenhar.
    if (!p) {
      fora.push({ id, numero: null, motivo: 'SEM_OP' })
      continue
    }
    const motivo = motivoDeRecusaNaCarga(p, statusPorPedido.get(id) ?? [])
    if (motivo) fora.push({ id, numero: p.numero, motivo })
  }
  return fora
}
