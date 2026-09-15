// Módulo PEDIDOS — helpers de servidor (guards, catálogo de receitas, preparo
// de itens e inserção completa do pedido). Regra pura vive em src/domain/*;
// aqui é orquestração + acesso a dados via src/lib/data.ts (CONVENTIONS).

import { redirect } from 'next/navigation'
import { auditar, db, exigirPapel, exigirTelaDaRota, fmtData, registrarEventoStatus } from '@/lib/data'
import type { Perfil } from '@/lib/supabase/server'
import { areaItem, comprimentoTotal, motivoDoComprimento, round2, validarComprimento } from '@/domain/area'
import { quantidadeDoItemDoPedido, unidadeDe } from '@/domain/unidade-de-venda'
import { valorItemVenda, validarPrecoPraticado } from '@/domain/precificacao'
import { podeEntrarFilaPCP } from '@/domain/status'
import { validarDesconto, type ContextoAlcada } from '@/domain/alcada'
import { normalizarRemonte, validarRemonte } from '@/domain/remonte'
import type { Decisao, EstouroPreco } from '@/domain/aprovacao-desconto'
import { escolherMaquina, maquinaDoPerfil, type MaquinaCapaz } from '@/domain/kanban'
import {
  ErroReceita,
  type MaterialExplodido,
  type PesoPorFace,
  consumoTeorico,
  explodirReceita,
  type Face,
  type OpcoesItem,
  type Receita,
  type TipoPintura,
} from '@/domain/receita'
import { ErroPeso, pesoItemKg } from '@/domain/peso'
import {
  chaveDaEspessuraNominal,
  composicaoDaTelha,
  consumoDaComposicao,
  type SelecaoTelha,
} from '@/domain/composicao-telha'
import { carregarCatalogo, type CatalogoInsumos } from '@/lib/precificacao-insumos'
import { alocarPedidoEmCarga } from '@/app/painel/logistica/auto'
import type { BadgeVariante } from '@/components/ui'
import type { ItemPayload, PesoProdutoInfo } from '@/app/painel/pedidos/tipos'

// ── Guards (páginas). Actions usam exigirPapel direto e devolvem erro. ──────
// Leitura: pcp, vendedor, financeiro (admin sempre passa). Mutações: pcp, financeiro.

export async function guardLeituraPedidos(): Promise<{ email: string; perfil: Perfil }> {
  try {
    return await exigirTelaDaRota('pcp', 'vendedor', 'financeiro')
  } catch {
    redirect('/sem-acesso')
  }
}

export async function guardMutacaoPedidos(): Promise<{ email: string; perfil: Perfil }> {
  try {
    return await exigirPapel('pcp', 'financeiro')
  } catch {
    redirect('/sem-acesso')
  }
}

/**
 * Quem pode MONTAR ORÇAMENTO. Inclui a vendedora — montar orçamento é o
 * trabalho dela.
 *
 * REGRA (Rodrigo, 30/07/2026): "a vendedora pode mover o lead para VENDIDO, mas
 * só é VENDIDO e vira pedido quando o FINANCEIRO aprova o pagamento."
 *
 * Isto não afrouxa nada: o que ela cria nasce ORÇAMENTO (`liberado_em` null),
 * fica fora da receita, fora do a receber, fora da fila do PCP e fora do
 * caminhão até o financeiro liberar. O portão continua exatamente onde estava —
 * só deixou de estar na frente de quem vende. Antes ela arrastava o card para
 * Ganho e caía em /sem-acesso, com o negócio parado na etapa anterior e sem
 * mensagem nenhuma.
 */
export async function guardCriarOrcamento(): Promise<{ email: string; perfil: Perfil }> {
  try {
    return await exigirPapel('pcp', 'financeiro', 'vendedor')
  } catch {
    redirect('/sem-acesso')
  }
}

// ── Rótulos / badges (m² é a moeda; destaque visual = erro que já aconteceu) ─

export const PAGAMENTO_BADGE: Record<string, { label: string; v: BadgeVariante }> = {
  PENDENTE: { label: 'Pendente', v: 'vermelho' },
  PARCIAL: { label: 'Parcial', v: 'amarelo' },
  PAGO: { label: 'Pago', v: 'verde' },
}

export const ORIGEM_BADGE: Record<string, { label: string; v: BadgeVariante }> = {
  MANUAL: { label: 'Manual', v: 'cinza' },
  CRM: { label: 'CRM', v: 'roxo' },
  IMPORTADO_PDF: { label: 'Importado PDF', v: 'azul' },
}

export const OP_BADGE: Record<string, { label: string; v: BadgeVariante }> = {
  PENDENTE: { label: 'Pendente', v: 'amarelo' },
  EM_PRODUCAO: { label: 'Em produção', v: 'azul' },
  FINALIZADO: { label: 'Finalizado', v: 'verde' },
  CANCELADO: { label: 'Cancelado', v: 'vermelho' },
}

/**
 * Colunas DATE chegam 'YYYY-MM-DD'; `new Date()` ancora em UTC e o fuso da
 * fábrica voltaria um dia. Ancora ao meio-dia -03:00 antes do fmtData
 * (CONVENTIONS #8 — nada de aritmética manual de data).
 */
export function fmtDataSo(d: string | null | undefined): string {
  if (!d) return '—'
  return fmtData(/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T12:00:00-03:00` : d)
}

/** Hoje no fuso da fábrica (YYYY-MM-DD) — vigência de tabela de preço. */
export function diaSP(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
}

/** dd/mm/aaaa (ERP) → YYYY-MM-DD; inválido → null. */
export function dataERPParaISO(d: string | null | undefined): string | null {
  const m = String(d ?? '').trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null
}

// ── Catálogo de receitas (BOM) para peso e gate "receita existe" ────────────

export interface CatalogoReceitas {
  /** produto_id → Receita (domain) */
  receitas: Map<string, Receita>
  /** produto_id → variantes cadastradas (tipo_isolante, espessura_mm) */
  variantesPorProduto: Map<string, { tipo_isolante: string | null; espessura_mm: number | null }[]>
  /** material_id → peso_kg_por_unidade (só os que têm peso) */
  pesos: Map<string, number>
  materiaisFilme: Set<string>
  resolverPintura: (face: Face, cor: string) => string | null
  /** cor (chave normalizada) → kg de aço por metro linear daquela bobina. */
  pesoPorCor: Map<string, number>
}

/** Chave de cor tolerante: MAIÚSCULA sem acento (mesma regra do cadastro). */
function chaveCor(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .trim()
}

export async function carregarCatalogoReceitas(): Promise<CatalogoReceitas> {
  const [rReceitas, rBase, rVariantes, rVarItens, rMateriais, rPintura, rCores] = await Promise.all([
    db().from('toledo_receitas').select('id, produto_id'),
    db().from('toledo_receita_base_itens').select('receita_id, material_id, qtd_por_metro, papel'),
    db().from('toledo_receita_variantes').select('id, receita_id, nome, tipo_isolante, espessura_mm'),
    db().from('toledo_receita_variante_itens').select('variante_id, material_id, qtd_por_metro'),
    db().from('toledo_materiais').select('id, categoria, peso_kg_por_unidade'),
    db().from('toledo_materiais_pintura').select('cor, face, material_id'),
    db().from('toledo_cores').select('nome, peso_kg_por_metro').eq('ativo', true),
  ])

  const basePorReceita = new Map<string, { material_id: string; qtd_por_metro: number; papel: Face | null }[]>()
  for (const b of rBase.data ?? []) {
    const lista = basePorReceita.get(b.receita_id) ?? []
    lista.push({ material_id: b.material_id, qtd_por_metro: Number(b.qtd_por_metro), papel: (b.papel ?? null) as Face | null })
    basePorReceita.set(b.receita_id, lista)
  }

  const itensPorVariante = new Map<string, { material_id: string; qtd_por_metro: number }[]>()
  for (const vi of rVarItens.data ?? []) {
    const lista = itensPorVariante.get(vi.variante_id) ?? []
    lista.push({ material_id: vi.material_id, qtd_por_metro: Number(vi.qtd_por_metro) })
    itensPorVariante.set(vi.variante_id, lista)
  }

  const variantesPorReceita = new Map<
    string,
    { nome: string; tipo_isolante: string | null; espessura_mm: number | null; itens: { material_id: string; qtd_por_metro: number }[] }[]
  >()
  for (const v of rVariantes.data ?? []) {
    const lista = variantesPorReceita.get(v.receita_id) ?? []
    lista.push({
      nome: v.nome,
      tipo_isolante: v.tipo_isolante ?? null,
      espessura_mm: v.espessura_mm != null ? Number(v.espessura_mm) : null,
      itens: itensPorVariante.get(v.id) ?? [],
    })
    variantesPorReceita.set(v.receita_id, lista)
  }

  const receitas = new Map<string, Receita>()
  const variantesPorProduto = new Map<string, { tipo_isolante: string | null; espessura_mm: number | null }[]>()
  for (const r of rReceitas.data ?? []) {
    const variantes = variantesPorReceita.get(r.id) ?? []
    receitas.set(r.produto_id, { produto_id: r.produto_id, base: basePorReceita.get(r.id) ?? [], variantes })
    variantesPorProduto.set(
      r.produto_id,
      variantes.map((v) => ({ tipo_isolante: v.tipo_isolante, espessura_mm: v.espessura_mm })),
    )
  }

  const pesos = new Map<string, number>()
  const materiaisFilme = new Set<string>()
  for (const m of rMateriais.data ?? []) {
    if (m.peso_kg_por_unidade != null) pesos.set(m.id, Number(m.peso_kg_por_unidade))
    if (m.categoria === 'FILME') materiaisFilme.add(m.id)
  }

  const pinturaMap = new Map<string, string>()
  for (const p of rPintura.data ?? []) {
    pinturaMap.set(`${p.face}|${chaveCor(p.cor)}`, p.material_id)
  }

  const pesoPorCor = new Map<string, number>()
  for (const c of (rCores.data ?? []) as { nome: string; peso_kg_por_metro: number | null }[]) {
    if (c.peso_kg_por_metro != null) pesoPorCor.set(chaveCor(c.nome), Number(c.peso_kg_por_metro))
  }

  return {
    receitas,
    variantesPorProduto,
    pesos,
    materiaisFilme,
    resolverPintura: (face, cor) => pinturaMap.get(`${face}|${chaveCor(cor)}`) ?? null,
    pesoPorCor,
  }
}

/**
 * Peso de aço por metro de cada face, a partir das CORES escolhidas no item.
 * A espessura é escolha do pedido (0,40 / 0,50 / 0,65) e pode diferir entre as
 * faces do sanduíche — por isso vem daqui, não da receita do produto.
 */
export function pesoFacesDoItem(
  cat: CatalogoReceitas,
  i: { cor_superior?: string | null; cor_inferior?: string | null; cor?: string | null },
): PesoPorFace {
  const kg = (cor: string | null | undefined) => (cor ? (cat.pesoPorCor.get(chaveCor(cor)) ?? null) : null)
  return {
    FACE_SUPERIOR: kg(i.cor_superior ?? i.cor),
    FACE_INFERIOR: kg(i.cor_inferior),
  }
}

/** Opções do domain a partir das colunas do item. */
export function opcoesDoItem(i: {
  isolante_tipo: string | null
  isolante_espessura_mm: number | null
  pintura_face: string | null
  pintura_cor: string | null
  com_filme: boolean
}): OpcoesItem {
  return {
    isolante:
      i.isolante_tipo && i.isolante_espessura_mm != null
        ? { tipo: i.isolante_tipo, espessura_mm: Number(i.isolante_espessura_mm) }
        : null,
    pintura:
      i.pintura_face && (i.pintura_face === 'ELETROSTATICA' || i.pintura_cor)
        ? { tipo: i.pintura_face as TipoPintura, cor: i.pintura_cor ?? '' }
        : null,
    com_filme: i.com_filme,
  }
}

/** kg/m² de um item via BOM (domain receita+peso) + peso extra fixo do produto. */
export function pesoM2Item(
  cat: CatalogoReceitas,
  produto: { id: string; peso_extra_fixo_kg_m2: number | null },
  opcoes: OpcoesItem,
): { ok: true; kg_por_metro: number } | { ok: false; erro: string } {
  const receita = cat.receitas.get(produto.id)
  if (!receita) return { ok: false, erro: 'Produto sem receita cadastrada' }
  try {
    const explodido = explodirReceita(receita, opcoes, cat.resolverPintura, cat.materiaisFilme)
    const kg = pesoItemKg(1, explodido, cat.pesos)
    return { ok: true, kg_por_metro: round2(kg + Number(produto.peso_extra_fixo_kg_m2 ?? 0)) }
  } catch (e) {
    if (e instanceof ErroReceita) return { ok: false, erro: e.message }
    if (e instanceof ErroPeso) return { ok: false, erro: 'Material da receita sem peso cadastrado' }
    throw e
  }
}

/** Receita cobre o item? (gate "receita existe p/ produto+variante" — PLANO 3.4). */
export function receitaCobreItem(
  cat: CatalogoReceitas,
  produto_id: string,
  isolante: { tipo: string; espessura_mm: number } | null,
): boolean {
  const receita = cat.receitas.get(produto_id)
  if (!receita) return false
  if (!isolante) return true
  return receita.variantes.some(
    (v) => v.tipo_isolante === isolante.tipo && Number(v.espessura_mm) === Number(isolante.espessura_mm),
  )
}

/** Info de peso por produto para o form (peso em tempo real no client). */
export function montarPesoInfo(
  cat: CatalogoReceitas,
  produto: { id: string; peso_extra_fixo_kg_m2: number | null },
): PesoProdutoInfo {
  const semIsolante = pesoM2Item(cat, produto, {})
  const variantes = (cat.variantesPorProduto.get(produto.id) ?? [])
    .filter((v) => v.tipo_isolante && v.espessura_mm != null)
    .map((v) => {
      const r = pesoM2Item(cat, produto, { isolante: { tipo: v.tipo_isolante!, espessura_mm: v.espessura_mm! } })
      return { tipo: v.tipo_isolante!, espessura_mm: v.espessura_mm!, kg_m2: r.ok ? r.kg_por_metro : null }
    })
  return { base_kg_m2: semIsolante.ok ? semIsolante.kg_por_metro : null, variantes }
}

// ── Preparo de itens (validação + área + peso + valor) ──────────────────────

export interface ItemPreparado {
  produto_id: string
  cor: string | null
  cor_superior: string | null
  cor_inferior: string | null
  /** Perfil da telha (TM40/980…) — decide a perfiladeira da OP. */
  maquina: string | null
  acabamento_forro: string | null
  isolante_tipo: string | null
  isolante_espessura_mm: number | null
  pintura_face: string | null
  pintura_cor: string | null
  /**
   * Pintura eletrostática por face. Fica FORA da explosão de receita de
   * propósito: ela não troca a bobina nem muda o peso — é tinta aplicada sobre
   * a chapa. Serve pra atravessar do orçamento até a folha de produção.
   */
  eletrostatica_superior: string | null
  eletrostatica_inferior: string | null
  com_filme: boolean
  observacoes: string | null
  preco_m2: number | null
  desconto_pct: number
  area_m2: number
  peso_kg: number
  valor: number
  complementos: unknown[]
  medidas: {
    quantidade: number
    comprimento_m: number
    largura_especial_cm: number | null
    pingadeira: boolean
    pingadeira_tamanho_cm: number | null
    ordem: number
    remonte: boolean
    remonte_posicao: 'SUPERIOR' | 'INFERIOR' | null
    remonte_tamanho_cm: number | null
    remonte_pingadeira: boolean
  }[]
}

export type ResultadoPreparo =
  | {
      ok: true
      itens: ItemPreparado[]
      avisos: string[]
      /**
       * Descontos que furaram alçada ou piso. NÃO impedem salvar: viram pedido
       * de aprovação no orçamento (domain/aprovacao-desconto). Lista vazia =
       * orçamento limpo.
       */
      estouros: EstouroPreco[]
    }
  | { ok: false; erro: string }

interface ProdutoLinha {
  id: string
  nome: string
  tipo: string
  largura_util_m: number
  comprimento_max_m: number
  peso_extra_fixo_kg_m2: number | null
  unidade_venda: string | null
}

/** Preço vigente da tabela por produto (hoje em SP). */
async function precosVigentes(produtoIds: string[]): Promise<Map<string, number>> {
  const mapa = new Map<string, number>()
  if (produtoIds.length === 0) return mapa
  const hoje = diaSP()
  const { data } = await db()
    .from('toledo_tabela_preco')
    .select('produto_id, preco_m2, vigencia_inicio, vigencia_fim')
    .in('produto_id', produtoIds)
    .lte('vigencia_inicio', hoje)
    .order('vigencia_inicio', { ascending: false })
  for (const p of data ?? []) {
    if (p.vigencia_fim != null && String(p.vigencia_fim) < hoje) continue
    if (!mapa.has(p.produto_id)) mapa.set(p.produto_id, Number(p.preco_m2)) // mais recente vence
  }
  return mapa
}

/**
 * Valida e calcula os itens do pedido: área (domain/area), peso (domain/peso
 * + receita), preço (payload ou tabela vigente) e limites de comprimento.
 * Receita/peso ausente NÃO bloqueia a criação (vira aviso) — o gate duro é na
 * entrada do PCP (podeEntrarFilaPCP).
 */
export async function prepararItens(
  itensPayload: ItemPayload[],
  complementosPrimeiroItem: unknown[] = [],
  alcada: ContextoAlcada = { alcada_pct: null, eh_admin: true },
  /**
   * PISO por produto, R$/metro — vem do ORÇAMENTO (toledo_negocio_produtos.
   * preco_piso, calculado pela matriz na faixa de metragem).
   *
   * ⚠️ Lido do BANCO por quem chama, nunca do payload: aceitar o piso pela tela
   * seria deixar o vendedor escolher o próprio mínimo. Produto fora do mapa não
   * tem piso conhecido e passa — quem segura esse caso é a alçada de desconto.
   */
  pisoPorProduto: Map<string, number> = new Map(),
): Promise<ResultadoPreparo> {
  if (!Array.isArray(itensPayload) || itensPayload.length === 0) {
    return { ok: false, erro: 'Adicione ao menos um item ao pedido.' }
  }

  const produtoIds = [...new Set(itensPayload.map((i) => i.produto_id).filter(Boolean))]
  if (produtoIds.length === 0) return { ok: false, erro: 'Escolha o produto de cada item.' }

  /** Furos de alçada/piso deste orçamento — viram pedido de aprovação. */
  const estouros: EstouroPreco[] = []

  const [{ data: produtosData }, precos, cat] = await Promise.all([
    db()
      .from('toledo_produtos')
      .select('id, nome, tipo, largura_util_m, comprimento_max_m, peso_extra_fixo_kg_m2, unidade_venda')
      .in('id', produtoIds),
    precosVigentes(produtoIds),
    carregarCatalogoReceitas(),
  ])
  const produtos = new Map<string, ProdutoLinha>()
  for (const p of (produtosData ?? []) as ProdutoLinha[]) produtos.set(p.id, p)

  const avisos: string[] = []
  const preparados: ItemPreparado[] = []

  for (let n = 0; n < itensPayload.length; n++) {
    const item = itensPayload[n]
    const rotulo = `Item ${n + 1}`
    const produto = item.produto_id ? produtos.get(item.produto_id) : undefined
    if (!produto) return { ok: false, erro: `${rotulo}: escolha o produto.` }
    // PEÇA POR UNIDADE (parafuso, cumieira — 15/09/2026) entra pelo orçamento do
    // negócio, que sabe quantidade e preço de peça. Esta tela só sabe medida: aqui
    // a peça viraria "N × comprimento" e chegaria à fábrica como telha.
    if (unidadeDe(produto.unidade_venda) === 'UN') {
      return { ok: false, erro: `${rotulo} (${produto.nome}): peça vendida por unidade entra pelo orçamento do negócio, no CRM.` }
    }
    if (!Array.isArray(item.medidas) || item.medidas.length === 0) {
      return { ok: false, erro: `${rotulo} (${produto.nome}): adicione ao menos uma medida.` }
    }

    for (let m = 0; m < item.medidas.length; m++) {
      const md = item.medidas[m]
      if (!Number.isFinite(md.quantidade) || md.quantidade <= 0 || !Number.isInteger(md.quantidade)) {
        return { ok: false, erro: `${rotulo}, medida ${m + 1}: quantidade de telhas inválida.` }
      }
      if (!Number.isFinite(md.comprimento_m) || md.comprimento_m <= 0) {
        return { ok: false, erro: `${rotulo}, medida ${m + 1}: comprimento inválido.` }
      }
      // Frota ainda não cadastrada na Fase 1 (toledo_veiculos é Fase 3) → só limite do produto.
      const v = validarComprimento(md.comprimento_m, {
        comprimento_max_produto_m: Number(produto.comprimento_max_m),
        maior_carroceria_ativa_m: null,
      })
      if (!v.ok) {
        // A frase vem do domínio: teto da casa, limite do produto e frota têm
        // razões diferentes, e dizer sempre "máximo do produto" mandava a
        // vendedora conferir o cadastro quando o que barrou foram os 10 m da
        // fábrica.
        return { ok: false, erro: `${rotulo} (${produto.nome}), medida ${m + 1}: ${motivoDoComprimento(v)}` }
      }
    }

    // REMONTE: peça de desenho. Marcado sem a ponta (superior/inferior) o
    // orçamento nem salva — o PCP receberia uma telha que ninguém sabe fazer.
    for (let m = 0; m < item.medidas.length; m++) {
      const vr = validarRemonte(item.medidas[m])
      if (!vr.ok) return { ok: false, erro: `${rotulo} (${produto.nome}), medida ${m + 1}: ${vr.erro}` }
    }

    // A pingadeira atravessa até a conta: é chapa a mais que sai da bobina, logo
    // metro vendido e metro consumido (domain/area.comprimentoEfetivoM).
    const medidasParaCalculo = item.medidas.map((md) => ({
      quantidade: md.quantidade,
      comprimento_m: md.comprimento_m,
      largura_especial_cm: md.largura_especial_cm,
      pingadeira: md.pingadeira,
      pingadeira_tamanho_cm: md.pingadeira_tamanho_cm ?? null,
      // Remonte também é chapa da bobina e SOMA (Rodrigo, 04/08/2026).
      remonte: md.remonte ?? false,
      remonte_posicao: md.remonte_posicao ?? null,
      remonte_tamanho_cm: md.remonte_tamanho_cm ?? null,
    }))
    const area = areaItem(medidasParaCalculo, Number(produto.largura_util_m))

    const opcoes = opcoesDoItem({
      isolante_tipo: item.isolante_tipo,
      isolante_espessura_mm: item.isolante_espessura_mm,
      pintura_face: item.pintura_face,
      pintura_cor: item.pintura_cor,
      com_filme: item.com_filme,
    })
    const peso = pesoM2Item(cat, produto, opcoes)
    if (!peso.ok) avisos.push(`${rotulo} (${produto.nome}): peso não calculado — ${peso.erro}.`)

    // A telha é VENDIDA por METRO LINEAR (planilha "PRECIFICACAO_METRO"); a área
    // continua sendo calculada acima, mas serve à PRODUÇÃO (receita, consumo, peso).
    // Antes o valor era area × preço — isso subfaturava todo pedido.
    const metros = comprimentoTotal(medidasParaCalculo)
    const preco = item.preco_m2 ?? precos.get(produto.id) ?? null
    // ITEM SEM PREÇO NÃO VIRA PEDIDO. Antes isto era só um aviso e o pedido
    // nascia com valor 0 — e pedido de valor zero fica PRESO PRA SEMPRE:
    // `statusPagamento` exige total > 0, então ele nunca fica PAGO por mais que
    // o cliente pague, some do financeiro e não fecha (caso real do 10007:
    // R$ 2.000 recebidos, status PENDENTE). Barrar aqui, na conversão, é o
    // único lugar onde o erro ainda é barato de corrigir.
    if (preco == null) {
      return {
        ok: false,
        erro: `${rotulo} (${produto.nome}): sem preço definido. Preencha o preço por metro no orçamento antes de gerar o pedido — pedido com valor zero não fecha no financeiro.`,
      }
    }
    // Alçada de desconto (domain/alcada): teto por vendedora. Antes o desconto só
    // era grampeado em 0–100 — 90% passava com alçada de 5%.
    // Estourar a alçada NÃO barra mais o orçamento: vira pedido de aprovação
    // (Rodrigo, 31/07/2026). O bloqueio duro empurrava a negociação pra fora do
    // sistema — combinava-se por WhatsApp e digitava o valor "aprovado" como se
    // fosse normal, justamente no caso em que o registro importa.
    const vd = validarDesconto(item.desconto_pct, alcada)
    const desconto = vd.desconto_pct
    if (!vd.ok) {
      estouros.push({
        item: produto.nome,
        tipo: 'ALCADA',
        desconto_pct: desconto,
        teto_pct: vd.teto_pct,
      })
    }

    // TRAVA DO MÍNIMO também aqui (Rodrigo, 31/07: "não deixar o vendedor
    // avançar abaixo do mínimo, de acordo com cada tabela de quantidade").
    // O orçamento do CRM já barrava, mas o pedido não: bastava confirmar a
    // venda e baixar o preço na tela seguinte pra furar o piso inteiro.
    const piso = pisoPorProduto.get(produto.id) ?? null
    const praticado = preco * (1 - desconto / 100)
    const vp = validarPrecoPraticado(praticado, piso)
    if (!vp.ok) {
      // Valor NEGATIVO/inválido continua sendo erro duro — não existe aprovar
      // "menos que zero"; é dado quebrado, não decisão comercial.
      if (piso == null) return { ok: false, erro: `${rotulo} (${produto.nome}): ${vp.motivo}` }
      estouros.push({
        item: produto.nome,
        tipo: 'PISO',
        desconto_pct: desconto,
        preco_praticado: round2(praticado),
        piso,
      })
    }

    const valor = valorItemVenda(metros, preco, desconto)

    preparados.push({
      produto_id: produto.id,
      cor: item.cor,
      cor_superior: item.cor_superior ?? null,
      cor_inferior: item.cor_inferior ?? null,
      maquina: item.maquina ?? null,
      acabamento_forro: item.acabamento_forro ?? null,
      isolante_tipo: item.isolante_tipo,
      isolante_espessura_mm: item.isolante_espessura_mm,
      pintura_face: item.pintura_face,
      pintura_cor: item.pintura_cor,
      // Atravessa até a folha de produção: era COBRADA no orçamento e sumia ao
      // virar pedido, então a fábrica recebia a ordem sem saber que é pintada.
      eletrostatica_superior: item.eletrostatica_superior ?? null,
      eletrostatica_inferior: item.eletrostatica_inferior ?? null,
      com_filme: item.com_filme,
      observacoes: item.observacoes,
      preco_m2: preco,
      desconto_pct: desconto,
      area_m2: area,
      peso_kg: peso.ok ? round2(peso.kg_por_metro * metros) : 0,
      valor,
      complementos: n === 0 ? complementosPrimeiroItem : [],
      medidas: item.medidas.map((md, i) => ({
        quantidade: md.quantidade,
        comprimento_m: md.comprimento_m,
        largura_especial_cm: md.largura_especial_cm,
        pingadeira: md.pingadeira,
        pingadeira_tamanho_cm: md.pingadeira_tamanho_cm ?? null,
        ordem: i,
        // Remonte NÃO entra na conta (só na folha do PCP) — por isso aparece
        // aqui, na hora de gravar, e não em `medidasParaCalculo`.
        ...normalizarRemonte(md),
      })),
    })
  }

  return { ok: true, itens: preparados, avisos, estouros }
}

// ── Inserção completa (pedido + itens + medidas + evento + auditoria) ───────

export interface DadosPedido {
  numero?: number | null
  cliente_id: string | null
  endereco_entrega_id: string | null
  cliente_retira: boolean
  vendedor_id: string | null
  origem: 'MANUAL' | 'IMPORTADO_PDF' | 'CRM'
  valor_frete: number
  previsao_entrega: string | null
  /** Prazo prometido pelo comercial. O PCP enxerga e é alertado se estourar. */
  data_maxima_entrega?: string | null
  vendido_em?: string | null
  observacoes: string | null
}

export async function inserirPedidoCompleto(args: {
  perfil: Perfil
  pedido: DadosPedido
  itens: ItemPreparado[]
  /** Furos de alçada/piso → estado de aprovação do orçamento (domain). */
  aprovacao?: Decisao
}): Promise<{ ok: true; id: string; numero: number } | { ok: false; erro: string }> {
  const { perfil, pedido, itens, aprovacao } = args
  const valor_produtos = round2(itens.reduce((a, i) => a + i.valor, 0))
  const valor_frete = round2(Math.max(pedido.valor_frete, 0))

  const linhaPedido: Record<string, unknown> = {
    cliente_id: pedido.cliente_id,
    endereco_entrega_id: pedido.endereco_entrega_id,
    cliente_retira: pedido.cliente_retira,
    vendedor_id: pedido.vendedor_id,
    origem: pedido.origem,
    valor_produtos,
    valor_frete,
    valor_total: round2(valor_produtos + valor_frete),
    previsao_entrega: pedido.previsao_entrega,
    data_maxima_entrega: pedido.data_maxima_entrega ?? null,
    vendido_em: pedido.vendido_em ?? null,
    observacoes: pedido.observacoes,
  }

  // APROVAÇÃO DE DESCONTO — só grava quando houve furo. NAO_REQUER é o default
  // da coluna, então orçamento limpo não escreve nada e continua idêntico ao
  // que o sistema fazia antes desta feature.
  if (aprovacao && aprovacao.estado !== 'NAO_REQUER') {
    const agora = new Date().toISOString()
    linhaPedido.desconto_aprovacao = aprovacao.estado
    linhaPedido.desconto_solicitado_pct = aprovacao.desconto_pct
    linhaPedido.desconto_teto_pct = aprovacao.teto_pct
    linhaPedido.desconto_solicitado_em = agora
    linhaPedido.desconto_solicitado_por = pedido.vendedor_id ?? perfil.user_id
    linhaPedido.desconto_decisao_obs = aprovacao.motivo
    if (aprovacao.estado === 'APROVADO') {
      // Quem tem alçada aprova no ato — e fica registrado que foi ele.
      linhaPedido.desconto_decidido_em = agora
      linhaPedido.desconto_decidido_por = perfil.user_id
    }
  }

  if (pedido.numero != null) linhaPedido.numero = pedido.numero

  let inserted = await db().from('toledo_pedidos').insert(linhaPedido).select('id, numero').maybeSingle()
  if (inserted.error && pedido.numero != null) {
    // Número do ERP já usado → cai para a sequência própria (registrado na auditoria)
    delete linhaPedido.numero
    inserted = await db().from('toledo_pedidos').insert(linhaPedido).select('id, numero').maybeSingle()
  }
  if (inserted.error || !inserted.data) {
    return { ok: false, erro: `Erro ao gravar o pedido: ${inserted.error?.message ?? 'sem retorno'}` }
  }
  const pedidoId = inserted.data.id as string
  const numero = Number(inserted.data.numero)

  const { data: itensIns, error: eItens } = await db()
    .from('toledo_itens_pedido')
    .insert(
      itens.map((i) => ({
        pedido_id: pedidoId,
        produto_id: i.produto_id,
        cor: i.cor,
        cor_superior: i.cor_superior,
        cor_inferior: i.cor_inferior,
        // Perfil vendido (migration 049). Pedido manual e importação de PDF
        // nasciam sem ele — a porta pela qual o bug do perfil errado voltaria.
        maquina: i.maquina ?? null,
        acabamento_forro: i.acabamento_forro,
        isolante_tipo: i.isolante_tipo,
        isolante_espessura_mm: i.isolante_espessura_mm,
        pintura_face: i.pintura_face,
        pintura_cor: i.pintura_cor,
        eletrostatica_superior: i.eletrostatica_superior ?? null,
        eletrostatica_inferior: i.eletrostatica_inferior ?? null,
        com_filme: i.com_filme,
        complementos: i.complementos,
        observacoes: i.observacoes,
        preco_m2: i.preco_m2,
        desconto_pct: i.desconto_pct,
        area_m2: i.area_m2,
        peso_kg: i.peso_kg,
        // 🔴 `custo_liquido_m`/`custo_bruto_m` FICAM NULOS AQUI DE PROPÓSITO.
        //
        // Este insert serve os dois `DadosPedido.origem` que passam por
        // `prepararItens`: MANUAL (item digitado na tela, sem produto de
        // `toledo_negocio_produtos` por trás) e IMPORTADO_PDF (papel do ERP
        // antigo, sem orçamento digital nenhum). Nos dois, não existe uma linha
        // de orçamento com custo congelado para copiar — e o produto pode se
        // repetir em mais de uma linha do mesmo negócio com cor/isolante
        // diferentes, então casar por `produto_id` (como `pisosDoOrcamento` faz
        // para o piso) arriscaria gravar o custo de uma variante errada.
        //
        // Quem tem orçamento de onde copiar é o caminho do CRM — o custo
        // atravessa em `crm/sincronizar-orcamento.ts`, não aqui. `null` é
        // honesto: cai no custo de HOJE como estimativa, marcada `confiavel:
        // false` por `domain/custo-historico.ts` — nunca em silêncio.
        custo_liquido_m: null,
        custo_bruto_m: null,
      })),
    )
    .select('id')
  if (eItens || !itensIns || itensIns.length !== itens.length) {
    await db().from('toledo_pedidos').delete().eq('id', pedidoId) // rollback app-level (cascade)
    return { ok: false, erro: `Erro ao gravar os itens: ${eItens?.message ?? 'retorno incompleto'}` }
  }

  const medidas = itens.flatMap((item, idx) =>
    item.medidas.map((md) => ({
      item_id: itensIns[idx].id as string,
      quantidade: md.quantidade,
      comprimento_m: md.comprimento_m,
      largura_especial_cm: md.largura_especial_cm,
      pingadeira: md.pingadeira,
      pingadeira_tamanho_cm: md.pingadeira_tamanho_cm,
      ordem: md.ordem,
      remonte: md.remonte,
      remonte_posicao: md.remonte_posicao,
      remonte_tamanho_cm: md.remonte_tamanho_cm,
      remonte_pingadeira: md.remonte_pingadeira,
    })),
  )
  if (medidas.length > 0) {
    const { error: eMed } = await db().from('toledo_medidas').insert(medidas)
    if (eMed) {
      await db().from('toledo_pedidos').delete().eq('id', pedidoId)
      return { ok: false, erro: `Erro ao gravar as medidas: ${eMed.message}` }
    }
  }

  await registrarEventoStatus({
    entidade: 'pedido',
    entidade_id: pedidoId,
    de: null,
    para: 'CRIADO',
    usuario_id: perfil.user_id,
  })
  await auditar({
    usuario_id: perfil.user_id,
    acao: 'pedido.criar',
    entidade: 'toledo_pedidos',
    entidade_id: pedidoId,
    depois: {
      numero,
      origem: pedido.origem,
      numero_erp_solicitado: pedido.numero ?? null,
      itens: itens.length,
      area_m2: round2(itens.reduce((a, i) => a + i.area_m2, 0)),
      valor_total: round2(valor_produtos + valor_frete),
    },
  })

  return { ok: true, id: pedidoId, numero }
}

// ── Gerar OPs (extraído de enviarParaProducao p/ reuso automático) ──────────
export type ResultadoOP =
  /** `semProducao`: pedido só de peças de revenda — liberado direto para a expedição, sem OP. */
  | { ok: true; opIds: string[]; overrideUsado: boolean; semProducao?: boolean }
  | { ok: false; motivo: string; permiteOverride: boolean; jaExiste?: boolean; tipo: 'gate' | 'erro' }

interface ItemParaConsumo {
  produto_id: string
  /** 'UN' = peça (cumieira): consumo por PEÇA, e só pela receita. */
  unidade?: string | null
  cor: string | null
  cor_superior: string | null
  cor_inferior: string | null
  maquina?: string | null
  isolante_tipo: string | null
  isolante_espessura_mm: number | null
  pintura_face: string | null
  pintura_cor: string | null
  com_filme: boolean
}

interface ProdutoParaComposicao {
  matriz_tipo: string | null
  matriz_maquina: string | null
}

/**
 * CONSUMO DE 1 METRO DO ITEM — pela RECEITA (BOM) quando ela existe; quando não
 * existe, pela COMPOSIÇÃO do produto (mesma fonte que já calcula o preço e o
 * peso — `domain/composicao-telha`).
 *
 * A receita da Termoforro prova que as duas descrevem a MESMA telha: base
 * (cola + 2× bobina, uma por face) mais a variante do EPS por espessura — é
 * exatamente o que `composicaoDaTelha` monta a partir dos insumos cadastrados.
 * Por isso um produto SEM receita deixa de travar a produção inteira: o
 * consumo sai por onde der, e só falha (ver `consumoDaComposicao`) quando NEM
 * a composição resolve — bobina sem a ponte `material_id` da migration 050
 * (Grafite, Amadeirado hoje).
 *
 * Usada nos DOIS lugares que precisam da mesma resposta: o gate
 * (`podeEntrarFilaPCP`, via `receita_existe`) e o cálculo real do
 * `consumo_calculado` da OP — de propósito a MESMA função, para o gate nunca
 * deixar passar um item que o cálculo depois não consegue fechar.
 */
function consumoUnitarioDoItem(
  cat: CatalogoReceitas,
  catInsumos: CatalogoInsumos | null,
  produto: ProdutoParaComposicao | undefined,
  item: ItemParaConsumo,
): { ok: true; explodido: MaterialExplodido[] } | { ok: false; motivo: string } {
  const receita = cat.receitas.get(item.produto_id)
  // 🔴 PEÇA SÓ CONSOME PELA RECEITA (cumieira, 15/09/2026). A composição da telha
  // de referência dá o consumo de 1 METRO de Telha Simples — usá-la por peça
  // seria baixar do estoque um consumo que ninguém mediu. Sem receita, o gate
  // trava (com override do PCP) e diz o que falta.
  if (!receita && unidadeDe(item.unidade) === 'UN') {
    return { ok: false, motivo: 'Peça sem receita: cadastre o consumo por peça em Cadastros › Receitas.' }
  }
  if (receita) {
    try {
      // 🔴 PEÇA NÃO HERDA O PESO DA BOBINA POR METRO. `explodirReceita` troca a
      // quantidade de cada item de face pelo kg/m da cor escolhida — certo para
      // telha, errado para cumieira, cuja receita já é POR PEÇA (revisão, 15/09).
      const pesoFaces = unidadeDe(item.unidade) === 'UN' ? { FACE_SUPERIOR: null, FACE_INFERIOR: null } : pesoFacesDoItem(cat, item)
      const explodido = explodirReceita(receita, opcoesDoItem(item), cat.resolverPintura, cat.materiaisFilme, pesoFaces)
      return { ok: true, explodido }
    } catch (e) {
      return { ok: false, motivo: e instanceof Error ? e.message : 'Erro ao explodir a receita.' }
    }
  }

  // SEM RECEITA: deriva da composição. Sem catálogo de insumos carregado (nenhum
  // item do pedido precisava dele) ou sem o tipo reconhecido, não tem como.
  if (!catInsumos || !produto?.matriz_tipo) {
    return { ok: false, motivo: 'Produto sem receita cadastrada e sem tipo de composição reconhecido.' }
  }
  const sel: SelecaoTelha = {
    tipo: produto.matriz_tipo,
    // Perfil vendido manda; sem ele (item livre), cai no perfil padrão do produto.
    maquina: item.maquina ?? produto.matriz_maquina ?? '',
    // O item grava a espessura NOMINAL (30/50); a composição indexa pela chave
    // real do insumo (28/48) — mesma tradução que o orçamento já faz.
    espessura: chaveDaEspessuraNominal(item.isolante_espessura_mm),
    cor_unica: item.cor,
    // "Superior"/"inferior" (receita, DB) = "externa"/"interna" (composição) —
    // ver crm/sincronizar-orcamento.ts: cor_superior nasce de cor_externa.
    cor_interna: item.cor_inferior,
    cor_externa: item.cor_superior ?? item.cor,
  }
  const r = composicaoDaTelha(sel, { insumos: catInsumos.insumos, pinturas: catInsumos.pinturas, adicionalLimpeza: catInsumos.margens.adicional_limpeza })
  if (!r.ok) return { ok: false, motivo: `Composição incompleta: ${r.faltando.join(', ')}` }
  const consumo = consumoDaComposicao(r.custo)
  if (!consumo.ok) return { ok: false, motivo: `Sem material de estoque cadastrado para: ${consumo.faltando.join(', ')}` }
  return { ok: true, explodido: consumo.consumo }
}

/**
 * Cria as ordens de produção de um pedido (uma por grupo de tipo de produto —
 * PLANO 3.2), com gate podeEntrarFilaPCP (pagamento PAGO + receita existe) e
 * consumo teórico. ATÔMICO/idempotente via claim `producao_gerada_em`: só UM
 * caller gera, mesmo em corrida (double-submit / auto+manual). Em falha no meio,
 * faz ROLLBACK (apaga as OPs e libera o claim) para permitir retry. `tipo`
 * distingue bloqueio de gate (receita/pagamento) de erro de execução (DB).
 * Usado pelo botão manual (com override) E pelo disparo AUTOMÁTICO no pagamento.
 */
export async function gerarOrdensProducao(
  pedidoId: string,
  perfil: Perfil,
  opts: { override?: boolean; motivoOverride?: string } = {},
): Promise<ResultadoOP> {
  const { data: pedido } = await db().from('toledo_pedidos').select('id, numero, status_pagamento, producao_gerada_em, liberado_em').eq('id', pedidoId).maybeSingle()
  if (!pedido) return { ok: false, motivo: 'Pedido não encontrado.', permiteOverride: false, tipo: 'gate' }
  if (pedido.producao_gerada_em) return { ok: false, motivo: 'Pedido já foi enviado para produção.', permiteOverride: false, jaExiste: true, tipo: 'gate' }

  // ⚠️ TRÊS CAMPOS QUE FALTAVAM AQUI, e cada um custava dinheiro em silêncio:
  //
  //   `maquina`  — o perfil vendido. Sem ele, a correção da migration 049 virava
  //     código morto: o cast devolvia `undefined`, a chave de agrupamento ficava
  //     `${tipo}||` e a OP caía sempre no `escolherMaquina(tipo)` antigo. A telha
  //     vendida em TM40/980 ia para o TM25/1020 do mesmo jeito.
  //
  //   `cor_superior`/`cor_inferior` — `pesoFacesDoItem` lê os dois. Só `cor`
  //     chegava, então a face de baixo do sanduíche era consumida pelo peso
  //     PADRÃO da receita em vez do peso da bobina escolhida.
  //
  //   pingadeira e remonte nas medidas — `comprimentoEfetivoM` usa os cinco
  //     campos. Sem eles, `Boolean(undefined)` é false: cobrava-se 8,25 m e
  //     dava-se baixa de 8,00 m. O estoque de aço ficava otimista para sempre.
  //
  // Lição: campo que o código lê e a query não traz não dá erro — dá zero.
  const { data: itensData } = await db()
    .from('toledo_itens_pedido')
    .select(
      `id, produto_id, cor, cor_superior, cor_inferior, maquina, isolante_tipo, isolante_espessura_mm,
       pintura_face, pintura_cor, com_filme, area_m2, unidade, quantidade_un,
       medidas:toledo_medidas(quantidade, comprimento_m, pingadeira, pingadeira_tamanho_cm, remonte, remonte_posicao, remonte_tamanho_cm)`,
    )
    .eq('pedido_id', pedidoId)
    .order('id')
  const todosOsItens = itensData ?? []
  if (todosOsItens.length === 0) return { ok: false, motivo: 'Pedido sem itens — nada para produzir.', permiteOverride: false, tipo: 'gate' }

  // `matriz_tipo`/`matriz_maquina` só importam para quem caiu em `semReceita`
  // (a composição precisa do tipo da telha), mas o mapa serve o agrupamento por
  // máquina logo abaixo também — por isso busca sempre os produtos do pedido.
  const produtoIds = [...new Set(todosOsItens.map((i) => i.produto_id))]
  const { data: produtosData } = await db().from('toledo_produtos').select('id, tipo, matriz_tipo, matriz_maquina, material_revenda_id').in('id', produtoIds)
  const produtos = new Map(
    (produtosData ?? []).map((p) => [p.id as string, p as { id: string; tipo: string; matriz_tipo: string | null; matriz_maquina: string | null; material_revenda_id: string | null }]),
  )
  const tipoPorProduto = new Map([...produtos.entries()].map(([id, p]) => [id, p.tipo]))

  // 🔴 PEÇA DE REVENDA NÃO VAI PARA A FÁBRICA (parafuso, 15/09/2026). Ela sai
  // pronta do estoque na expedição (`baixarPecasDeRevenda`). Na OP, viraria uma
  // ordem que ninguém produz — e travaria o gate por falta de receita.
  const itens = todosOsItens.filter((i) => !produtos.get(i.produto_id)?.material_revenda_id)

  // 🔴 PEDIDO SÓ DE PARAFUSO: nada a fabricar, mas o pedido tem que ANDAR. Sem
  // OP, a logística nunca o via pronto — não subia em carga, não entrava na fila
  // de retirada, e o estoque dos parafusos nunca baixava (revisão, 15/09/2026).
  // Passa pelo mesmo portão de pagamento/liberação; só a receita não se aplica.
  if (itens.length === 0) {
    const gateRevenda = podeEntrarFilaPCP({
      status_pagamento: pedido.status_pagamento as 'PENDENTE' | 'PARCIAL' | 'PAGO',
      receita_existe: true,
      liberado: pedido.liberado_em != null,
    })
    if (!gateRevenda.ok) {
      if (!gateRevenda.permite_override) return { ok: false, motivo: gateRevenda.motivo, permiteOverride: false, tipo: 'gate' }
      if (!opts.override || !opts.motivoOverride) return { ok: false, motivo: gateRevenda.motivo, permiteOverride: true, tipo: 'gate' }
    }
    const agora = new Date().toISOString()
    const { data: claimRevenda } = await db()
      .from('toledo_pedidos')
      .update({ producao_gerada_em: agora, sem_producao: true })
      .eq('id', pedidoId)
      .is('producao_gerada_em', null)
      .select('id')
    if (!claimRevenda || claimRevenda.length === 0) {
      return { ok: false, motivo: 'Pedido já foi enviado para produção.', permiteOverride: false, jaExiste: true, tipo: 'gate' }
    }
    if (pedido.liberado_em == null) {
      await db().from('toledo_pedidos').update({ liberado_em: agora, liberado_por: perfil.user_id }).eq('id', pedidoId).is('liberado_em', null)
    }
    await auditar({
      usuario_id: perfil.user_id,
      acao: 'pedido.sem_producao',
      entidade: 'toledo_pedidos',
      entidade_id: pedidoId,
      depois: { numero: pedido.numero, motivo: 'só peças de revenda', override: !gateRevenda.ok, motivo_override: opts.motivoOverride || null },
    })
    // Entrega vai para a carga automática já; retirada entra na fila de retirada
    // pela mesma regra de "pronto" (domain/carga.comPedidosSemProducao).
    await alocarPedidoEmCarga(pedidoId)
    return { ok: true, opIds: [], overrideUsado: !gateRevenda.ok, semProducao: true }
  }

  const cat = await carregarCatalogoReceitas()
  const semReceita = itens.filter(
    (i) => !receitaCobreItem(cat, i.produto_id, i.isolante_tipo && i.isolante_espessura_mm != null ? { tipo: i.isolante_tipo, espessura_mm: Number(i.isolante_espessura_mm) } : null),
  )

  // Sem receita não trava mais sozinho: tenta a COMPOSIÇÃO antes (mesma fonte
  // que já calcula preço e peso). Só busca o catálogo de insumos quando precisa
  // — pedido 100% coberto por receita (o caso comum hoje) não paga essa consulta.
  const catInsumos = semReceita.length > 0 ? await carregarCatalogo() : null
  const semConsumo = semReceita.filter((i) => !consumoUnitarioDoItem(cat, catInsumos, produtos.get(i.produto_id), i).ok)

  const gate = podeEntrarFilaPCP({
    status_pagamento: pedido.status_pagamento as 'PENDENTE' | 'PARCIAL' | 'PAGO',
    receita_existe: semConsumo.length === 0,
    liberado: pedido.liberado_em != null, // gate da liberação financeira (mapa mental 1.2)
  })
  if (!gate.ok) {
    // Cumieira sem receita: a frase genérica não diz o que fazer. Diz aqui.
    const pecaSemReceita = semConsumo.some((i) => unidadeDe((i as { unidade?: string | null }).unidade) === 'UN')
    if (pecaSemReceita && semConsumo.length > 0 && !gate.permite_override) {
      return { ok: false, motivo: 'Peça vendida por unidade (cumieira) sem receita: cadastre o consumo por peça em Cadastros › Receitas.', permiteOverride: false, tipo: 'gate' }
    }
    if (!gate.permite_override) return { ok: false, motivo: gate.motivo, permiteOverride: false, tipo: 'gate' }
    if (!opts.override || !opts.motivoOverride) return { ok: false, motivo: gate.motivo, permiteOverride: true, tipo: 'gate' }
  }

  // CLAIM ATÔMICO: só quem sair de producao_gerada_em NULL → agora é que gera
  // (fecha a corrida de OP duplicada em double-submit / auto+manual concorrentes).
  const { data: claim } = await db()
    .from('toledo_pedidos')
    .update({ producao_gerada_em: new Date().toISOString() })
    .eq('id', pedidoId)
    .is('producao_gerada_em', null)
    .select('id')
  if (!claim || claim.length === 0) return { ok: false, motivo: 'Pedido já foi enviado para produção.', permiteOverride: false, jaExiste: true, tipo: 'gate' }

  // ENTROU EM PRODUÇÃO ⇒ É PEDIDO. Quando o PCP força o override sobre o gate
  // da liberação, o registro passava a ser fabricado continuando ORÇAMENTO:
  // ficava pra sempre fora da aba Pedidos, o financeiro seguia cobrando "libere
  // isso" de algo já na máquina, a folha saía carimbada NÃO LIBERADO PARA
  // PRODUÇÃO e — o pior — `liberado_por` ficava NULL, justo o campo que o
  // Rodrigo pediu pra saber quem autorizou. Quem forçou assina.
  if (pedido.liberado_em == null) {
    await db()
      .from('toledo_pedidos')
      .update({ liberado_em: new Date().toISOString(), liberado_por: perfil.user_id })
      .eq('id', pedidoId)
      .is('liberado_em', null)
  }

  // Máquina automática (PLANO 3.2): cada OP nasce já com a máquina que fabrica o
  // tipo do produto (mapa máquina→tipo editável em Cadastros › Máquinas).
  // ORDER BY de propósito: `escolherMaquina` devolve a PRIMEIRA capaz, e
  // TRAPEZIO_40 tem três (TM40/980, TM40/1020, TM40/1100). Sem ordem explícita,
  // o perfil da OP era o que o Postgres resolvesse devolver naquele dia.
  const { data: maquinasData } = await db()
    .from('toledo_maquinas')
    .select('id, nome, ativo, tipos_produto, status_operacional')
    .order('nome')
  const maquinas = (maquinasData ?? []) as MaquinaCapaz[]

  // 🔴 AGRUPA POR PERFIL VENDIDO, não só por tipo de produto (08/08/2026).
  //
  // Agrupar só pelo tipo juntava numa MESMA OP a telha vendida em TM40/980 e a
  // vendida em TM25/1020 — dois perfis diferentes, uma máquina só. E como o
  // cadastro "Telha Termo" tem tipo TRAPEZIO_25, a OP inteira ia para o
  // TM25/1020. A fábrica rodaria o perfil errado sem nada acusar.
  //
  // A chave carrega os dois: o tipo (que responde pela receita e pelo consumo) e
  // o perfil (que responde pela máquina).
  const grupos = new Map<string, typeof itens>()
  const perfilDoGrupo = new Map<string, string | null>()
  const tipoDoGrupo = new Map<string, string>()
  for (const item of itens) {
    const tipo = tipoPorProduto.get(item.produto_id) ?? 'OUTRO'
    // Peça (cumieira) guarda o perfil só para o PREÇO e para casar com a telha; ela
    // não passa na perfiladeira. Sem perfil, a OP cai na máquina do TIPO dela
    // (`escolherMaquina`) — ou fica sem máquina para o PCP atribuir.
    const perfil = unidadeDe((item as { unidade?: string | null }).unidade) === 'UN' ? null : ((item as { maquina?: string | null }).maquina ?? null)
    const chave = `${tipo}||${perfil ?? ''}`
    const lista = grupos.get(chave) ?? []
    lista.push(item)
    grupos.set(chave, lista)
    perfilDoGrupo.set(chave, perfil)
    tipoDoGrupo.set(chave, tipo)
  }

  const opIds: string[] = []
  try {
    for (const [chave, grupo] of grupos) {
      const tipo = tipoDoGrupo.get(chave) ?? 'OUTRO'
      const consumo = new Map<string, number>()
      let consumoCompleto = true
      for (const item of grupo) {
        // Receita quando existe; composição quando não — MESMA função do gate,
        // para nunca passar aqui um item que o gate deixou entrar por engano.
        const r = consumoUnitarioDoItem(cat, catInsumos, produtos.get(item.produto_id), item)
        if (!r.ok) {
          consumoCompleto = false
          continue
        }
        try {
          const explodido = r.explodido
          // METROS LINEARES, não área: a chapa entra plana com largura fixa, então
          // o consumo por metro de telha independe do perfil (Rodrigo, 27/07/2026).
          // A pingadeira consome chapa de verdade — entra no metro consumido,
          // igual entra no metro cobrado (domain/area.comprimentoEfetivoM).
          const medidasItem = ((item as {
            medidas?: {
              quantidade: number
              comprimento_m: number
              pingadeira?: boolean
              pingadeira_tamanho_cm?: number | null
              remonte?: boolean
              remonte_posicao?: string | null
              remonte_tamanho_cm?: number | null
            }[]
          }).medidas ?? [])
          // Peça: a receita é POR PEÇA, e as peças fazem o papel dos metros.
          const metrosItem = unidadeDe((item as { unidade?: string | null }).unidade) === 'UN'
            ? quantidadeDoItemDoPedido(item as { unidade: string | null; quantidade_un: number | null })
            : comprimentoTotal(
            medidasItem.map((md) => ({
              quantidade: Number(md.quantidade),
              comprimento_m: Number(md.comprimento_m),
              pingadeira: Boolean(md.pingadeira),
              pingadeira_tamanho_cm: md.pingadeira_tamanho_cm != null ? Number(md.pingadeira_tamanho_cm) : null,
              remonte: Boolean(md.remonte),
              remonte_posicao: md.remonte_posicao ?? null,
              remonte_tamanho_cm: md.remonte_tamanho_cm != null ? Number(md.remonte_tamanho_cm) : null,
            })),
          )
          for (const c of consumoTeorico(explodido, metrosItem)) consumo.set(c.material_id, (consumo.get(c.material_id) ?? 0) + c.qtd_por_metro)
        } catch {
          consumoCompleto = false
        }
      }
      const consumo_calculado = consumoCompleto ? [...consumo.entries()].map(([material_id, qtd]) => ({ material_id, qtd: Math.round(qtd * 1000) / 1000 })) : null

      // O perfil que a venda escolheu manda. Sem perfil no item (item livre,
      // pedido anterior à migration 049), cai no comportamento antigo.
      // ⚠️ `perfilVendido`, não `perfil`: `perfil` neste escopo é o USUÁRIO que
      // está liberando o pedido, e sombreá-lo faria `perfil.user_id` do evento
      // de status apontar para uma string de nome de máquina.
      const perfilVendido = perfilDoGrupo.get(chave) ?? null
      const maquinaId = (maquinaDoPerfil(perfilVendido, maquinas) ?? escolherMaquina(tipo, maquinas))?.id ?? null
      // 🔴 CADA OP NASCE COM O NÚMERO DA SUA PARTE: 10076/1, 10076/2.
      //
      // Sem isso as duas produções do mesmo pedido apareciam com o MESMO número
      // no pátio, e quem carrega fechava o caminhão na primeira que achasse —
      // metade da obra ficava para trás (Rodrigo, 19/08/2026: "acontece muito
      // isso hoje"). O total vai junto para a folha e o romaneio poderem dizer
      // "parte 1 de 2" sem uma segunda consulta.
      const parte = opIds.length + 1
      const { data: op, error: eOp } = await db()
        .from('toledo_ordens_producao')
        .insert({ pedido_id: pedidoId, status: 'PENDENTE', consumo_calculado, maquina_id: maquinaId, parte, partes_total: grupos.size })
        .select('id')
        .maybeSingle()
      if (eOp || !op) throw new Error(`Erro ao criar a ordem de produção: ${eOp?.message ?? 'sem retorno'}`)
      const { error: eOpItens } = await db().from('toledo_op_itens').insert(grupo.map((i) => ({ op_id: op.id, item_id: i.id })))
      if (eOpItens) throw new Error(`Falha ao vincular itens da OP: ${eOpItens.message}`)
      opIds.push(op.id as string)
      await registrarEventoStatus({ entidade: 'ordem_producao', entidade_id: op.id as string, de: null, para: 'PENDENTE', usuario_id: perfil.user_id })
    }
  } catch (e) {
    // ROLLBACK app-level: apaga as OPs deste pedido (cascade limpa op_itens) e
    // LIBERA o claim, para o retry (manual/auto) poder gerar de novo do zero.
    await db().from('toledo_ordens_producao').delete().eq('pedido_id', pedidoId)
    await db().from('toledo_pedidos').update({ producao_gerada_em: null }).eq('id', pedidoId)
    return { ok: false, motivo: e instanceof Error ? e.message : 'Erro ao gerar produção.', permiteOverride: false, tipo: 'erro' }
  }

  await registrarEventoStatus({
    entidade: 'pedido',
    entidade_id: pedidoId,
    de: 'CRIADO',
    para: 'ENVIADO_PCP',
    usuario_id: perfil.user_id,
    motivo: !gate.ok ? `Override gate PCP (${gate.motivo}): ${opts.motivoOverride}` : null,
    override_validacao: !gate.ok,
  })
  await auditar({
    usuario_id: perfil.user_id,
    acao: 'pedido.enviar_producao',
    entidade: 'toledo_pedidos',
    entidade_id: pedidoId,
    depois: { numero: pedido.numero, ops: opIds.length, override: !gate.ok, motivo: opts.motivoOverride || null },
  })
  return { ok: true, opIds, overrideUsado: !gate.ok }
}
