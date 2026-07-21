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
