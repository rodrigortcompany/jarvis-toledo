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
      return 'Número inexistente'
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
