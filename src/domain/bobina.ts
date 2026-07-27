// ADENDO A2 — bobinas (kg em estoque) → m² PRODUZÍVEL por produto.
// "Com as bobinas no chão dá pra produzir X m² de Trapézio 40." Regra PURA.
// Cada produto consome bobina(s) a `qtd_por_metro` kg/m² (vem da receita/BOM). O m²
// produzível é limitado pela bobina mais escassa (gargalo).

export interface BobinaDoProduto {
  materialId: string
  materialNome: string
  qtdPorM2: number // kg de bobina por m² do produto
  estoqueKg: number // kg dessa bobina em estoque
}

export interface ProdutoBobinas {
  produtoId: string
  nome: string
  bobinas: BobinaDoProduto[]
}

export interface CapacidadeProduto {
  produtoId: string
  nome: string
  m2Produzivel: number
  semBobina: boolean
  /** bobina que trava a produção (menor m²), com quanto tem e quanto consome. */
  limitante: { materialNome: string; estoqueKg: number; qtdPorM2: number } | null
}

/** Para cada produto, m² produzível = menor (estoqueKg / qtd_por_metro) entre as bobinas. */
export function capacidadeProducao(produtos: ProdutoBobinas[]): CapacidadeProduto[] {
  return produtos.map((p) => {
    const validas = p.bobinas.filter((b) => b.qtdPorM2 > 0)
    if (validas.length === 0) {
      return { produtoId: p.produtoId, nome: p.nome, m2Produzivel: 0, semBobina: true, limitante: null }
    }
    let min = Infinity
    let gargalo: CapacidadeProduto['limitante'] = null
    for (const b of validas) {
      const m2 = (b.estoqueKg > 0 ? b.estoqueKg : 0) / b.qtdPorM2
      if (m2 < min) {
        min = m2
        gargalo = { materialNome: b.materialNome, estoqueKg: b.estoqueKg, qtdPorM2: b.qtdPorM2 }
      }
    }
    return { produtoId: p.produtoId, nome: p.nome, m2Produzivel: Math.floor(min * 100) / 100, semBobina: false, limitante: gargalo }
  })
}

/** Ordena por mais m² produzível primeiro (o que dá pra tocar mais). */
export function ordenarPorCapacidade(rs: CapacidadeProduto[]): CapacidadeProduto[] {
  return [...rs].sort((a, b) => b.m2Produzivel - a.m2Produzivel)
}
