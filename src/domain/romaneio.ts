// Romaneio (Fase 3) — a carga de UM caminhão. Regras PURAS: fluxo de status e
// ocupação. Cada avanço de status dispara a notificação do evento correspondente
// (server-side), fechando a régua de comunicação com o cliente.

export type StatusRomaneio = 'MONTANDO' | 'CARREGANDO' | 'EM_ROTA' | 'ENTREGUE' | 'CANCELADO'

export interface StatusInfo {
  valor: StatusRomaneio
  rotulo: string
  cor: 'cinza' | 'amarelo' | 'azul' | 'verde' | 'vermelho'
  /** Evento de notificação disparado ao ENTRAR neste status (null = não avisa). */
  evento: 'CARREGAMENTO' | 'ROTA' | 'ENTREGUE' | null
  acao: string
}

// Régua de status (4 fases + cancelado). Rótulos pedidos pelo Rodrigo: o 1º passo
// é SEPARAR a carga, depois CARREGAR o caminhão, EM ROTA e ENTREGUE. Os valores do
// banco (MONTANDO/CARREGANDO/…) seguem os mesmos — mudou só o texto exibido.
export const STATUS_ROMANEIO: StatusInfo[] = [
  { valor: 'MONTANDO', rotulo: 'Separação', cor: 'cinza', evento: null, acao: 'Separar carga' },
  { valor: 'CARREGANDO', rotulo: 'Carregamento', cor: 'amarelo', evento: 'CARREGAMENTO', acao: 'Iniciar carregamento' },
  { valor: 'EM_ROTA', rotulo: 'Em rota', cor: 'azul', evento: 'ROTA', acao: 'Colocar em rota' },
  { valor: 'ENTREGUE', rotulo: 'Entregue', cor: 'verde', evento: 'ENTREGUE', acao: 'Confirmar entrega' },
  { valor: 'CANCELADO', rotulo: 'Cancelado', cor: 'vermelho', evento: null, acao: 'Cancelar' },
]

const ORDEM: StatusRomaneio[] = ['MONTANDO', 'CARREGANDO', 'EM_ROTA', 'ENTREGUE']
const MAP = new Map(STATUS_ROMANEIO.map((s) => [s.valor, s]))

export function statusInfo(s: string): StatusInfo | undefined {
  return MAP.get(s as StatusRomaneio)
}

/** Só avança UM passo na régua; cancela de qualquer status não-terminal. */
export function podeAvancarRomaneio(de: StatusRomaneio, para: StatusRomaneio): boolean {
  if (de === para) return false
  if (para === 'CANCELADO') return de !== 'ENTREGUE' && de !== 'CANCELADO'
  const i = ORDEM.indexOf(de)
  const j = ORDEM.indexOf(para)
  return i >= 0 && j === i + 1
}

/** Próximo status na régua (null se já terminou/cancelado). */
export function proximoStatus(de: StatusRomaneio): StatusRomaneio | null {
  const i = ORDEM.indexOf(de)
  return i >= 0 && i < ORDEM.length - 1 ? ORDEM[i + 1] : null
}

/** Evento de notificação a disparar ao entrar em `status` (null = nenhum). */
export function eventoNotifDoStatus(status: string): 'CARREGAMENTO' | 'ROTA' | 'ENTREGUE' | null {
  return MAP.get(status as StatusRomaneio)?.evento ?? null
}

/** Ocupação de peso da carga vs. capacidade do veículo. */
export function ocupacaoPeso(pesoTotalKg: number, capacidadeKg: number | null): { pct: number; excedido: boolean } {
  if (!capacidadeKg || capacidadeKg <= 0) return { pct: 0, excedido: false }
  const pct = Math.round((pesoTotalKg / capacidadeKg) * 1000) / 10
  return { pct, excedido: pesoTotalKg > capacidadeKg }
}

// ─── Agrupamento por data prevista (mapa mental 7.2) ───────────────────────

/**
 * "ROMANEIO É AGRUPADO POR DATA PREVISTA" (mapa mental, literal).
 *
 * A lista era ordenada por data de criação, que não é como a logística pensa.
 * A Celeste organiza por DIA de entrega: "quem que vai na quarta-feira? pedido
 * 234 é o Vital, pedido 56 é o Elton". Agrupar por data espelha isso.
 *
 * Cargas SEM data prevista vão para um grupo próprio no fim — não somem da tela.
 */
export interface GrupoRomaneios<T> {
  /** ISO 'YYYY-MM-DD', ou null para o grupo "sem data". */
  data: string | null
  itens: T[]
}

export function agruparPorDataPrevista<T extends { data_prevista?: string | null }>(
  romaneios: T[],
): GrupoRomaneios<T>[] {
  const porData = new Map<string, T[]>()
  const semData: T[] = []
  for (const r of romaneios) {
    const d = r.data_prevista
    if (!d) semData.push(r)
    else {
      const lista = porData.get(d)
      if (lista) lista.push(r)
      else porData.set(d, [r])
    }
  }
  // Datas em ordem cronológica; comparação lexicográfica de ISO já é cronológica.
  const grupos: GrupoRomaneios<T>[] = [...porData.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([data, itens]) => ({ data, itens }))
  if (semData.length > 0) grupos.push({ data: null, itens: semData })
  return grupos
}

// ─── Ordem de entrega manual (mapa mental 7.1) ─────────────────────────────

/**
 * "A PESSOA PODE ESCOLHER OS PEDIDOS E A ORDEM DE ENTREGA" (mapa mental).
 *
 * Por que a ordem manual importa mais que a rota ótima (Kaique, na call):
 *   "Telha de 9m pra Jaguariúna e telha de 3m pra Campinas: a de 3m vai por cima,
 *    tenho que ir em Campinas primeiro. Não tem como fazer invertido."
 * Ou seja: a ordem é ditada pelo CARREGAMENTO, não só pela distância. O otimizador
 * de rota continua existindo — mas a pessoa manda.
 *
 * Move um item para cima/baixo e devolve a lista já renumerada (ordem 0..n-1).
 */
export function moverParada<T extends { pedido_id: string }>(
  paradas: T[],
  pedidoId: string,
  direcao: 'cima' | 'baixo',
): { itens: T[]; mudou: boolean } {
  const i = paradas.findIndex((p) => p.pedido_id === pedidoId)
  if (i < 0) return { itens: paradas, mudou: false }
  const j = direcao === 'cima' ? i - 1 : i + 1
  if (j < 0 || j >= paradas.length) return { itens: paradas, mudou: false } // já é a ponta
  const itens = [...paradas]
  ;[itens[i], itens[j]] = [itens[j], itens[i]]
  return { itens, mudou: true }
}
