// CRM (Fase 2) — helpers de servidor compartilhados. Guards, escopo por
// vendedora, badges e tipos de linha. NÃO é 'use server'; importado pelas pages
// e actions do módulo. Regra pura vive em src/domain/crm.ts.

import { redirect } from 'next/navigation'
import type { LinhaMatriz } from '@/domain/precificacao'
import type { CorBobina } from '@/domain/eletrostatica'
import { db, exigirPapel, exigirTelaDaRota } from '@/lib/data'
import type { Perfil } from '@/lib/supabase/server'
import type { BadgeVariante } from '@/components/ui'
import { corEtapa, type EtapaFunil } from '@/domain/crm'
import { tabelaDe } from '@/domain/tabela-preco'
import { cartaoAceitaTabela, entradaDaProposta, opcoesDePagamento, type OpcoesDePagamento } from '@/domain/taxa-cartao'
import { unidadeDe, type UnidadeVenda } from '@/domain/unidade-de-venda'
import type { MedidaNegocio } from './tipos'

// Estilos de UI vivem em ./estilos (client-safe) e são re-exportados aqui para os
// Server Components. O Client Component do board importa direto de ./estilos.
export { TEMP_ESTILO } from './estilos'

/** Leitura do CRM: vendedor, pcp (gestão) e financeiro. Admin sempre passa. */
export async function guardCRM(): Promise<{ email: string; perfil: Perfil }> {
  try {
    return await exigirTelaDaRota('vendedor', 'pcp', 'financeiro')
  } catch {
    redirect('/sem-acesso')
  }
}

/** Gestão de equipe (criar/editar vendedoras) — admin apenas. */
export async function guardEquipe(): Promise<{ email: string; perfil: Perfil }> {
  try {
    // ⚠️ exigirPapel('admin') com o argumento: SEM ele a checagem é desligada
    // (`papeis.length > 0`) e qualquer usuário logado passaria.
    return await exigirPapel('admin')
  } catch {
    redirect('/sem-acesso')
  }
}

/**
 * Escopo de visão do funil: uma VENDEDORA vê só a própria carteira; admin/pcp/
 * financeiro (gestão) veem todas e podem filtrar por vendedora.
 * Retorna o vendedor_id a fixar no filtro, ou null (vê todos).
 */
export function escopoVendedor(perfil: Perfil): string | null {
  return perfil.papel === 'vendedor' ? perfil.user_id : null
}

export function podeGerirFunil(perfil: Perfil): boolean {
  return perfil.papel === 'admin' || perfil.papel === 'pcp'
}

/** Badge da etapa (usa a cor do domínio → variante do ui). */
export function badgeEtapa(etapa: string): { v: BadgeVariante } {
  return { v: corEtapa(etapa) as BadgeVariante }
}

// ── Tipos de linha (tabelas toledo_negocios / toledo_atividades_crm) ──

export interface NegocioRow {
  id: string
  cliente_id: string | null
  contato_nome: string | null
  contato_telefone: string | null
  vendedor_id: string | null
  etapa: EtapaFunil
  tipo_funil: 'NOVO' | 'RECORRENCIA'
  origem: string | null
  cidade: string | null
  valor_estimado: number | string | null
  motivo_perda: string | null
  motivo_perda_obs: string | null
  pedido_id: string | null
  criado_em: string
  atualizado_em: string
  ganho_em: string | null
  perdido_em: string | null
}

export interface AtividadeRow {
  id: string
  negocio_id: string
  tipo: string
  texto: string | null
  data_tarefa: string | null
  concluida: boolean
  concluida_em: string | null
  usuario_id: string | null
  ts: string
}

export interface VendedoraRow {
  user_id: string
  nome: string
  papel: string
  ativo: boolean
}

// ── Catálogo de produtos + produtos do negócio (Onda 1: valor por produto) ───

export interface CatalogoProdutoCRM {
  id: string
  nome: string
  tipo: string
  precoM2: number | null
  /** Largura útil (m) — usada pra calcular o m² a partir das medidas. */
  larguraUtilM: number
  /**
   * Linha da matriz de preço que este produto É (migration 037).
   *
   * REGRA (Rodrigo, 04/08/2026): "deveria ter apenas 1 cadastro de produto,
   * sem essa opção de Especificação e Preço — a pessoa seleciona só o PRODUTO,
   * já com preço base, e depois escolhe o EPS, pintura, etc."
   *
   * `null` = produto ainda não ligado à matriz; a venda cai no modo antigo
   * (escolher tipo e máquina à mão) em vez de ficar sem preço nenhum.
   */
  matrizTipo: string | null
  matrizMaquina: string | null
  /**
   * 'UN' = peça vendida por unidade (parafuso, cumieira — 15/09/2026): o
   * orçamento pede a QUANTIDADE de peças no lugar das medidas.
   */
  unidadeVenda: UnidadeVenda
  /** Preço final por peça (parafuso). `null` na cumieira, que sai do metro da Telha Simples. */
  precoUnitario: number | null
}

/** Hoje no fuso da fábrica (YYYY-MM-DD) — vigência da tabela de preço. */
function diaSPcrm(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
}

/** Catálogo de produtos com o preço VIGENTE hoje (para anexar ao negócio). */
export async function catalogoProdutosCRM(): Promise<CatalogoProdutoCRM[]> {
  const hoje = diaSPcrm()
  const [{ data: prods }, { data: precos }] = await Promise.all([
    db()
      .from('toledo_produtos')
      .select('id, nome, tipo, largura_util_m, matriz_tipo, matriz_maquina, unidade_venda, preco_unitario')
      // ⚠️ SÓ OS ATIVOS. Sem este filtro os produtos aposentados (os antigos
      // com máquina no nome) continuavam no seletor da venda, competindo com os
      // novos e deixando montar orçamento com item que a fábrica não usa mais.
      .eq('ativo', true)
      .order('nome'),
    db()
      .from('toledo_tabela_preco')
      .select('produto_id, preco_m2, vigencia_inicio, vigencia_fim')
      .lte('vigencia_inicio', hoje)
      .order('vigencia_inicio', { ascending: false }),
  ])
  const precoPorProduto = new Map<string, number>()
  for (const p of precos ?? []) {
    if (p.vigencia_fim != null && String(p.vigencia_fim) < hoje) continue
    if (!precoPorProduto.has(p.produto_id as string)) precoPorProduto.set(p.produto_id as string, Number(p.preco_m2))
  }
  return (prods ?? []).map((p) => ({
    id: p.id as string,
    nome: p.nome as string,
    tipo: p.tipo as string,
    precoM2: precoPorProduto.get(p.id as string) ?? null,
    larguraUtilM: Number(p.largura_util_m) || 1,
    // O produto JÁ é o modelo + perfil (migration 037). Com isto a venda para de
    // perguntar de novo o que a escolha do produto já respondeu.
    matrizTipo: (p.matriz_tipo as string | null) ?? null,
    matrizMaquina: (p.matriz_maquina as string | null) ?? null,
    unidadeVenda: unidadeDe(p.unidade_venda),
    precoUnitario: p.preco_unitario != null ? Number(p.preco_unitario) : null,
  }))
}

export interface ProdutoNegocioRow {
  id: string
  produto_id: string | null
  produtoNome: string | null
  descricao: string | null
  acabamento: string | null
  medidas: MedidaNegocio[]
  /** Metros lineares; em peça (`unidade = 'UN'`), a quantidade de PEÇAS. */
  quantidade_m: number
  /** 'M' telha em metro · 'UN' peça por unidade (parafuso, cumieira). */
  unidade: UnidadeVenda
  preco_metro: number | null
  desconto_pct: number
  /**
   * Preço de tabela CONGELADO na venda — o "valor ideal" do item.
   *
   * É o que permite a proposta mostrar "Desconto: R$ X" sem recalcular a tabela
   * na hora de imprimir: uma proposta de ontem não pode anunciar um desconto que
   * nunca existiu só porque o custo da bobina mudou hoje de manhã.
   */
  preco_cheio: number | null
  /**
   * Custo congelado por metro na hora em que o item foi salvo (migration 063).
   * Nulo em item anterior à migration — e nulo quer dizer "não sei", nunca zero.
   */
  custo_liquido_m: number | null
  subtotal: number
  /** Pintura eletrostática por face — descrita no orçamento do cliente. */
  eletrostatica_superior: string | null
  eletrostatica_inferior: string | null
  /** Perfil escolhido — é o que seleciona o DESENHO TÉCNICO no orçamento. */
  maquina: string | null
  /**
   * A especificação da telha, para o papel dizer de qual telha se trata.
   *
   * Sem estes três, o orçamento imprimia só "Telha Termo — TM 25/1020": Termo
   * 50 mm Amadeirado saía indistinguível de Termo 30 mm Natural, com R$ 44/m de
   * diferença. O cliente leva esse papel pra obra.
   */
  espessura_mm: number | null
  cor_interna: string | null
  cor_externa: string | null
  /** Tipo da telha — junto com o perfil, é o que a edição precisa resemear. */
  tipo_telha: string | null
}

/** Produtos anexados a um negócio (com o nome do produto do catálogo). */
/**
 * AS OPÇÕES DE PAGAMENTO DE UM NEGÓCIO, para o orçamento impresso (Rodrigo,
 * 14/09/2026): a entrada que vale (`entradaDaProposta`), o saldo em cada faixa
 * do cartão e à vista no PIX, sobre o total ATUAL dos itens.
 *
 * 🔴 MORA AQUI, E NÃO NA ROTA DO IMPRESSO, DE PROPÓSITO: decidir se o cartão é
 * oferecido exige ler a tabela de preço do negócio, e a rota `/orcamento` não
 * pode mencionar a tabela interna nem pelo nome do campo
 * (`impresso-sem-papel.test.ts`). O impresso recebe só "estas são as opções".
 *
 * 🔴 VENDA FECHADA NÃO IMPRIME CARDÁPIO (revisão, 14/09): depois do Ganho
 * (`fechado_em`), o papel mostra só o que foi fechado. No cartão, a faixa
 * combinada, sem as outras e sem a alternativa do PIX; fora do cartão, nenhum
 * bloco — "Entrada de 30% · 3x a 12x" num pedido fechado em PIX com outra
 * entrada contradiria a venda.
 *
 * Leitura com erro devolve `null` (o impresso sai sem o bloco) em vez de
 * inventar 30% sobre um negócio que não foi lido.
 */
export async function opcoesDePagamentoDoNegocio(
  negocioId: string,
  total: number,
): Promise<{ opcoes: OpcoesDePagamento | null; parcelasCombinadas: number | null; fechada: boolean }> {
  const { data, error } = await db()
    .from('toledo_negocios')
    .select('com_nf, tabela_preco, orc_entrada_pct, cartao_parcelas, entrada_valor, fechado_em')
    .eq('id', negocioId)
    .maybeSingle()
  if (error || !data) return { opcoes: null, parcelasCombinadas: null, fechada: false }
  const n = data as {
    com_nf: boolean | null
    tabela_preco: string | null
    orc_entrada_pct: number | string | null
    cartao_parcelas: number | null
    entrada_valor: number | string | null
    fechado_em: string | null
  }
  const fechada = n.fechado_em != null
  if (fechada && n.cartao_parcelas == null) return { opcoes: null, parcelasCombinadas: null, fechada }
  const opcoes = opcoesDePagamento({
    total,
    entradaPct: entradaDaProposta({
      total,
      entradaPctDaProposta: n.orc_entrada_pct,
      cartaoParcelas: n.cartao_parcelas,
      entradaValor: n.entrada_valor,
    }),
    aceitaCartao: cartaoAceitaTabela(tabelaDe(n.com_nf, n.tabela_preco)),
  })
  if (fechada && opcoes) {
    return {
      opcoes: { ...opcoes, cartao: opcoes.cartao.filter((c) => c.parcelas === n.cartao_parcelas), economiaNoPix: null },
      parcelasCombinadas: n.cartao_parcelas,
      fechada,
    }
  }
  return { opcoes, parcelasCombinadas: n.cartao_parcelas, fechada }
}

export async function produtosDoNegocio(negocioId: string): Promise<ProdutoNegocioRow[]> {
  const { data } = await db()
    .from('toledo_negocio_produtos')
    .select('id, produto_id, descricao, acabamento, medidas, quantidade_m, unidade, preco_metro, desconto_pct, preco_cheio, custo_liquido_m, subtotal, eletrostatica_superior, eletrostatica_inferior, maquina, tipo_telha, espessura_mm, cor_interna, cor_externa, produto:produto_id(nome)')
    .eq('negocio_id', negocioId)
    .order('created_at')
  return (
    (data ?? []) as unknown as (Omit<ProdutoNegocioRow, 'produtoNome'> & { produto: { nome: string } | null })[]
  ).map((r) => ({
    id: r.id,
    produto_id: r.produto_id,
    produtoNome: r.produto?.nome ?? null,
    descricao: r.descricao,
    acabamento: r.acabamento ?? null,
    medidas: Array.isArray(r.medidas) ? (r.medidas as MedidaNegocio[]) : [],
    quantidade_m: Number(r.quantidade_m),
    unidade: unidadeDe(r.unidade),
    preco_metro: r.preco_metro != null ? Number(r.preco_metro) : null,
    desconto_pct: Number(r.desconto_pct),
    preco_cheio: r.preco_cheio != null ? Number(r.preco_cheio) : null,
    custo_liquido_m: r.custo_liquido_m != null ? Number(r.custo_liquido_m) : null,
    subtotal: Number(r.subtotal),
    eletrostatica_superior: r.eletrostatica_superior ?? null,
    eletrostatica_inferior: r.eletrostatica_inferior ?? null,
    maquina: r.maquina ?? null,
    espessura_mm: r.espessura_mm != null ? Number(r.espessura_mm) : null,
    cor_interna: r.cor_interna ?? null,
    cor_externa: r.cor_externa ?? null,
    tipo_telha: r.tipo_telha ?? null,
  }))
}


/**
 * Matriz de preço (planilha do Kaique) no formato enxuto que a cascata do
 * orçamento precisa. 437 linhas × poucos campos — vai inteira para o client,
 * que filtra em memória sem round-trip a cada passo da cascata.
 */
export async function matrizPrecoCRM(): Promise<LinhaMatriz[]> {
  const { data } = await db()
    .from('toledo_precos_matriz')
    .select('tipo, maquina, espessura_mm, cor_interna, cor_externa, preco_cheio_base, preco_piso_base')
    .eq('ativo', true)
    .limit(2000)
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    tipo: String(r.tipo),
    maquina: String(r.maquina),
    espessura_mm: r.espessura_mm != null ? Number(r.espessura_mm) : null,
    cor_interna: (r.cor_interna as string | null) ?? null,
    cor_externa: (r.cor_externa as string | null) ?? null,
    preco_cheio_base: Number(r.preco_cheio_base),
    preco_piso_base: r.preco_piso_base != null ? Number(r.preco_piso_base) : null,
  }))
}

/**
 * Cores de PINTURA ELETROSTÁTICA com o preço por face.
 *
 * Separado da matriz de propósito: pré-pintada é uma LINHA de preço (a bobina
 * já vem colorida e o valor está embutido no modelo); eletrostática é um
 * ADICIONAL por face aplicado sobre qualquer cor de chapa. Misturar os dois na
 * mesma consulta faria a cascata oferecer combinação que não existe.
 */
export interface CorEletrostatica {
  nome: string
  preco_m2: number
}

export async function coresEletrostaticasCRM(): Promise<CorEletrostatica[]> {
  const { data } = await db()
    .from('toledo_cores')
    .select('nome, preco_adicional_m2')
    .eq('tipo', 'ELETROSTATICA')
    .eq('ativo', true)
    .order('ordem')
    .order('nome')
  return ((data ?? []) as { nome: string; preco_adicional_m2: number | string | null }[])
    // Sem preço cadastrado a cor não pode ser vendida — cobrar 0 seria pintar de graça.
    .filter((c) => c.preco_adicional_m2 != null && Number(c.preco_adicional_m2) > 0)
    .map((c) => ({ nome: c.nome, preco_m2: Number(c.preco_adicional_m2) }))
}

/**
 * Cores de BOBINA (natural e pré-pintada) com o tipo — a tela precisa saber
 * qual chapa é nua para liberar a eletrostática (domain/eletrostatica).
 *
 * Traz NATURAL e PP juntos de propósito: a pergunta que a regra responde é
 * "esta cor é natural?", e para respondê-la é preciso enxergar as duas famílias.
 */
export async function coresBobinaCRM(): Promise<CorBobina[]> {
  const { data } = await db()
    .from('toledo_cores')
    .select('nome, tipo')
    .in('tipo', ['NATURAL', 'PP'])
    .eq('ativo', true)
    .order('nome')
  return ((data ?? []) as { nome: string; tipo: string }[]).map((c) => ({ nome: c.nome, tipo: c.tipo }))
}
