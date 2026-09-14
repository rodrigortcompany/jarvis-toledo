// Regras puras do CRM comercial (PLANO Parte 2). SEM Next/Supabase.
// Funil por etapa, idade do lead, fila de tarefas "para hoje", dedupe de
// carteira por telefone, e o gate da venda (VENDIDO exige orçamento; PERDIDO
// exige motivo). Datas em America/Sao_Paulo via helpers do kanban.

import { diffDias, dataCurta } from './kanban'
import type { TabelaPreco } from '@/domain/tabela-preco'

/**
 * Etapas do funil — as mesmas 7 do relatório de avanço que a RT já usa
 * (Rodrigo, 30/07/2026). PROSPECTANDO e FECHAMENTO entraram; ATENDIMENTO virou
 * BRIEFING, que é a mesma etapa com o nome deles (migration 033 renomeou o
 * dado e o histórico junto).
 *
 * Por que duas etapas a mais importam: sem PROSPECTANDO, "mandei mensagem e
 * ninguém respondeu" ficava indistinguível de "estou conversando"; sem
 * FECHAMENTO, o pulo de Negociação direto pra Ganho escondia onde a venda
 * quase-fechada empaca. É justamente entre esses dois que o relatório do
 * Kaique mostra a maior queda (27%).
 */
export type EtapaFunil =
  | 'LEAD'
  | 'PROSPECTANDO'
  | 'BRIEFING'
  | 'ORCAMENTO'
  | 'NEGOCIACAO'
  | 'FECHAMENTO'
  | 'VENDIDO'
  | 'PERDIDO'
export type TipoFunil = 'NOVO' | 'RECORRENCIA'
export type MotivoPerda = 'PRECO' | 'PRAZO' | 'CONCORRENTE' | 'SUMIU' | 'OUTRO'
export type VarianteCor = 'cinza' | 'azul' | 'amarelo' | 'laranja' | 'roxo' | 'verde' | 'vermelho' | 'ouro'

export const ETAPAS: { valor: EtapaFunil; rotulo: string; v: VarianteCor }[] = [
  { valor: 'LEAD', rotulo: 'Novo lead', v: 'cinza' },
  { valor: 'PROSPECTANDO', rotulo: 'Prospectando', v: 'azul' },
  { valor: 'BRIEFING', rotulo: 'Conversando/Briefing', v: 'roxo' },
  { valor: 'ORCAMENTO', rotulo: 'Em orçamento', v: 'amarelo' },
  { valor: 'NEGOCIACAO', rotulo: 'Negociação', v: 'laranja' },
  { valor: 'FECHAMENTO', rotulo: 'Fechamento', v: 'ouro' },
  { valor: 'VENDIDO', rotulo: 'Ganho', v: 'verde' },
  { valor: 'PERDIDO', rotulo: 'Perdido', v: 'vermelho' },
]

/** Colunas do board (PERDIDO é terminal off-board — vira filtro/relatório). */
export const COLUNAS_FUNIL: EtapaFunil[] = [
  'LEAD',
  'PROSPECTANDO',
  'BRIEFING',
  'ORCAMENTO',
  'NEGOCIACAO',
  'FECHAMENTO',
  'VENDIDO',
]

// ─── Funil de conversão (acumulado) ─────────────────────────────────────────

export interface LinhaFunil {
  etapa: EtapaFunil
  rotulo: string
  v: VarianteCor
  /** Quantos CHEGARAM até aqui — inclui quem já passou e avançou. */
  chegaram: number
  valor: number
  /** % em relação à etapa anterior. `null` na primeira (não há de onde cair). */
  conversaoPct: number | null
}

/**
 * Funil ACUMULADO — quantos chegaram até cada etapa.
 *
 * 🔴 A diferença entre isto e contar quem está PARADO em cada coluna é a razão
 * de o funil existir. Na FOTO, o negócio sai de "Em orçamento" quando avança,
 * então dividir foto por foto dá coisas como 467% de conversão — e funil que
 * sobe não é funil. No acumulado, quem está em Negociação também passou por
 * Orçamento, e a curva só desce.
 *
 * ⚠️ PERDIDO fica FORA da cadeia: é desfecho terminal, não etapa por onde se
 * passa. Dentro dela, derrubaria a conversão por gente que nem chegou a avançar.
 * A tela mostra os perdidos numa linha separada, embaixo.
 *
 * `numeric` do Postgres chega como string — daí o `Number()` antes de somar.
 */
export function funilAcumulado(
  negocios: { etapa: string; valor: number | string | null }[],
): LinhaFunil[] {
  const rotulos = new Map(ETAPAS.map((e) => [e.valor, e]))
  const linhas: LinhaFunil[] = []

  // De trás para frente: quem está em VENDIDO passou por todas as anteriores.
  let acumQtd = 0
  let acumValor = 0
  for (let i = COLUNAS_FUNIL.length - 1; i >= 0; i--) {
    const etapa = COLUNAS_FUNIL[i]
    const doEstagio = negocios.filter((n) => n.etapa === etapa)
    acumQtd += doEstagio.length
    acumValor += doEstagio.reduce((s, n) => s + Number(n.valor ?? 0), 0)
    const meta = rotulos.get(etapa)
    linhas.unshift({
      etapa,
      rotulo: meta?.rotulo ?? etapa,
      v: meta?.v ?? 'cinza',
      chegaram: acumQtd,
      valor: Math.round(acumValor * 100) / 100,
      conversaoPct: null,
    })
  }

  // Conversão sobre a etapa anterior. Sem ninguém antes fica `null`, não 0% —
  // 0% diria "todo mundo caiu aqui", que é uma afirmação diferente de "não há
  // de onde cair".
  for (let i = 1; i < linhas.length; i++) {
    const anterior = linhas[i - 1].chegaram
    linhas[i].conversaoPct = anterior > 0 ? (linhas[i].chegaram / anterior) * 100 : null
  }

  return linhas
}

export const TIPOS_FUNIL: { valor: TipoFunil; rotulo: string }[] = [
  { valor: 'NOVO', rotulo: 'Lead novo' },
  { valor: 'RECORRENCIA', rotulo: 'Cliente recorrente' },
]

export const MOTIVOS_PERDA: { valor: MotivoPerda; rotulo: string }[] = [
  { valor: 'PRECO', rotulo: 'Preço' },
  { valor: 'PRAZO', rotulo: 'Prazo' },
  { valor: 'CONCORRENTE', rotulo: 'Foi pro concorrente' },
  { valor: 'SUMIU', rotulo: 'Sumiu / não respondeu' },
  { valor: 'OUTRO', rotulo: 'Outro' },
]

const ETAPA_MAP = new Map(ETAPAS.map((e) => [e.valor, e]))
export function rotuloEtapa(e: string): string {
  return ETAPA_MAP.get(e as EtapaFunil)?.rotulo ?? e
}
export function corEtapa(e: string): VarianteCor {
  return ETAPA_MAP.get(e as EtapaFunil)?.v ?? 'cinza'
}
export function rotuloMotivo(m: string | null | undefined): string {
  if (!m) return '—'
  return MOTIVOS_PERDA.find((x) => x.valor === m)?.rotulo ?? m
}

// ─── Transições ─────────────────────────────────────────────────────────────

export type ResultadoMover =
  | { ok: true; exigeConfirmacao?: boolean; exigeMotivo?: boolean }
  | { ok: false; motivo: string }

/**
 * Regras de movimento no funil:
 * - Livre entre as etapas ativas (LEAD..NEGOCIACAO), pra frente e pra trás.
 * - Ir para VENDIDO exige confirmação (duplo check → gera pedido). Se já tem
 *   pedido vinculado, está travado (não remexe venda fechada).
 * - Ir para PERDIDO exige motivo.
 * - Sair de PERDIDO/VENDIDO (reabrir) é permitido só se o pedido ainda não foi
 *   LIBERADO pelo financeiro.
 *
 * 🔴 É `pedidoLiberado`, NÃO "tem documento". Orçamento e pedido são a mesma
 * tabela — orçamento é o registro sem `liberado_em` — e anexar um produto com
 * medida já cria o documento e grava `negocio.pedido_id`. Quando esta trava lia
 * a mera EXISTÊNCIA do documento, a vendedora anexava produto e o negócio
 * congelava em "Novo lead", com a mensagem "Venda já virou pedido" numa venda
 * que nem tinha sido ganha (Rodrigo, 11/08/2026 — cinco negócios ficaram presos
 * no banco, um deles de R$ 5,76 milhões).
 *
 * O que congela o funil é a venda ter ido para a PRODUÇÃO, e isso quem carimba
 * é a liberação do financeiro.
 */
export function podeMoverEtapa(de: EtapaFunil, para: EtapaFunil, pedidoLiberado: boolean): ResultadoMover {
  if (de === para) return { ok: false, motivo: 'O negócio já está nesta etapa.' }
  if (pedidoLiberado && para !== 'VENDIDO') {
    return { ok: false, motivo: 'Pedido já liberado para produção — não dá para voltar o funil.' }
  }
  if (para === 'VENDIDO') return { ok: true, exigeConfirmacao: true }
  if (para === 'PERDIDO') return { ok: true, exigeMotivo: true }
  return { ok: true }
}

/**
 * A etapa para onde o negócio vai quando ganha ORÇAMENTO com valor — ou `null`
 * quando ele não deve se mexer.
 *
 * 🔴 Regra do Rodrigo (11/08/2026): "assim que é colocado algum valor atrelado a
 * esse lead, deveria pular para a etapa Em orçamento, gerar o número do
 * orçamento — não é pedido".
 *
 * Até então a sincronização criava o documento numerado e não tocava na etapa: o
 * funil mostrava "Novo lead" em negócio com orçamento de milhões anexado, e o
 * relatório de avanço media uma esteira que ninguém andava.
 *
 * ⚠️ NUNCA PUXA PARA TRÁS. Quem já negocia, ganhou ou perdeu não volta para
 * "Em orçamento" porque a vendedora corrigiu uma medida — o histórico de
 * progressão registraria um recuo que não aconteceu, e o card sumiria da coluna
 * onde a dona dele espera encontrá-lo.
 */
export function etapaAoOrcar(atual: EtapaFunil): EtapaFunil | null {
  const antesDeOrcar: EtapaFunil[] = ['LEAD', 'PROSPECTANDO', 'BRIEFING']
  return antesDeOrcar.includes(atual) ? 'ORCAMENTO' : null
}

// ─── Idade do lead / esfriamento ────────────────────────────────────────────

export type Temperatura = 'NOVO' | 'MORNO' | 'FRIO'

/** Dias desde a última atividade (esfriamento). */
export function diasParado(atualizadoISO: string, hoje: string): number {
  return Math.max(0, diffDias(atualizadoISO.slice(0, 10), hoje))
}

/** Destaque de esfriamento: >5 dias parado = FRIO, >2 = MORNO (PLANO 2.1 idade). */
export function temperatura(atualizadoISO: string, hoje: string, etapa: EtapaFunil): Temperatura | null {
  if (etapa === 'VENDIDO' || etapa === 'PERDIDO') return null
  const d = diasParado(atualizadoISO, hoje)
  if (d > 5) return 'FRIO'
  if (d > 2) return 'MORNO'
  return 'NOVO'
}

export function textoDiasParado(dias: number): string {
  if (dias <= 0) return 'hoje'
  return dias === 1 ? 'há 1 dia' : `há ${dias} dias`
}

// ─── Dedupe de carteira (telefone) ──────────────────────────────────────────

/** Só dígitos, com DDI 55 removido quando presente (chave de dedupe). */
export function normalizarTelefone(s: string | null | undefined): string {
  const d = String(s ?? '').replace(/\D/g, '')
  return d.length > 11 && d.startsWith('55') ? d.slice(2) : d
}

// ─── Tarefas ("PARA HOJE" por vendedora) ────────────────────────────────────

export type StatusTarefa = 'HOJE' | 'ATRASADA' | 'FUTURA'

export function statusTarefa(dataTarefa: string | null, hoje: string): StatusTarefa | null {
  if (!dataTarefa) return null
  const d = dataTarefa.slice(0, 10)
  if (d === hoje) return 'HOJE'
  if (d < hoje) return 'ATRASADA'
  return 'FUTURA'
}

export interface TarefaLike {
  data_tarefa: string | null
  concluida: boolean
}

/** Contagem da fila do dia por vendedora: pendentes de hoje + atrasadas. */
export function contarTarefasAbertas(tarefas: TarefaLike[], hoje: string): { hoje: number; atrasadas: number } {
  let h = 0
  let a = 0
  for (const t of tarefas) {
    if (t.concluida || !t.data_tarefa) continue
    const s = statusTarefa(t.data_tarefa, hoje)
    if (s === 'HOJE') h += 1
    else if (s === 'ATRASADA') a += 1
  }
  return { hoje: h, atrasadas: a }
}

// ─── Agrupamento do funil (kanban) ──────────────────────────────────────────

export interface CardNegocio {
  id: string
  etapa: EtapaFunil
  cliente: string
  telefone: string | null
  cidade: string | null
  vendedor: string | null
  origem: string | null
  valorEstimado: number | null
  /** Resumo do produto pro card (nome do 1º produto + "+N"). */
  produtoResumo?: string | null
  atualizadoISO: string
  temPedido: boolean
  /**
   * A tabela do orçamento. O modal de Ganho do kanban precisa dela: cartão é
   * sempre com papel, e sem este campo ele fecharia no cartão uma venda sem
   * papel sem ninguém conferir.
   */
  tabela: TabelaPreco
  /** A entrada da proposta em % (`orc_entrada_pct` ou o padrão da casa) — o Ganho no cartão nasce com ela. */
  entradaPctProposta?: number
  /** id do documento (orçamento/pedido), quando já existe. */
  pedidoId?: string | null
  /** Liberação financeira do pedido vinculado (mapa mental 1.2). */
  liberacao?: SituacaoLiberacao
  /** Nº do pedido vinculado — usado no aviso "PEDIDO XXXX PENDENTE DE LIBERAÇÃO". */
  pedidoNumero?: number | null
  /** `criado_em` do pedido — dá o ANO do rótulo ORC/PEDIDO xxxx/ano. */
  pedidoCriadoEm?: string | null
  /** `liberado_em` do pedido — decide se o rótulo é ORC ou PEDIDO. */
  pedidoLiberadoEm?: string | null
  /** Tarefas ABERTAS deste negócio — alimentam o sinal de follow-up do card. */
  tarefas?: TarefaDoCard[]
}

/**
 * Situação da liberação financeira de um card VENDIDO.
 *
 * ORIGEM (mapa mental 1.2, literal):
 *   "SE: não tiver LIBERADO, o CARD fica AMARELO sem volta e com uma TAG:
 *    'Aguardando liberação'"
 *   "SE: tiver liberado, ficar VERDE"
 *   "Adicionar um FILTRO para essa tag de AGUARDANDO OU LIBERADO"
 *
 * `N_A` = card que ainda não chegou em VENDIDO — não tem liberação para mostrar.
 */
export type SituacaoLiberacao = 'N_A' | 'AGUARDANDO' | 'LIBERADO'

/** Situação a partir do estado bruto do negócio + pedido. */
export function situacaoLiberacao(args: {
  etapa: EtapaFunil
  temPedido: boolean
  liberadoEm: string | null
}): SituacaoLiberacao {
  if (args.etapa !== 'VENDIDO' || !args.temPedido) return 'N_A'
  return args.liberadoEm ? 'LIBERADO' : 'AGUARDANDO'
}

export interface CandidatoLiberacao {
  pedido_id: string
  /** Etapa do NEGÓCIO, não do pedido. */
  etapa: string
  liberado_em: string | null
}

/**
 * Quem está de fato aguardando a liberação do financeiro.
 *
 * 🔴 A REGRA VIVIA NUM TESTE. `situacaoLiberacao` sempre soube responder isto
 * para UM card; faltava a versão de lista, e cada tela montava a sua consulta.
 * O cockpit montava `.is('liberado_em', null)` — e orçamento, por definição,
 * tem `liberado_em` nulo. Em 13/08/2026 ele anunciava 5 pendências e só uma era
 * venda; as outras quatro eram orçamento que ninguém fechou, incluindo um de
 * R$ 5,76 milhões.
 *
 * ⚠️ Com 2 mil orçamentos por mês seriam 2 mil avisos. Quem olha a pilha para
 * de olhar, e a venda que está DE FATO travada some no meio.
 *
 * Reusa `situacaoLiberacao` de propósito: uma regra, um lugar.
 */
export function aguardandoLiberacao(candidatos: CandidatoLiberacao[]): string[] {
  return candidatos
    .filter((c) => situacaoLiberacao({ etapa: c.etapa as EtapaFunil, temPedido: true, liberadoEm: c.liberado_em }) === 'AGUARDANDO')
    .map((c) => c.pedido_id)
}

/** Aparência do card por situação — amarelo aguardando, verde liberado. */
export function estiloLiberacao(s: SituacaoLiberacao): { tag: string; v: VarianteCor } | null {
  // REGRA (Rodrigo, 30/07/2026): "a vendedora pode mover o lead para VENDIDO,
  // mas só é VENDIDO e vira pedido quando o FINANCEIRO aprova o pagamento.
  // Após aprovar, o card fica com a TAG PEDIDO, e não ORÇAMENTO."
  //
  // Por isso a tag nomeia o DOCUMENTO, não o estado do processo: quem olha o
  // board tem que ler "isto ainda é orçamento" / "isto virou pedido". "Liberado"
  // dizia o que aconteceu no financeiro, não o que o card é agora.
  if (s === 'AGUARDANDO') return { tag: 'Orçamento · aguardando liberação', v: 'amarelo' }
  if (s === 'LIBERADO') return { tag: 'Pedido', v: 'verde' }
  return null
}

/** Aplica o filtro de liberação do board. `null`/'TODOS' não filtra. */
export function filtrarPorLiberacao<T extends { liberacao?: SituacaoLiberacao }>(
  cards: T[],
  filtro: string | null,
): T[] {
  if (filtro !== 'AGUARDANDO' && filtro !== 'LIBERADO') return cards
  return cards.filter((c) => (c.liberacao ?? 'N_A') === filtro)
}

export interface ColunaFunil {
  etapa: EtapaFunil
  rotulo: string
  cor: VarianteCor
  n: number
  valor: number
  cards: CardNegocio[]
}

/**
 * Agrupa negócios nas colunas do board, ordenando por mais parado no topo.
 *
 * `colunas` vem de toledo_etapas_funil (migration 038) — é o que faz a ordem e
 * o nome configurados na tela de Etapas valerem no funil. Sem ele, cai no
 * padrão do código, que é o comportamento de antes de as etapas virarem dado.
 */
export function agruparFunil(
  cards: CardNegocio[],
  hoje: string,
  colunas?: { chave: string; rotulo: string; cor: string }[],
): ColunaFunil[] {
  const usar: { chave: string; rotulo: string; cor: string }[] =
    colunas && colunas.length > 0
      ? colunas
      : COLUNAS_FUNIL.map((c) => ({ chave: c, rotulo: rotuloEtapa(c), cor: corEtapa(c) }))

  return usar.map((col) => {
    const etapa = col.chave as EtapaFunil
    const daColuna = cards
      .filter((c) => c.etapa === etapa)
      .sort((a, b) => diasParado(b.atualizadoISO, hoje) - diasParado(a.atualizadoISO, hoje))
    return {
      etapa,
      rotulo: col.rotulo,
      cor: col.cor as VarianteCor,
      n: daColuna.length,
      valor: Math.round(daColuna.reduce((s, c) => s + (c.valorEstimado ?? 0), 0) * 100) / 100,
      cards: daColuna,
    }
  })
}

/** Métricas do funil por vendedora (conversão simples LEAD→VENDIDO no período). */
export interface ResumoVendedora {
  vendedorId: string | null
  vendedor: string
  abertos: number
  vendidos: number
  perdidos: number
  valorVendido: number
}

/** Nome do negócio pra exibição: cliente > contato avulso > "Sem nome". */
export function nomeNegocio(c: { cliente: string | null; contatoNome: string | null }): string {
  return c.cliente || c.contatoNome || 'Sem nome'
}

// ─── Produtos do negócio (estimativa de valor a partir do catálogo) ──────────

/** Subtotal de um produto anexado ao negócio: m² × preço × (1 − desconto%). Robusto a nulos. */
export function subtotalProdutoCRM(quantidadeM2: number, precoM2: number | null, descontoPct: number): number {
  const q = Number.isFinite(quantidadeM2) ? Math.max(0, quantidadeM2) : 0
  const p = precoM2 != null && Number.isFinite(precoM2) ? Math.max(0, precoM2) : 0
  const d = Number.isFinite(descontoPct) ? Math.min(Math.max(descontoPct, 0), 100) : 0
  return Math.round(q * p * (1 - d / 100) * 100) / 100
}

/** Soma os subtotais dos produtos → valor estimado do negócio (2 casas). */
export function somaSubtotais(subtotais: number[]): number {
  return Math.round(subtotais.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0) * 100) / 100
}

export { dataCurta }

/**
 * SELO DO DOCUMENTO NO CARD — o número aparece assim que o documento existe.
 *
 * PEDIDO (Rodrigo, 05/08/2026): "quando for feito orçamento quero o número do
 * orçamento, igual tá o pedido (no card do lead)."
 *
 * ⚠️ ANTES O SELO SÓ EXISTIA NA ETAPA VENDIDO (era `situacaoLiberacao`, que
 * responde outra pergunta: "o financeiro já liberou?"). Um card em EM ORÇAMENTO
 * já tem documento e número gerados — a vendedora estava com o ORC na mão, o
 * cliente cobrando por ele no telefone, e o card não mostrava. Para achar o
 * número era preciso abrir o negócio.
 *
 * Três estados, e a cor diz o que é:
 *   sem documento     → nada (lead que ainda não virou orçamento)
 *   orçamento         → azul, discreto: existe, mas não é compromisso de produção
 *   VENDIDO sem liberar → amarelo pulsante, o card travado no financeiro
 *   liberado          → verde: virou pedido, a fábrica pode produzir
 */
export type SeloDocumento = 'NENHUM' | 'ORCAMENTO' | 'AGUARDANDO_LIBERACAO' | 'PEDIDO'

export function seloDocumento(args: {
  etapa: EtapaFunil
  numero: number | string | null | undefined
  liberadoEm: string | null | undefined
}): SeloDocumento {
  // Sem número não há documento — e sem documento não há selo para mostrar.
  if (args.numero == null || String(args.numero).trim() === '') return 'NENHUM'
  if (args.liberadoEm) return 'PEDIDO'
  // Só o card já movido para VENDIDO está de fato parado esperando o financeiro.
  // Nos demais, o orçamento é o estado normal, não uma pendência — pintar de
  // amarelo pulsante o funil inteiro tiraria o sentido do alerta.
  return args.etapa === 'VENDIDO' ? 'AGUARDANDO_LIBERACAO' : 'ORCAMENTO'
}

/** Aparência do selo. `null` quando não há documento. */
export function estiloSelo(s: SeloDocumento): { tag: string; v: VarianteCor; pulsa: boolean } | null {
  switch (s) {
    case 'ORCAMENTO':
      return { tag: 'Orçamento', v: 'azul', pulsa: false }
    case 'AGUARDANDO_LIBERACAO':
      return { tag: 'Orçamento · aguardando liberação', v: 'amarelo', pulsa: true }
    case 'PEDIDO':
      return { tag: 'Pedido', v: 'verde', pulsa: false }
    default:
      return null
  }
}

/**
 * DATA DA ÚLTIMA MEXIDA NO LEAD, curta: `05/08/26`.
 *
 * PEDIDO (Rodrigo, 05/08/2026): "dentro do card, seria legal uma (última
 * atualização: xx/mm/aa), data da última atualização do lead — seja mexido em
 * tarefa, ou mexido de etapa."
 *
 * ⚠️ O card já mostrava "há 3 dias" (o esfriamento), e isso responde OUTRA
 * pergunta: "está esquecido?". A data responde "quando foi?", que é o que se
 * precisa para conferir com a agenda, com o WhatsApp e com a memória de quem
 * atendeu. "Há 3 dias" obriga a pessoa a fazer a conta.
 *
 * Ano com 2 dígitos, como no número do documento (ORC 10002/26) — a fábrica
 * escreve assim, e no card cada caractere disputa espaço.
 *
 * ⚠️ Só é confiável porque TODA ação do CRM toca `atualizado_em`. Concluir
 * tarefa era a única que não tocava, o que fazia o card esfriar enquanto a
 * vendedora trabalhava o lead — corrigido em 05/08/2026 junto com esta função.
 */
export function dataUltimaAtualizacao(atualizadoISO: string | null | undefined): string | null {
  const bruto = String(atualizadoISO ?? '').trim()
  if (!bruto) return null
  const d = new Date(bruto)
  if (Number.isNaN(d.getTime())) return null
  // Fuso da fábrica: sem isso um toque às 22h em SP vira o dia seguinte no card.
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
  }).format(d)
}

/**
 * SINAL DE FOLLOW-UP NO CARD — o que a vendedora deve fazer com este lead hoje.
 *
 * PEDIDO (Rodrigo, 07/08/2026): "todo card deve ter esse ícone, 4 opções" —
 * print do Pipedrive. Verde/direita = tarefa para hoje · vermelho/esquerda =
 * atrasada · cinza/direita = próxima atividade · amarelo = agendar.
 *
 * ⚠️ A ORDEM DE PRIORIDADE É O CORAÇÃO DISTO. Um lead com tarefa atrasada E
 * tarefa para hoje mostra ATRASADA: o que passou do prazo é o que já custou
 * dias de silêncio ao cliente. Mostrar "hoje" esconderia a dívida.
 *
 * ⚠️ E SEM TAREFA NENHUMA NÃO É "tudo certo" — é o pior estado do funil. Lead
 * sem próximo passo é lead esquecido, e por isso ganha o amarelo de atenção em
 * vez de ficar sem ícone. Card mudo passa despercebido; card amarelo é cobrado.
 */
export type SinalFollowUp = 'ATRASADA' | 'HOJE' | 'FUTURA' | 'SEM_ATIVIDADE'

export const SINAL_ROTULO: Record<SinalFollowUp, string> = {
  ATRASADA: 'Ver atividade atrasada',
  HOJE: 'Ver atividade agendada para hoje',
  FUTURA: 'Ver próxima atividade',
  SEM_ATIVIDADE: 'Agendar uma atividade',
}

export interface TarefaDoCard {
  /** `YYYY-MM-DD` — o dia agendado. */
  data_tarefa: string | null
  concluida: boolean
}

/**
 * Só tarefa ABERTA conta. Tarefa concluída é histórico: mantê-la no cálculo
 * faria um lead trabalhado ontem parecer que ainda tem pendência hoje.
 */
export function sinalDoCard(tarefas: TarefaDoCard[], hojeISO: string): SinalFollowUp {
  const abertas = (tarefas ?? [])
    .filter((t) => !t.concluida)
    .map((t) => String(t.data_tarefa ?? '').slice(0, 10))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))

  if (abertas.length === 0) return 'SEM_ATIVIDADE'
  // Comparação de string funciona em ISO e evita fuso: `2026-08-07` < `2026-08-08`.
  if (abertas.some((d) => d < hojeISO)) return 'ATRASADA'
  if (abertas.some((d) => d === hojeISO)) return 'HOJE'
  return 'FUTURA'
}

/** A data da tarefa que o sinal está apontando — para o card mostrar quando. */
export function dataDoSinal(tarefas: TarefaDoCard[], hojeISO: string): string | null {
  const abertas = (tarefas ?? [])
    .filter((t) => !t.concluida)
    .map((t) => String(t.data_tarefa ?? '').slice(0, 10))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort()
  if (abertas.length === 0) return null
  const atrasada = abertas.find((d) => d < hojeISO)
  // Na dívida, a MAIS ANTIGA: é a que está esperando há mais tempo.
  return atrasada ?? abertas.find((d) => d >= hojeISO) ?? null
}
