/**
 * O QUE ESTÁ PRONTO E EM QUAL CAMINHÃO VAI.
 *
 * Rodrigo, 19/08/2026: "quando finaliza a produção ele dá como finalizado e não
 * tá indo pra lugar nenhum de romaneio. Precisa ter algum lugar em logística que
 * a gente consiga organizar melhor o carregamento, e selecionar o caminhão que
 * tá sendo carregado."
 *
 * ── O BURACO ────────────────────────────────────────────────────────────────
 *
 * O sistema JÁ SABE a resposta e não a mostrava. O veículo é escolhido lá atrás,
 * no PCP, ao programar a produção (`veiculo_previsto_id`) — o card do Kanban
 * chega a exibir "Caminhão 01 — Truck". Mas quando a última OP fechava, o pedido
 * caía num limbo: para carregá-lo era preciso ir em Romaneios › Novo romaneio e
 * caçar o número numa lista plana, ao lado de pedidos de outros caminhões.
 *
 * Cinco passos para uma pergunta de uma linha: **o que está pronto, e quem
 * leva?**
 *
 * ⚠️ AGRUPAR POR CAMINHÃO NÃO É COSMÉTICA. É a lista que o conferente lê no
 * pátio. Uma lista plana obriga a pessoa a montar o agrupamento de cabeça, e é
 * exatamente aí que meio pedido fica para trás — o mesmo erro que a numeração
 * "1 de 2" ataca do outro lado.
 */

export interface PedidoPronto {
  id: string
  numero: number
  cliente: string
  cidade: string | null
  peso_kg: number
  area_m2: number
  previsao_entrega: string | null
  /** Em quantos lotes saiu da produção — ver `domain/parte-do-pedido`. */
  partes: number
  veiculoId: string | null
  veiculoNome: string | null
}

export interface GrupoDeCarga {
  veiculoId: string | null
  /** `null` no grupo dos que ainda não têm caminhão definido. */
  veiculoNome: string | null
  pedidos: PedidoPronto[]
  totalPeso: number
  totalArea: number
  /** Quantos pedidos deste grupo saíram partidos em mais de um lote. */
  pedidosPartidos: number
  /** A entrega mais próxima do grupo — é o que decide qual carga sai primeiro. */
  entregaMaisProxima: string | null
}

const r2 = (n: number) => Math.round(n * 100) / 100

/**
 * Agrupa o que está pronto pelo caminhão previsto.
 *
 * ⚠️ O GRUPO SEM CAMINHÃO VEM POR ÚLTIMO, e existe de propósito: pedido pronto
 * sem veículo definido é trabalho pendente de alguém, não item para esconder.
 * Some da tela e vira telha parada no pátio que ninguém reclama.
 *
 * A ordem dos grupos é pela ENTREGA MAIS PRÓXIMA, não pelo nome do caminhão:
 * quem monta carga decide pelo que vence primeiro. Caminhão sem nenhuma data
 * cai para o fim — não há urgência conhecida.
 */
export function agruparPorVeiculo(pedidos: PedidoPronto[]): GrupoDeCarga[] {
  const mapa = new Map<string, GrupoDeCarga>()

  for (const p of pedidos) {
    const chave = p.veiculoId ?? '__sem__'
    const g = mapa.get(chave) ?? {
      veiculoId: p.veiculoId,
      veiculoNome: p.veiculoId ? p.veiculoNome : null,
      pedidos: [],
      totalPeso: 0,
      totalArea: 0,
      pedidosPartidos: 0,
      entregaMaisProxima: null,
    }
    g.pedidos.push(p)
    g.totalPeso = r2(g.totalPeso + (Number.isFinite(p.peso_kg) ? p.peso_kg : 0))
    g.totalArea = r2(g.totalArea + (Number.isFinite(p.area_m2) ? p.area_m2 : 0))
    if (p.partes > 1) g.pedidosPartidos++
    if (p.previsao_entrega && (!g.entregaMaisProxima || p.previsao_entrega < g.entregaMaisProxima)) {
      g.entregaMaisProxima = p.previsao_entrega
    }
    mapa.set(chave, g)
  }

  for (const g of mapa.values()) {
    // Dentro do grupo, o que vence primeiro carrega primeiro; sem data vai para
    // o fim, e o desempate é o número do pedido (o mais antigo espera há mais).
    g.pedidos.sort((a, b) => {
      if (a.previsao_entrega && b.previsao_entrega) return a.previsao_entrega < b.previsao_entrega ? -1 : a.previsao_entrega > b.previsao_entrega ? 1 : a.numero - b.numero
      if (a.previsao_entrega) return -1
      if (b.previsao_entrega) return 1
      return a.numero - b.numero
    })
  }

  const grupos = [...mapa.values()]
  return grupos.sort((a, b) => {
    // O sem-caminhão sempre por último, mesmo tendo entrega urgente: ele não é
    // uma carga, é uma pendência.
    if (!a.veiculoId && b.veiculoId) return 1
    if (a.veiculoId && !b.veiculoId) return -1
    if (a.entregaMaisProxima && b.entregaMaisProxima) {
      if (a.entregaMaisProxima !== b.entregaMaisProxima) return a.entregaMaisProxima < b.entregaMaisProxima ? -1 : 1
    } else if (a.entregaMaisProxima) return -1
    else if (b.entregaMaisProxima) return 1
    return (a.veiculoNome ?? '').localeCompare(b.veiculoNome ?? '', 'pt-BR')
  })
}

/**
 * A carga cabe no caminhão?
 *
 * Devolve `null` quando a capacidade não está cadastrada — e aí a tela não
 * inventa um veredito. Dizer "cabe" sem saber a capacidade é pior que não
 * dizer nada: manda o pátio carregar e o problema aparece com o caminhão
 * cheio.
 */
export function excedeCapacidade(totalPeso: number, capacidadeKg: number | null | undefined): boolean | null {
  const cap = Number(capacidadeKg)
  if (!Number.isFinite(cap) || cap <= 0) return null
  return totalPeso > cap
}
