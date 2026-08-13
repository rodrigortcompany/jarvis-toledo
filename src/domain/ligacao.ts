/**
 * LIGAÇÕES VIA API4COM — o que aconteceu na chamada, em português.
 *
 * PEDIDO (Rodrigo, 05/08/2026): "precisamos integrar API4COM para ligações
 * dentro do sistema, e ainda ficar registrado (ligações, quem ligou, quem
 * desligou, etc)."
 *
 * COMO FUNCIONA (docs developers.api4com.com): o sistema chama
 * `POST /api/v1/dialer` com o RAMAL da vendedora e o telefone do lead. A
 * central toca primeiro no ramal dela; quando ela atende, disca para o cliente.
 * Depois chegam os webhooks `channel-answer` e `channel-hangup` com o mesmo id.
 *
 * ⚠️ SEM I/O AQUI. Este módulo só traduz e calcula — quem fala com a API é a
 * server action, quem grava é o webhook.
 */

export type StatusLigacao = 'DISCANDO' | 'ATENDIDA' | 'ENCERRADA' | 'FALHOU'

export const ROTULO_STATUS: Record<StatusLigacao, string> = {
  DISCANDO: 'Discando',
  ATENDIDA: 'Em ligação',
  ENCERRADA: 'Encerrada',
  FALHOU: 'Não completou',
}

// ─── Telefone ───────────────────────────────────────────────────────────────

/**
 * Telefone no formato que a central aceita: `+55` + DDD + número.
 *
 * ⚠️ O CADASTRO É BAGUNÇADO POR NATUREZA — o mesmo cliente aparece como
 * "(19) 99909-0592", "19999090592" e "+55 19 99909-0592". Discar o texto cru
 * daria "número inexistente" numas e funcionaria noutras, sem padrão visível
 * para quem usa.
 *
 * `null` quando não dá para discar com segurança. Melhor o botão nascer
 * desabilitado que a vendedora ouvir "número inválido" na frente do cliente.
 */
export function telefoneParaDiscagem(bruto: string | null | undefined): string | null {
  let d = String(bruto ?? '').replace(/\D/g, '')
  if (!d) return null
  // DDI já veio: tira para revalidar o miolo e devolve no formato canônico.
  if (d.length > 11 && d.startsWith('55')) d = d.slice(2)
  // 10 = fixo com DDD, 11 = celular com DDD. Sem DDD não se disca: o número
  // de outro estado tocaria em alguém aleatório na cidade da fábrica.
  if (d.length !== 10 && d.length !== 11) return null
  const ddd = Number(d.slice(0, 2))
  if (!Number.isFinite(ddd) || ddd < 11 || ddd > 99) return null
  // Celular brasileiro começa com 9 depois do DDD; fixo nunca começa com 0/1.
  if (d.length === 11 && d[2] !== '9') return null
  if (d.length === 10 && (d[2] === '0' || d[2] === '1')) return null
  return `+55${d}`
}

/** Dá para ligar para este contato? */
export function podeLigar(telefone: string | null | undefined, ramal: string | null | undefined): boolean {
  return telefoneParaDiscagem(telefone) != null && Boolean(String(ramal ?? '').trim())
}

/**
 * Quem está sem ramal — e portanto NÃO consegue ligar pelo sistema.
 *
 * ⚠️ Campo em branco não é estado neutro aqui: é uma pessoa que vai descobrir
 * o problema no meio do atendimento, com o cliente na linha. A tela de
 * Vendedoras usa isto para cobrar o cadastro em vez de deixar a coluna vazia.
 */
export function semRamal(pessoas: { user_id: string; ramal_api4com: string | null | undefined }[]): string[] {
  return pessoas.filter((p) => !String(p.ramal_api4com ?? '').trim()).map((p) => p.user_id)
}

/**
 * A central não RESPONDEU (rede, timeout) — diferente de ter recusado.
 *
 * 🔴 Rodrigo, 13/08/2026: a tela mostrou "Não consegui falar com a central (The
 * operation was aborted due to timeout)". Quem lê isso procura defeito no
 * sistema. O que costuma estar acontecendo é outra coisa: a central toca no
 * ramal ANTES de discar para o cliente e, com o discador fechado, ela fica
 * pendurada esperando um telefone que nunca vai tocar — até estourar o tempo.
 *
 * Por isso a mensagem do timeout aponta para o discador, e não para a rede:
 * é a causa provável e é a única que a pessoa na tela consegue resolver
 * sozinha. `traduzirErroCentral` cuida do caso em que a central RESPONDE.
 */
export function traduzirFalhaDeRede(motivo: string | null | undefined): string {
  const m = String(motivo ?? '').toLowerCase()
  if (m.includes('abort') || m.includes('timeout')) {
    return 'A central não respondeu a tempo. Quase sempre é o discador fechado: olhe a bolinha no canto inferior esquerdo — ela precisa estar VERDE ("Pronto para ligar"). Se estiver vermelha, recarregue a página e tente de novo.'
  }
  return 'Não consegui falar com a central da API4COM. Tente de novo em alguns segundos; se insistir, avise o Kaique.'
}

// ─── Fim da chamada ─────────────────────────────────────────────────────────

/**
 * `hangupCause` da central traduzido para o que a vendedora entende.
 *
 * ⚠️ "NORMAL_CLEARING" com duração 0 NÃO é conversa: é a chamada que completou
 * tecnicamente e ninguém falou nada. Tratar como "encerrada" faria o histórico
 * mostrar dez ligações "normais" para um cliente que nunca atendeu.
 */
export function motivoDoFim(hangupCause: string | null | undefined, duracaoSeg: number | null | undefined): string {
  const c = String(hangupCause ?? '').toUpperCase().trim()
  const d = Number(duracaoSeg)
  const houveConversa = Number.isFinite(d) && d > 0

  switch (c) {
    case 'NORMAL_CLEARING':
      return houveConversa ? 'Conversa encerrada' : 'Completou, mas ninguém falou'
    case 'USER_BUSY':
      return 'Ocupado'
    case 'NO_ANSWER':
    case 'NO_USER_RESPONSE':
    case 'ORIGINATOR_CANCEL':
      return 'Não atendeu'
    case 'CALL_REJECTED':
      return 'Recusada'
    case 'UNALLOCATED_NUMBER':
    case 'INVALID_NUMBER_FORMAT':
    case 'NUMBER_CHANGED':
      // Visto em produção 07/08/2026: a operadora devolve NUMBER_CHANGED
      // quando o número não existe mais na base dela.
      return 'Número inexistente ou mudou'
    case 'NORMAL_TEMPORARY_FAILURE':
    case 'NETWORK_OUT_OF_ORDER':
      return 'Falha na linha'
    default:
      return c ? `Encerrada (${c})` : 'Encerrada'
  }
}

/**
 * A chamada virou conversa?
 *
 * É o que separa "liguei" de "falei" no relatório — e é a diferença entre
 * uma vendedora que trabalhou o lead e uma que só apertou o botão.
 */
export function houveConversa(status: StatusLigacao, duracaoSeg: number | null | undefined): boolean {
  const d = Number(duracaoSeg)
  return status === 'ENCERRADA' && Number.isFinite(d) && d > 0
}

/** `125` → `2 min 5 s`. Para o histórico, onde o segundo cru não diz nada. */
export function duracaoPorExtenso(seg: number | null | undefined): string {
  const s = Number(seg)
  if (!Number.isFinite(s) || s <= 0) return '—'
  const m = Math.floor(s / 60)
  const r = Math.round(s % 60)
  if (m === 0) return `${r} s`
  return r === 0 ? `${m} min` : `${m} min ${r} s`
}

// ─── Webhook ────────────────────────────────────────────────────────────────

/** Corpo do webhook (v1.4) — só o que este sistema usa. */
export interface WebhookApi4com {
  eventType?: string
  id?: string
  direction?: string
  caller?: string
  called?: string
  answeredAt?: string | null
  endedAt?: string | null
  duration?: number | string | null
  hangupCause?: string | null
  hangupCauseCode?: string | null
  recordUrl?: string | null
  metadata?: { negocioId?: string | null; usuarioId?: string; gateway?: string; ligacaoId?: string } | null
}

export interface AtualizacaoLigacao {
  status: StatusLigacao
  atendida_em: string | null
  encerrada_em: string | null
  duracao_seg: number | null
  hangup_causa: string | null
  hangup_codigo: string | null
  gravacao_url: string | null
}

/**
 * O que gravar quando o webhook chega. `null` = evento que não interessa.
 *
 * ⚠️ Data da central vem como `2025-01-01 00:00:00`, SEM fuso. Interpretar como
 * UTC jogaria a ligação três horas para frente no histórico. A central é
 * brasileira, então o horário é de Brasília — e é assim que ele é carimbado.
 */
export function aplicarWebhook(w: WebhookApi4com): AtualizacaoLigacao | null {
  const tipo = String(w.eventType ?? '').toLowerCase()
  if (tipo !== 'channel-answer' && tipo !== 'channel-hangup') return null

  const emISO = (s: string | null | undefined): string | null => {
    const t = String(s ?? '').trim()
    if (!t) return null
    // Já tem fuso ou T? Confia. Senão, carimba -03:00.
    if (/[zZ]|[+-]\d{2}:?\d{2}$/.test(t)) return t
    return `${t.replace(' ', 'T')}-03:00`
  }

  if (tipo === 'channel-answer') {
    return {
      status: 'ATENDIDA',
      atendida_em: emISO(w.answeredAt) ?? new Date().toISOString(),
      encerrada_em: null,
      duracao_seg: null,
      hangup_causa: null,
      hangup_codigo: null,
      gravacao_url: null,
    }
  }

  const dur = Number(w.duration)
  const duracao = Number.isFinite(dur) && dur >= 0 ? Math.round(dur) : null
  // Sem atendimento e sem duração = não completou. É o que separa a ligação
  // que virou conversa da que só tocou.
  const atendeu = Boolean(w.answeredAt) || (duracao != null && duracao > 0)

  return {
    status: atendeu ? 'ENCERRADA' : 'FALHOU',
    atendida_em: emISO(w.answeredAt),
    encerrada_em: emISO(w.endedAt) ?? new Date().toISOString(),
    duracao_seg: duracao,
    hangup_causa: w.hangupCause ?? null,
    hangup_codigo: w.hangupCauseCode != null ? String(w.hangupCauseCode) : null,
    gravacao_url: w.recordUrl ?? null,
  }
}

// ─── Erros da central ───────────────────────────────────────────────────────

/**
 * Mensagem da API4COM traduzida para o que a vendedora precisa FAZER.
 *
 * 🔴 Descoberto testando a API em 07/08/2026 (Rodrigo: "deu recusa de
 * Ligação"). A central devolve `422` com um texto curto em inglês que não
 * chega a lugar nenhum sozinho:
 *
 *   "extension not found"  → o ramal não existe nessa conta
 *   "user not registered"  → o ramal existe, mas o WEBPHONE ESTÁ FECHADO
 *
 * ⚠️ O SEGUNDO É O CASO COMUM E NÃO ESTÁ NA DOCUMENTAÇÃO. A central toca no
 * ramal antes de discar para o cliente — se o softphone não estiver aberto e
 * conectado, não existe telefone para tocar. Mostrar só "HTTP 422" mandava a
 * pessoa procurar defeito no sistema quando bastava abrir o webphone.
 */
export function traduzirErroCentral(mensagem: string | null | undefined, http?: number): string {
  const m = String(mensagem ?? '').toLowerCase().trim()

  if (m.includes('not registered')) {
    return 'O discador ainda não conectou. Olhe a bolinha no canto inferior esquerdo: ela precisa estar VERDE ("Pronto para ligar"). Se estiver vermelha, recarregue a página.'
  }
  if (m.includes('extension not found')) {
    return 'Seu ramal não existe na central. Confira o número em Cadências & Vendedoras (ou peça ao Kaique para criar o ramal na API4COM).'
  }
  if (m.includes('balance') || m.includes('credit') || m.includes('saldo')) {
    return 'A conta da API4COM está sem saldo para completar a ligação.'
  }
  if (m.includes('invalid') && m.includes('phone')) {
    return 'A central não aceitou este número. Confira o telefone do contato.'
  }
  if (m.includes('blocked') || m.includes('forbidden')) {
    return 'A central bloqueou esta ligação. Fale com o suporte da API4COM.'
  }
  if (http === 401 || http === 403) {
    return 'O token da API4COM foi recusado. Um administrador precisa conferir em Configurações › Integrações.'
  }
  // Desconhecido: mostra o texto original em vez de engolir — é o que permite
  // descobrir o próximo caso sem precisar de log.
  return mensagem ? `A central recusou: ${mensagem}` : `A central recusou a ligação${http ? ` (HTTP ${http})` : ''}.`
}

// ─── Como a ligação aparece no histórico ────────────────────────────────────
//
// FORMATO (Rodrigo, 07/08/2026): "precisa ficar nesse estilo o histórico" —
// print do Pipedrive. A frase inteira numa linha, com hora de atendimento e de
// encerramento, e a gravação numa faixa própria com a duração no relógio.
//
// ⚠️ Vale copiar porque a frase RESPONDE sem exigir leitura de tabela: quem bate
// o olho já sabe se falaram, quando e por quanto tempo. Uma grade de colunas
// obriga a cruzar cabeçalho com valor toda vez.

/** `19998590592` → `(19) 99859-6412`. Número curto ou estranho sai como veio. */
export function telefoneBonito(bruto: string | null | undefined): string {
  const d = String(bruto ?? '').replace(/\D/g, '').replace(/^55/, '')
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return String(bruto ?? '').trim() || '—'
}

/** `07/08/2026 09:40:59` — no fuso da fábrica, com segundos. */
export function dataHoraCompleta(iso: string | null | undefined): string | null {
  const t = String(iso ?? '').trim()
  if (!t) return null
  const d = new Date(t)
  if (Number.isNaN(d.getTime())) return null
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).format(d).replace(',', '')
}

/**
 * `Hoje às 09:40` · `Ontem às 17:22` · `05/08 às 14:10`.
 *
 * Recebe `hojeISO` (YYYY-MM-DD no fuso da fábrica) em vez de olhar o relógio:
 * função pura testa sem depender do dia em que roda.
 */
export function quandoFoi(iso: string | null | undefined, hojeISO: string): string | null {
  const t = String(iso ?? '').trim()
  if (!t) return null
  const d = new Date(t)
  if (Number.isNaN(d.getTime())) return null

  const fmt = (o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', ...o }).format(d)
  const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d)
  const hora = fmt({ hour: '2-digit', minute: '2-digit' })

  if (dia === hojeISO) return `Hoje às ${hora}`
  const ontem = new Date(`${hojeISO}T12:00:00-03:00`)
  ontem.setDate(ontem.getDate() - 1)
  const ontemISO = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(ontem)
  if (dia === ontemISO) return `Ontem às ${hora}`
  return `${fmt({ day: '2-digit', month: '2-digit' })} às ${hora}`
}

/** `93` → `00:01:33`. O formato de relógio que o pessoal já lê no Pipedrive. */
export function duracaoRelogio(seg: number | null | undefined): string {
  const s = Number(seg)
  if (!Number.isFinite(s) || s < 0) return '00:00:00'
  const n = Math.round(s)
  const p = (x: number) => String(x).padStart(2, '0')
  return `${p(Math.floor(n / 3600))}:${p(Math.floor((n % 3600) / 60))}:${p(n % 60)}`
}

/**
 * A frase do histórico, inteira.
 *
 * ⚠️ MUDA COM O QUE ACONTECEU, não só com o status. "Atendida às X e encerrada
 * às Y" só faz sentido quando houve conversa; para quem não atendeu, dizer
 * "encerrada" seria descrever um silêncio como se fosse ligação.
 */
export function fraseDaLigacao(l: {
  telefone: string | null | undefined
  status: StatusLigacao
  atendida_em?: string | null
  encerrada_em?: string | null
  duracao_seg?: number | null
  hangup_causa?: string | null
}): string {
  const numero = telefoneBonito(l.telefone)
  if (l.status === 'DISCANDO') return `Ligação para ${numero} — chamando…`
  if (l.status === 'ATENDIDA') return `Ligação para ${numero} em andamento`

  const atendeu = houveConversa(l.status, l.duracao_seg)
  // Formato do Pipedrive, que o pessoal já lê (Rodrigo, 07/08/2026): a frase
  // diz o QUE aconteceu e o PORQUÊ na mesma linha.
  if (!atendeu) return `Ligação para ${numero} não foi atendida pelo seguinte motivo: ${motivoDoFim(l.hangup_causa, l.duracao_seg)}`

  const ini = dataHoraCompleta(l.atendida_em)
  const fim = dataHoraCompleta(l.encerrada_em)
  if (ini && fim) return `Ligação para ${numero} atendida às ${ini} e encerrada às ${fim}`
  if (ini) return `Ligação para ${numero} atendida às ${ini}`
  return `Ligação para ${numero} concluída`
}
