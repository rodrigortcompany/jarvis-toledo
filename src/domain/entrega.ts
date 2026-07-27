/**
 * DATAS DE ENTREGA — a promessa do comercial × a realidade do PCP.
 *
 * ORIGEM (mapa mental 1.4 / 5.8 + call):
 *   Rodrigo: "a data prevista de entrega é do comercial ou do vendedor?"
 *   Kaique:  "Na verdade é uma previsão. Você pode colocar como DATA MÁXIMA DE ENTREGA,
 *            lá no Vendas. Data máxima dia 15 — você não pode passar do dia 15."
 *   E depois: "quando o PCP lança a data de produção, aí sim ele tem a data real:
 *            'vai ser entregue dia 27'. Não pode ser previsto."
 *
 * Daí os dois campos:
 *   data_maxima_entrega → PROMESSA (comercial, no fechamento da venda)
 *   data_prevista_pcp   → REALIDADE (PCP, ao mandar para produção) — é esta que vira
 *                         a mensagem ao cliente e volta para o vendedor acompanhar.
 *
 * Este módulo é puro: só compara datas em ISO (YYYY-MM-DD). Nada de Date/timezone —
 * comparação lexicográfica de ISO já é cronológica, e evita o clássico bug de fuso
 * que desloca o dia (lição registrada no projeto).
 */

const ISO = /^\d{4}-\d{2}-\d{2}$/

/** Data ISO válida? (formato + calendário real — rejeita 2026-02-31) */
export function ehDataISO(v: unknown): v is string {
  if (typeof v !== 'string' || !ISO.test(v)) return false
  const [a, m, d] = v.split('-').map(Number)
  if (m < 1 || m > 12 || d < 1) return false
  const ultimoDia = new Date(Date.UTC(a, m, 0)).getUTCDate()
  return d <= ultimoDia
}

/** Normaliza entrada de formulário: ISO válido ou null. */
export function normalizarData(v: unknown): string | null {
  return ehDataISO(v) ? v : null
}

/** Diferença em dias entre duas datas ISO (b − a). Positivo = b depois de a. */
export function diasEntre(a: string, b: string): number {
  const ms = Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)
  return Math.round(ms / 86_400_000)
}

export type AvaliacaoPrazo =
  | { situacao: 'SEM_MAXIMA' }
  | { situacao: 'SEM_PREVISTA' }
  | { situacao: 'DENTRO'; folga_dias: number }
  | { situacao: 'ESTOURA'; atraso_dias: number; aviso: string }

/**
 * O PCP está furando a promessa do comercial?
 * NÃO bloqueia — o Kaique nunca pediu bloqueio, e há casos legítimos (cliente
 * remarcou, chapa atrasou). Ele pediu que a informação apareça. Bloquear aqui
 * pararia a fábrica por um campo de data.
 */
export function avaliarPrazo(args: {
  data_maxima: string | null
  data_prevista: string | null
}): AvaliacaoPrazo {
  const maxima = normalizarData(args.data_maxima)
  const prevista = normalizarData(args.data_prevista)
  if (!maxima) return { situacao: 'SEM_MAXIMA' }
  if (!prevista) return { situacao: 'SEM_PREVISTA' }

  const delta = diasEntre(maxima, prevista)
  if (delta <= 0) return { situacao: 'DENTRO', folga_dias: Math.abs(delta) } // Math.abs evita -0
  return {
    situacao: 'ESTOURA',
    atraso_dias: delta,
    aviso: `Entrega prevista ${delta} ${delta === 1 ? 'dia' : 'dias'} depois da data máxima prometida ao cliente.`,
  }
}

// ─── Programação do PCP (trava PENDENTE → EM PRODUÇÃO) ─────────────────────

/**
 * ORIGEM (mapa mental 5.4, literal):
 *   "Quando Passar do Status -> Pendente para EM Produção: quem é do PCP tem que
 *    colocar QUAL DATA PREVISTA DE ENTREGA, E QUAL CAMINHÃO VAI CARREGAR"
 *   "Opção de RETIRADA PELO CLIENTE (quando selecionar Caminhão)"
 *
 * Kaique, na call: "ela só manda pra produção quando ela tem a data prevista.
 * Então daí trava." E o par data+caminhão é exatamente como a Celeste programa
 * hoje: "pedido 234 é o Vital, pedido 56 é o Elton".
 *
 * RETIRADA PELO CLIENTE dispensa o caminhão — mas não dispensa a data.
 */
export interface ProgramacaoPCP {
  data_prevista: string | null
  veiculo_id: string | null
  retirada_cliente: boolean
}

export type ResultadoProgramacao = { ok: true } | { ok: false; campo: 'data' | 'veiculo'; motivo: string }

export function validarProgramacaoPCP(p: ProgramacaoPCP): ResultadoProgramacao {
  if (!normalizarData(p.data_prevista)) {
    return { ok: false, campo: 'data', motivo: 'Informe a data prevista de entrega antes de mandar para produção.' }
  }
  if (p.retirada_cliente) return { ok: true } // cliente retira na fábrica: sem caminhão
  if (!p.veiculo_id) {
    return { ok: false, campo: 'veiculo', motivo: 'Escolha o caminhão que vai carregar (ou marque retirada pelo cliente).' }
  }
  return { ok: true }
}

const DIAS = ['DOMINGO', 'SEGUNDA-FEIRA', 'TERÇA-FEIRA', 'QUARTA-FEIRA', 'QUINTA-FEIRA', 'SEXTA-FEIRA', 'SÁBADO'] as const

/**
 * Data no formato que o Kaique pediu para a logística (mapa mental 7.3):
 * "COLOCAR DATA NO FORMATO (QUINTA-FEIRA 21/07/26) nesse tipo".
 * O dia da semana na frente é o que o motorista lê de relance.
 */
export function dataPorExtenso(iso: string | null): string {
  if (!ehDataISO(iso)) return '—'
  const [a, m, d] = iso.split('-').map(Number)
  const diaSemana = DIAS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()]
  const dd = String(d).padStart(2, '0')
  const mm = String(m).padStart(2, '0')
  return `${diaSemana} ${dd}/${mm}/${String(a).slice(-2)}`
}
