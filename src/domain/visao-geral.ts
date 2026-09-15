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
  produto_id: string | null
  quantidade_m: number | string | null
  /** 'UN' = peça (parafuso, cumieira): `quantidade_m` guarda PEÇAS, não metros. */
  unidade?: string | null
  subtotal: number | string | null
  /** O embed `produto:produto_id(nome)`. O PostgREST tipa como lista e entrega objeto — aceita os dois. */
  produto: { nome: string | null } | { nome: string | null }[] | null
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
  id: string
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
  /** Existe ALGUMA movimentação de estoque lançada — ver `estoqueLancado`. */
  temMovimentacao: boolean
}

export interface VisaoGeral {
  vendas: { quantidade: number; valor: number }
  /** Do maior valor para o menor. A soma bate com `vendas` (centavo a centavo). */
  porVendedor: { nome: string; quantidade: number; valor: number }[]
  /** Do que mais vendeu em metros para o que menos vendeu — os que não venderam no fim, com zero. */
  porProduto: { nome: string; metros: number; valor: number }[]
  estoque: { rotulo: string; unidade: string; quantidade: number }[]
  /**
   * 🔴 O estoque já foi lançado no sistema: há movimentação, ou algum material
   * com saldo diferente de zero. Em 13/09/2026 a tabela de movimentação estava
   * VAZIA e os 14 materiais em zero — com a fábrica produzindo. "Bobina 0 kg" na
   * primeira tela seria afirmação falsa; sem lançamento a tela diz que não há.
   */
  estoqueLancado: boolean
}

/** Uma lista como ela viaja para a parede: só as linhas que a tela desenha, e quantas ficaram de fora. */
export interface ListaDaParede<T> {
  itens: T[]
  alem: number
}

/** A visão geral como ela viaja para a parede: as duas listas já cortadas (`cortarParaParede`). */
export interface VisaoGeralDaParede {
  vendas: VisaoGeral['vendas']
  porVendedor: ListaDaParede<VisaoGeral['porVendedor'][number]>
  porProduto: ListaDaParede<VisaoGeral['porProduto'][number]>
  estoque: VisaoGeral['estoque']
  estoqueLancado: boolean
}

export function visaoGeralParaParede(v: VisaoGeral): VisaoGeralDaParede {
  return { ...v, porVendedor: cortarParaParede(v.porVendedor), porProduto: cortarParaParede(v.porProduto) }
}

/** Linhas de cada lista da visão geral na tela, contando a linha do "+N". */
export const MAX_LINHAS_LISTA = 5

/**
 * Corta a lista NO SERVIDOR para o que a tela desenha: até `max` linhas cabem
 * inteiras; passando disso vão `max - 1` e a contagem do resto (a última linha
 * vira o "+N").
 *
 * 🔴 A parede é rota pública: nome e valor de quem cai no "+N" não podem ir no
 * JSON só para a tela esconder (`payload.ts`, "esconder no client não é
 * esconder o dado").
 */
export function cortarParaParede<T>(lista: T[], max: number = MAX_LINHAS_LISTA): ListaDaParede<T> {
  if (lista.length <= max) return { itens: lista, alem: 0 }
  const itens = lista.slice(0, max - 1)
  return { itens, alem: lista.length - itens.length }
}

/** Meia-noite do dia 1 do mês de `hoje` em São Paulo — o mesmo recorte de `lerVendasMes`. */
export function inicioDoMesSP(hoje: string): string {
  return `${hoje.slice(0, 7)}-01T00:00:00-03:00`
}

const SEM_VENDEDOR = 'Sem vendedor'
const VENDEDOR_SEM_CADASTRO = 'Vendedor sem cadastro'
const PRODUTO_SEM_CADASTRO = 'Produto sem cadastro'
/**
 * 🔴 Item sem produto é texto livre do orçamento (`crm/actions.ts` aceita item
 * só com descrição) — pode ter nome de cliente ou endereço de obra, e a parede é
 * pública. Todos viram esta linha, e a descrição nunca é lida.
 */
const ITEM_FORA_DO_CATALOGO = 'Item fora do catálogo'
const CHAVE_FORA_DO_CATALOGO = '__fora_do_catalogo__'

/** A ordem e o nome das categorias são os da tela de estoque (`painel/estoque/page.tsx`). */
const CATEGORIAS: { chave: string; rotulo: string }[] = [
  { chave: 'BOBINA', rotulo: 'Bobina' },
  { chave: 'ISOLANTE', rotulo: 'Isolante' },
  { chave: 'COLA', rotulo: 'Cola' },
  { chave: 'FILME', rotulo: 'Filme' },
  { chave: 'OUTRO', rotulo: 'Outro' },
]

const UNIDADES: Record<string, string> = { m2: 'm²' }

/** "KG", " kg " e "m²" / "M2" são a mesma unidade — escrita diferente não pode virar coluna nova. */
function normalizarUnidade(u: string | null | undefined): string {
  return (u ?? '').trim().toLowerCase().replace('m²', 'm2')
}

function nomeDoEmbed(produto: ProdutoDaVenda['produto']): string | null {
  const p = Array.isArray(produto) ? produto[0] : produto
  return p?.nome?.trim() || null
}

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
  // 🔴 A chave é o ID do produto, não o nome: não há `unique` no nome do
  // catálogo, e "Telha Termo" / "telha termo" do mesmo cadastro não podem virar
  // duas linhas. O nome é só para exibir — o do catálogo manda, o do embed cobre
  // produto que saiu do catálogo ativo.
  const nomeNoCatalogo = new Map(linhas.catalogo.map((p) => [p.id, p.nome?.trim() || null]))
  const vendasDoMes = new Set(linhas.vendas.map((v) => v.id))
  const produtos = new Map<string, { nome: string; cm: number; cent: number }>()
  for (const item of linhas.produtos) {
    if (!vendasDoMes.has(item.negocio_id)) continue
    const chave = item.produto_id ?? CHAVE_FORA_DO_CATALOGO
    const nome = item.produto_id ? (nomeNoCatalogo.get(item.produto_id) ?? nomeDoEmbed(item.produto) ?? PRODUTO_SEM_CADASTRO) : ITEM_FORA_DO_CATALOGO
    const atual = produtos.get(chave) ?? { nome, cm: 0, cent: 0 }
    // Peça vende em unidades: somar como metro poria "500 m" de parafuso no
    // ranking de metragem (15/09/2026). O valor conta igual.
    if (item.unidade !== 'UN') atual.cm += centesimos(item.quantidade_m)
    atual.cent += centesimos(item.subtotal)
    produtos.set(chave, atual)
  }
  // 🔴 "Do mais vendido pro menos vendido" (Rodrigo): o menos vendido pode ser o
  // que não vendeu nada, e é justamente esse que a lista só de vendidos esconde.
  // Só produto ATIVO — produto aposentado com zero seria ruído para sempre.
  for (const p of linhas.catalogo) {
    const nome = p.nome?.trim()
    if (nome && !produtos.has(p.id)) produtos.set(p.id, { nome, cm: 0, cent: 0 })
  }
  const porProduto = [...produtos.values()]
    .sort((a, b) => b.cm - a.cm || b.cent - a.cent || porNome(a.nome, b.nome))
    .map((p) => ({ nome: p.nome, metros: deCentesimos(p.cm), valor: deCentesimos(p.cent) }))

  // ── Estoque ──
  // 🔴 A chave é categoria + unidade: somar kg de bobina com unidade de isolante
  // daria um número que não é quantidade de nada.
  const estoque = new Map<string, { categoria: string; unidade: string; cent: number }>()
  let algumSaldo = false
  for (const m of linhas.materiais) {
    const unidade = normalizarUnidade(m.unidade)
    const chave = `${m.categoria}|${unidade}`
    const atual = estoque.get(chave) ?? { categoria: m.categoria, unidade, cent: 0 }
    const saldo = centesimos(m.estoque_atual)
    if (saldo !== 0) algumSaldo = true
    atual.cent += saldo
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
    estoqueLancado: linhas.temMovimentacao || algumSaldo,
  }
}
