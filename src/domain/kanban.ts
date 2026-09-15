// Regras puras do Kanban PCP — spec-kanban.md (§3, §4, §6, §8, §10).
// SEM imports de Next/Supabase (CONVENTIONS §Arquitetura).
// Datas: comparação por string 'yyyy-mm-dd' gerada via Intl com timeZone
// America/Sao_Paulo — PROIBIDO setDate(0)/aritmética manual de Date local.

import type { StatusOP } from './status'
import { round2 } from './area'

/** Coluna EXPEDIÇÃO atrás de flag — decisão pendente do cliente (spec §3.2 / DECISOES.md). */
export const EXPEDICAO_HABILITADA = false

export type TipoProduto = 'TRAPEZIO_100' | 'TRAPEZIO_25' | 'TRAPEZIO_40' | 'SANDUICHE' | 'FORRO' | 'CUMIEIRA' | 'PARAFUSO' | 'OUTRO'

/** Regra de destaque configurável (toledo_produtos.regras_destaque, JSONB) — PLANO 0.3. */
export interface RegraDestaque {
  quando?: string
  texto?: string
  cor?: string
}

export interface ItemCard {
  produtoNome: string
  produtoTipo: TipoProduto
  cor: string | null
  isolanteEspessuraMm: number | null
  pinturaFace: string | null
  pinturaCor: string | null
  comFilme: boolean
  areaM2: number
  telhas: number
  /** Peça por unidade (cumieira, 15/09/2026): quantas peças. `null`/ausente em telha. */
  pecas?: number | null
  regrasDestaque: RegraDestaque[]
}

/** 1 card = 1 OP (toledo_ordens_producao); exibe o nº do PEDIDO (spec §1). */
export interface CardOP {
  /**
   * A PARTE DESTE PEDIDO (10076/1, 10076/2) — ver `domain/parte-do-pedido`.
   * Nulo em OP antiga, anterior à numeração; o rótulo cai no número puro.
   */
  parte?: number | null
  partesTotal?: number | null
  id: string
  pedidoId: string
  numero: number
  cliente: string
  status: StatusOP
  prioridade: boolean
  /** previsao_producao do pedido, 'yyyy-mm-dd' ou null. */
  previsao: string | null
  entradaTs: string | null
  finalizadoTs: string | null
  maquinaId: string | null
  itens: ItemCard[]
  /** Prazo prometido ao cliente pelo comercial (mapa mental 5.8). */
  dataMaximaEntrega?: string | null
  /** Data REAL lançada pelo PCP ao programar (mapa mental 5.3/5.4). */
  dataPrevistaPcp?: string | null
  veiculoPrevistoId?: string | null
  veiculoPrevistoNome?: string | null
  retiradaCliente?: boolean
}

export interface Totais {
  peds: number
  telhas: number
  m2: number
}

export interface GrupoTipo {
  nome: string
  cor: string
  totais: Totais
  cards: CardOP[]
}

export interface GrupoData {
  /** 'yyyy-mm-dd' ou null (grupo "SEM DATA"). */
  data: string | null
  m2: number
  tipos: GrupoTipo[]
}

export interface GrupoAtraso {
  categoria: string
  totais: Totais
  cards: CardOP[]
}

export type ColunaStatus = StatusOP | 'EXPEDICAO'

export interface Coluna {
  status: ColunaStatus
  titulo: string
  nCards: number
  atrasados: GrupoAtraso[]
  datas: GrupoData[]
}

// ─── Datas (America/Sao_Paulo) ───────────────────────────────────────────────

const FUSO = 'America/Sao_Paulo'

/** Data de hoje na fábrica, 'yyyy-mm-dd' (en-CA emite ISO). */
export function hojeSP(agora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: FUSO,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(agora)
}

/** Dias corridos entre duas datas 'yyyy-mm-dd' (b − a). Puro, sem fuso local. */
export function diffDias(a: string, b: string): number {
  const [ay, am, ad] = a.split('-').map(Number)
  const [by, bm, bd] = b.split('-').map(Number)
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000)
}

export type BadgeCard = 'HOJE' | { diasAtras: number } | null

/** Badge HOJE / N DIAS ATRÁS (spec §6). OP finalizada nunca tem badge. */
export function badgeDoCard(previsao: string | null, status: StatusOP, hoje: string): BadgeCard {
  if (status === 'FINALIZADO' || !previsao) return null
  if (previsao === hoje) return 'HOJE'
  if (previsao < hoje) return { diasAtras: diffDias(previsao, hoje) }
  return null
}

/** '1 DIA ATRÁS' no singular (spec §6). */
export function textoBadgeAtraso(dias: number): string {
  return dias === 1 ? '1 DIA ATRÁS' : `${dias} DIAS ATRÁS`
}

/** 'yyyy-mm-dd' → 'dd/mm/aaaa' (string pura, sem Date). */
export function dataCurta(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

/** Carimbo com segundos: '16/07/2026, 17:07:10' (spec §5 item 7). */
export function fmtDataHoraSP(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: FUSO,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(iso))
}

// ─── Números / totalizadores ────────────────────────────────────────────────

/** Número pt-BR com 2 casas ('288,50') — espelho puro do fmtNum de lib/data. */
export function fmtM2Puro(n: number): string {
  return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)
}

/** Formato exato do pill: '1 PED · 51 TELHAS · 288,50 M²' (spec §4). */
export function formatarTotalizador(t: Totais): string {
  return `${t.peds} PED · ${t.telhas} TELHAS · ${fmtM2Puro(t.m2)} M²`
}

export function m2DoCard(c: CardOP): number {
  return round2(c.itens.reduce((acc, i) => acc + i.areaM2, 0))
}

export function telhasDoCard(c: CardOP): number {
  return c.itens.reduce((acc, i) => acc + i.telhas, 0)
}

function totaisDosCards(cards: CardOP[]): Totais {
  const peds = new Set(cards.map((c) => c.numero)).size
  return {
    peds,
    telhas: cards.reduce((acc, c) => acc + telhasDoCard(c), 0),
    m2: round2(cards.reduce((acc, c) => acc + m2DoCard(c), 0)),
  }
}

// ─── Categorias e cores ─────────────────────────────────────────────────────

const CATEGORIA_POR_TIPO: Record<TipoProduto, string> = {
  TRAPEZIO_100: 'TRAPÉZIO 100',
  TRAPEZIO_25: 'TRAPÉZIO 25',
  TRAPEZIO_40: 'TRAPÉZIO 40',
  SANDUICHE: 'SANDUICHE',
  FORRO: 'FORRO',
  CUMIEIRA: 'CUMIEIRA',
  PARAFUSO: 'PARAFUSO',
  OUTRO: 'SIMPLES', // galvalume simples etc. cai em OUTRO no catálogo
}

/** Pill de categoria no título do card ('SIMPLES', 'SANDUICHE', 'TRAPÉZIO 40'…). */
export function categoriaDoTipo(tipo: TipoProduto): string {
  return CATEGORIA_POR_TIPO[tipo]
}

/** Cabeçalho do grupo de atrasados: 'TELHAS SIMPLES', 'TELHAS SANDUICHE'… */
export function grupoCategoria(tipo: TipoProduto): string {
  return `TELHAS ${CATEGORIA_POR_TIPO[tipo]}`
}

/** Cor da borda esq. do sub-header tipo (spec §9 — donut do dashboard). */
export function corDoSubgrupo(nomeProduto: string, tipo: TipoProduto): string {
  const nome = nomeProduto.toUpperCase()
  if (nome.includes('AMADEIRADO CLARO')) return '#d4a373'
  if (nome.includes('AMADEIRADO ESCURO')) return '#92400e'
  if (nome.includes('RÚSTICO') || nome.includes('RUSTICO')) return '#b45309'
  if (tipo === 'SANDUICHE') return '#3b82f6'
  if (tipo === 'FORRO') return '#94a3b8'
  return '#64748b'
}

const CORES_TAG: Record<string, string> = {
  PRETO: '#262626',
  PRETA: '#262626',
  CERÂMICA: '#7f1d1d',
  CERAMICA: '#7f1d1d',
  BRANCO: '#64748b',
  BRANCA: '#64748b',
}

/** Fundo da tag de cor (pill escura, texto branco — spec §6/§9). */
export function corDaTag(cor: string): string {
  return CORES_TAG[cor.toUpperCase().trim()] ?? '#334155'
}

// ─── Regras de destaque (sem código — PLANO 0.3) ────────────────────────────

/**
 * Interpreta `quando` da regra: SEMPRE | COM_FILME | PINTURA | COR=<valor>.
 * Condição desconhecida = não exibe (fail-safe).
 */
export function avaliarRegraDestaque(regra: RegraDestaque, item: ItemCard): boolean {
  if (!regra.texto) return false
  const quando = (regra.quando ?? '').toUpperCase().trim()
  if (quando === 'SEMPRE') return true
  if (quando === 'COM_FILME') return item.comFilme
  if (quando === 'PINTURA') return item.pinturaFace != null
  if (quando.startsWith('COR=')) return (item.cor ?? '').toUpperCase().trim() === quando.slice(4).trim()
  return false
}

/** Tags visíveis de um item: cor, COM FILME e regras de destaque casadas. */
export function tagsDoItem(item: ItemCard): { texto: string; cor: string }[] {
  const tags: { texto: string; cor: string }[] = []
  const cor = item.cor ?? (item.pinturaCor && item.pinturaFace ? item.pinturaCor : null)
  if (cor) tags.push({ texto: cor.toUpperCase(), cor: corDaTag(cor) })
  if (item.comFilme) tags.push({ texto: 'COM FILME', cor: '#1d4ed8' })
  for (const regra of item.regrasDestaque) {
    if (avaliarRegraDestaque(regra, item)) {
      const hex = regra.cor && regra.cor.startsWith('#') ? regra.cor : corDaTag(regra.cor ?? '')
      tags.push({ texto: regra.texto!.toUpperCase(), cor: hex })
    }
  }
  return tags
}

// ─── Filtros e janela de finalizados ────────────────────────────────────────

export interface FiltroKanban {
  q?: string
  data?: string
  tipo?: string
}

/** Filtro por nº do pedido OU cliente, data prometida e tipo (spec §8.2). */
export function filtrarCards(cards: CardOP[], f: FiltroKanban): CardOP[] {
  const q = (f.q ?? '').trim().toLowerCase()
  return cards.filter((c) => {
    if (q && !String(c.numero).includes(q) && !c.cliente.toLowerCase().includes(q)) return false
    if (f.data && c.previsao !== f.data) return false
    if (f.tipo && !c.itens.some((i) => i.produtoTipo === f.tipo)) return false
    return true
  })
}

/** FINALIZADO só aparece no board por N dias (spec §3.2 — default 7). */
export function janelaFinalizados(cards: CardOP[], agoraMs: number, dias = 7): CardOP[] {
  const corte = agoraMs - dias * 86_400_000
  return cards.filter(
    (c) => c.status !== 'FINALIZADO' || (c.finalizadoTs != null && Date.parse(c.finalizadoTs) >= corte),
  )
}

// ─── Agrupamento duplo (spec §4 — copiar exato) ─────────────────────────────

/** 1. prioridade primeiro; 2. nº do pedido ascendente (spec §4). */
export function ordenarCards(cards: CardOP[]): CardOP[] {
  return [...cards].sort((a, b) => {
    if (a.prioridade !== b.prioridade) return a.prioridade ? -1 : 1
    return a.numero - b.numero
  })
}

function agruparPorTipo(cards: CardOP[]): GrupoTipo[] {
  const porNome = new Map<string, CardOP[]>()
  for (const c of cards) {
    const nome = (c.itens[0]?.produtoNome ?? 'SEM PRODUTO').toUpperCase()
    const lista = porNome.get(nome) ?? []
    lista.push(c)
    porNome.set(nome, lista)
  }
  return [...porNome.entries()]
    .sort(([a], [b]) => a.localeCompare(b, 'pt-BR'))
    .map(([nome, doGrupo]) => ({
      nome,
      cor: corDoSubgrupo(nome, doGrupo[0].itens[0]?.produtoTipo ?? 'OUTRO'),
      totais: totaisDosCards(doGrupo),
      cards: ordenarCards(doGrupo),
    }))
}

function agruparPorData(cards: CardOP[]): GrupoData[] {
  const porData = new Map<string | null, CardOP[]>()
  for (const c of cards) {
    const chave = c.previsao
    const lista = porData.get(chave) ?? []
    lista.push(c)
    porData.set(chave, lista)
  }
  const grupos = [...porData.entries()].map(([data, doGrupo]) => {
    const tipos = agruparPorTipo(doGrupo)
    return { data, m2: round2(tipos.reduce((acc, t) => acc + t.totais.m2, 0)), tipos }
  })
  // Datas ascendentes; SEM DATA (null) por último.
  return grupos.sort((a, b) => {
    if (a.data === null) return 1
    if (b.data === null) return -1
    return a.data < b.data ? -1 : 1
  })
}

function agruparAtrasados(cards: CardOP[]): GrupoAtraso[] {
  const porCategoria = new Map<string, CardOP[]>()
  for (const c of cards) {
    const cat = grupoCategoria(c.itens[0]?.produtoTipo ?? 'OUTRO')
    const lista = porCategoria.get(cat) ?? []
    lista.push(c)
    porCategoria.set(cat, lista)
  }
  return [...porCategoria.entries()]
    .sort(([a], [b]) => a.localeCompare(b, 'pt-BR'))
    .map(([categoria, doGrupo]) => ({ categoria, totais: totaisDosCards(doGrupo), cards: ordenarCards(doGrupo) }))
}

const TITULO_COLUNA: Record<ColunaStatus, string> = {
  PENDENTE: 'PENDENTE',
  EM_PRODUCAO: 'EM PRODUÇÃO',
  EXPEDICAO: 'EXPEDIÇÃO',
  FINALIZADO: 'FINALIZADO',
}

/** Colunas visíveis do board (EXPEDIÇÃO atrás de flag — spec §3.2). */
export function colunasDoBoard(): ColunaStatus[] {
  return EXPEDICAO_HABILITADA
    ? ['PENDENTE', 'EM_PRODUCAO', 'EXPEDICAO', 'FINALIZADO']
    : ['PENDENTE', 'EM_PRODUCAO', 'FINALIZADO']
}

/**
 * Agrupamento duplo: atrasados por categoria no topo; depois data prometida
 * ascendente → tipo de telha. FINALIZADO não tem grupo de atrasados.
 */
export function agruparKanban(cards: CardOP[], hoje: string): Coluna[] {
  return colunasDoBoard().map((status) => {
    const daColuna = cards.filter((c) => c.status === status)
    const atrasadosCards =
      status === 'FINALIZADO'
        ? []
        : daColuna.filter((c) => {
            const b = badgeDoCard(c.previsao, c.status, hoje)
            return b !== null && b !== 'HOJE'
          })
    const idsAtrasados = new Set(atrasadosCards.map((c) => c.id))
    const noPrazo = daColuna.filter((c) => !idsAtrasados.has(c.id))
    return {
      status,
      titulo: TITULO_COLUNA[status],
      nCards: daColuna.length,
      atrasados: agruparAtrasados(atrasadosCards),
      datas: agruparPorData(noPrazo),
    }
  })
}

// ─── KPIs do topo (spec §8.1 — cruzam colunas; não mudam com filtro) ────────

export interface KpiPcp {
  n: number
  m2: number
}

export interface KpisPcp {
  pendentes: KpiPcp
  emProducao: KpiPcp
  atrasados: KpiPcp
  paraHoje: KpiPcp
}

function kpiDe(cards: CardOP[]): KpiPcp {
  return { n: cards.length, m2: round2(cards.reduce((acc, c) => acc + m2DoCard(c), 0)) }
}

export function calcularKpis(cards: CardOP[], hoje: string): KpisPcp {
  const naoFinalizadas = cards.filter((c) => c.status !== 'FINALIZADO')
  return {
    pendentes: kpiDe(cards.filter((c) => c.status === 'PENDENTE')),
    emProducao: kpiDe(cards.filter((c) => c.status === 'EM_PRODUCAO')),
    atrasados: kpiDe(naoFinalizadas.filter((c) => c.previsao != null && c.previsao < hoje)),
    paraHoje: kpiDe(naoFinalizadas.filter((c) => c.previsao === hoje)),
  }
}

// ─── Cancelamento (spec §7.3 — modal obrigatório com motivo) ────────────────

export const MOTIVOS_CANCELAMENTO = ['ERRO DE LANÇAMENTO', 'CLIENTE CANCELOU', 'PEDIDO DUPLICADO', 'OUTRO'] as const

// ─── Máquinas (PLANO 3.2 + ADENDO A1 — status operacional) ──────────────────

/** Status operacional da máquina (migration 002 — ADENDO A1). */
export type StatusMaquina = 'OPERANDO' | 'PARADA' | 'MANUTENCAO' | 'QUEBRADA'

export const STATUS_MAQUINA_LABEL: Record<StatusMaquina, string> = {
  OPERANDO: 'OPERANDO',
  PARADA: 'PARADA',
  MANUTENCAO: 'MANUTENÇÃO',
  QUEBRADA: 'QUEBRADA',
}

/** ADENDO A1: máquina fora de operação recebe OP só com aviso + motivo registrado. */
export function maquinaPrecisaAviso(status: StatusMaquina): boolean {
  return status !== 'OPERANDO'
}

export interface MaquinaOpcao {
  id: string
  nome: string
  tipos: string[]
}

/** Máquinas ordenadas: sugeridas (aceitam o tipo do card) primeiro. */
export function maquinasOrdenadas<M extends MaquinaOpcao>(
  maquinas: M[],
  tiposDoCard: TipoProduto[],
): (M & { sugerida: boolean })[] {
  return maquinas
    .map((m) => ({ ...m, sugerida: tiposDoCard.some((t) => m.tipos.includes(t)) }))
    .sort((a, b) => {
      if (a.sugerida !== b.sugerida) return a.sugerida ? -1 : 1
      return a.nome.localeCompare(b.nome, 'pt-BR')
    })
}

export interface MaquinaCapaz {
  id: string
  ativo: boolean
  tipos_produto: string[] | null
  status_operacional?: string | null
  /** Nome do perfil — "TM40/980". É por ele que a venda escolhe a máquina. */
  nome?: string | null
}

/**
 * A MÁQUINA QUE A VENDA ESCOLHEU, pelo nome do perfil.
 *
 * 🔴 EXISTE POR UM ERRO DE PRODUÇÃO ENCONTRADO NO PASSO A PASSO DE 08/08/2026.
 *
 * A OP escolhia a perfiladeira pelo TIPO do produto (`escolherMaquina`), e o
 * tipo do cadastro "Telha Termo" é TRAPEZIO_25. Só que a vendedora escolhe o
 * PERFIL na hora da venda — TM40/980, TM40/1020, TM100/952 — e nenhum produto
 * tem `matriz_maquina` preenchido. Resultado: vendia-se TM40/980 e a OP nascia
 * no TM25/1020. A fábrica rodaria o perfil errado, e o romaneio sairia com uma
 * telha que não é a do orçamento.
 *
 * Quando o item diz em que perfil foi vendido, é ELE que manda. Sem isso, cai no
 * comportamento antigo (pelo tipo) — item livre e pedido velho continuam
 * funcionando.
 *
 * ⚠️ Perfil desativado ou parado devolve `null` em vez de cair no automático: se
 * a venda pediu TM40/980 e ele está quebrado, isso é decisão do PCP, não um
 * silencioso "manda pra outra máquina".
 */
export function maquinaDoPerfil(nomeDoPerfil: string | null | undefined, maquinas: MaquinaCapaz[]): MaquinaCapaz | null {
  const alvo = String(nomeDoPerfil ?? '').trim().toUpperCase()
  if (!alvo) return null
  return (
    maquinas.find(
      (m) =>
        m.ativo &&
        String(m.nome ?? '').trim().toUpperCase() === alvo &&
        (m.status_operacional ?? 'OPERANDO') === 'OPERANDO',
    ) ?? null
  )
}

/**
 * Escolhe AUTOMATICAMENTE a máquina que fabrica um tipo de produto (PLANO 3.2):
 * ativa, que lista o tipo em tipos_produto, preferindo as que estão OPERANDO.
 * null quando nenhuma máquina cobre o tipo (a OP nasce sem máquina — o PCP atribui).
 */
export function escolherMaquina(tipo: string, maquinas: MaquinaCapaz[]): MaquinaCapaz | null {
  // Só aloca AUTOMATICAMENTE em máquina OPERANDO — nunca joga a OP numa máquina
  // parada/quebrada (isso é decisão manual com override, ADENDO A1). Nenhuma
  // operando → null: a OP nasce sem máquina e o PCP atribui na mão.
  const capazes = maquinas.filter(
    (m) => m.ativo && (m.tipos_produto ?? []).includes(tipo) && (m.status_operacional ?? 'OPERANDO') === 'OPERANDO',
  )
  return capazes[0] ?? null
}

export interface PedidoParaProduzir {
  id: string
  numero: number
  liberado_em: string | null
  producao_gerada_em: string | null
  /** Já existe ordem de produção para ele? */
  temOp: boolean
}

/**
 * OS PEDIDOS QUE O FINANCEIRO LIBEROU E A FÁBRICA NÃO RECEBEU.
 *
 * 🔴 13/08/2026: o Rodrigo liberou o pedido 10043 e ele não caiu no PCP —
 * `liberado_em` preenchido, zero OPs, e nenhuma tela mostrando isso. O Kanban lê
 * `toledo_ordens_producao`: pedido sem OP é invisível por construção. O
 * comercial acha que mandou para a fábrica; a fábrica não sabe que existe venda;
 * ninguém está errado, e o pedido não anda.
 *
 * A causa daquele caso era falta de receita cadastrada, mas a rede vale para
 * qualquer motivo — gate futuro, falha de escrita, corrida. Rodrigo: "nenhuma
 * etapa não pode falhar na lógica". Quando a corrente arrebenta, ela tem que
 * arrebentar À VISTA.
 *
 * ⚠️ `producao_gerada_em` carimbado SEM OP é o caso mais traiçoeiro e entra
 * aqui do mesmo jeito: o sistema acha que já gerou e não tenta de novo, e a
 * fábrica continua sem ordem. Sumiria do radar dos dois lados.
 */
export function pedidosSemProducao(pedidos: PedidoParaProduzir[]): PedidoParaProduzir[] {
  return pedidos
    .filter((p) => p.liberado_em != null && !p.temOp)
    // Mais antigo primeiro: é quem está esperando há mais tempo.
    .sort((a, b) => String(a.liberado_em).localeCompare(String(b.liberado_em)))
}
