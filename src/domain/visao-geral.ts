/**
 * VISÃO GERAL DA PAREDE — a primeira tela: quantas vendas fecharam no mês e de
 * quem, os produtos mais vendidos no mês e o estoque de agora.
 *
 * Rodrigo, 13/09/2026, olhando a parede no ar: "cadê a visão geral na primeira
 * tela? Quantidade vendas, vendas por vendedor, quantidade estoque, gráfico por
 * tipo de produto vendido (do mais vendido pro menos vendido)".
 *
 * Domínio PURO: recebe as linhas já lidas (`payload.ts` lê e lança no erro) e
 * devolve o que a tela desenha. Sem Supabase, sem `Date.now()`.
 *
 * 🔴 AS VENDAS DO MÊS SÃO AS MESMAS DO PAINEL "VENDAS DO MÊS": negócio VENDIDO
 * com `ganho_em` a partir de `inicioDoMesSP` — a MESMA string que `lerVendasMes`
 * manda ao banco. O recorte mora na consulta, e esta função NÃO recorta de novo
 * por `ganho_em.slice(0, 10)`: o `ganho_em` chega em UTC, e uma venda fechada no
 * último dia do mês depois das 21h de São Paulo já tem data do mês seguinte em
 * UTC — sumiria daqui e continuaria na tela de vendas do mês.
 *
 * ⚠️ O total daqui é da EMPRESA TODA (todo vendedor, e venda sem vendedor). O
 * painel "Vendas do mês", com meta cadastrada, mostra só quem tem meta
 * individual (a barra do time). Por isso a tela escreve "somando todos os
 * vendedores" — são duas perguntas, e cada número diz qual responde.
 */

export interface VendaDoMes {
  id: string
  vendedor_id: string | null
  valor_estimado: number | string | null
}

export interface ProdutoDaVenda {
  negocio_id: string
  quantidade_m: number | string | null
  subtotal: number | string | null
  produto: { nome: string } | null
  descricao: string | null
}

export interface ApelidoDeVendedor {
  user_id: string
  apelido: string | null
}

export interface NomeDePerfil {
  user_id: string
  nome: string | null
}

export interface ProdutoDoCatalogo {
  nome: string
}

export interface MaterialEmEstoque {
  categoria: string
  unidade?: string | null
  estoque_atual: number | string | null
}

export interface LinhasVisaoGeral {
  vendas: VendaDoMes[]
  produtos: ProdutoDaVenda[]
  vendedores: ApelidoDeVendedor[]
  perfis: NomeDePerfil[]
  /** Os produtos ATIVOS do catálogo: quem não vendeu no mês entra no fim da lista com zero. */
  catalogo: ProdutoDoCatalogo[]
  materiais: MaterialEmEstoque[]
}

export interface VisaoGeral {
  vendas: { quantidade: number; valor: number }
  /** Do maior valor para o menor. A soma bate com `vendas` (centavo a centavo). */
  porVendedor: { nome: string; quantidade: number; valor: number }[]
  /** Do que mais vendeu em metros para o que menos vendeu — os que não venderam no fim, com zero. */
  porProduto: { nome: string; metros: number; valor: number }[]
  estoque: { rotulo: string; unidade: string; quantidade: number }[]
}

/** Meia-noite do dia 1 do mês de `hoje` em São Paulo — o mesmo recorte de `lerVendasMes`. */
export function inicioDoMesSP(hoje: string): string {
  return `${hoje.slice(0, 7)}-01T00:00:00-03:00`
}

const SEM_VENDEDOR = 'Sem vendedor'
const VENDEDOR_SEM_CADASTRO = 'Vendedor sem cadastro'
const PRODUTO_SEM_CADASTRO = 'Produto sem cadastro'

/** A ordem e o nome das categorias são os da tela de estoque (`painel/estoque/page.tsx`). */
const CATEGORIAS: { chave: string; rotulo: string }[] = [
  { chave: 'BOBINA', rotulo: 'Bobina' },
  { chave: 'ISOLANTE', rotulo: 'Isolante' },
  { chave: 'COLA', rotulo: 'Cola' },
  { chave: 'FILME', rotulo: 'Filme' },
  { chave: 'OUTRO', rotulo: 'Outro' },
]

const UNIDADES: Record<string, string> = { m2: 'm²' }

/**
 * Número do banco em CENTÉSIMOS inteiros. Somar em inteiro é o que garante que
 * o ranking some exatamente o total: somando reais em ponto flutuante,
 * `100.1 + 0.3` já não é `100.4`.
 */
function centesimos(v: number | string | null | undefined): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : 0
  return Number.isFinite(n) ? Math.round(n * 100) : 0
}

const deCentesimos = (c: number) => c / 100
const porNome = (a: string, b: string) => a.localeCompare(b, 'pt-BR')

export function agregarVisaoGeral(linhas: LinhasVisaoGeral): VisaoGeral {
  // ── Vendas e ranking ──
  const apelidos = new Map(linhas.vendedores.map((v) => [v.user_id, v.apelido?.trim() || null]))
  const nomes = new Map(linhas.perfis.map((p) => [p.user_id, p.nome?.trim() || null]))
  const nomeDe = (id: string | null) => (id ? (apelidos.get(id) ?? nomes.get(id) ?? VENDEDOR_SEM_CADASTRO) : SEM_VENDEDOR)

  let totalCent = 0
  const vendedores = new Map<string, { nome: string; quantidade: number; cent: number }>()
  for (const venda of linhas.vendas) {
    const cent = centesimos(venda.valor_estimado)
    totalCent += cent
    // A chave é o id (dois vendedores com o mesmo nome continuam separados);
    // sem vendedor, uma chave que nenhum uuid tem.
    const chave = venda.vendedor_id ?? ''
    const atual = vendedores.get(chave) ?? { nome: nomeDe(venda.vendedor_id), quantidade: 0, cent: 0 }
    atual.quantidade += 1
    atual.cent += cent
    vendedores.set(chave, atual)
  }
  const porVendedor = [...vendedores.values()]
    .sort((a, b) => b.cent - a.cent || b.quantidade - a.quantidade || porNome(a.nome, b.nome))
    .map((v) => ({ nome: v.nome, quantidade: v.quantidade, valor: deCentesimos(v.cent) }))

  // ── Produtos ──
  const vendasDoMes = new Set(linhas.vendas.map((v) => v.id))
  const produtos = new Map<string, { cm: number; cent: number }>()
  for (const item of linhas.produtos) {
    if (!vendasDoMes.has(item.negocio_id)) continue
    const nome = item.produto?.nome?.trim() || item.descricao?.trim() || PRODUTO_SEM_CADASTRO
    const atual = produtos.get(nome) ?? { cm: 0, cent: 0 }
    atual.cm += centesimos(item.quantidade_m)
    atual.cent += centesimos(item.subtotal)
    produtos.set(nome, atual)
  }
  // 🔴 "Do mais vendido pro menos vendido" (Rodrigo): o menos vendido pode ser o
  // que não vendeu nada, e é justamente esse que a lista só de vendidos esconde.
  // Só produto ATIVO — produto aposentado com zero seria ruído para sempre.
  for (const p of linhas.catalogo) {
    const nome = p.nome?.trim()
    if (nome && !produtos.has(nome)) produtos.set(nome, { cm: 0, cent: 0 })
  }
  const porProduto = [...produtos.entries()]
    .sort(([na, a], [nb, b]) => b.cm - a.cm || b.cent - a.cent || porNome(na, nb))
    .map(([nome, p]) => ({ nome, metros: deCentesimos(p.cm), valor: deCentesimos(p.cent) }))

  // ── Estoque ──
  // 🔴 A chave é categoria + unidade: somar kg de bobina com unidade de isolante
  // daria um número que não é quantidade de nada.
  const estoque = new Map<string, { categoria: string; unidade: string; cent: number }>()
  for (const m of linhas.materiais) {
    const unidade = m.unidade ?? ''
    const chave = `${m.categoria}|${unidade}`
    const atual = estoque.get(chave) ?? { categoria: m.categoria, unidade, cent: 0 }
    atual.cent += centesimos(m.estoque_atual)
    estoque.set(chave, atual)
  }
  const posicao = (categoria: string) => {
    const i = CATEGORIAS.findIndex((c) => c.chave === categoria)
    return i === -1 ? CATEGORIAS.length : i
  }
  const estoqueOrdenado = [...estoque.values()]
    .sort((a, b) => posicao(a.categoria) - posicao(b.categoria) || porNome(a.categoria, b.categoria) || porNome(a.unidade, b.unidade))
    .map((e) => ({
      rotulo: CATEGORIAS.find((c) => c.chave === e.categoria)?.rotulo ?? e.categoria,
      unidade: UNIDADES[e.unidade] ?? e.unidade,
      quantidade: deCentesimos(e.cent),
    }))

  return {
    vendas: { quantidade: linhas.vendas.length, valor: deCentesimos(totalCent) },
    porVendedor,
    porProduto,
    estoque: estoqueOrdenado,
  }
}
