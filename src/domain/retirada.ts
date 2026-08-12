/**
 * CLIENTE RETIRA NA FÁBRICA — a fila de quem vem buscar, e o desfecho.
 *
 * Regra do Rodrigo (12/08/2026): "deixa em Romaneio (Cliente Retira) e uma
 * confirmação se retirou ou não".
 *
 * O pedido de retirada NÃO passa pela régua do caminhão
 * (MONTANDO → CARREGANDO → EM_ROTA → ENTREGUE): ele não sai de carro, não tem
 * endereço, não tem frete. Até 11/08/2026 ele era jogado num romaneio automático
 * assim mesmo e ficava preso lá para sempre; a correção o tirou da carga — e
 * então ele passou a não ter desfecho NENHUM, o que é o outro extremo do mesmo
 * problema: a fábrica sem como dizer que o cliente veio buscar.
 *
 * Esta é a régua própria dele: aguardando → retirado (ou não retirado, que volta
 * para a fila quando o cliente aparecer).
 *
 * SEM I/O: recebe valores e devolve decisão.
 */

export type StatusRetirada = 'AGUARDANDO' | 'RETIRADO' | 'NAO_RETIRADO'

export type ResultadoRetirada = { ok: true } | { ok: false; motivo: string }

/**
 * Em que pé está a retirada deste pedido.
 *
 * ⚠️ `RETIRADO` sem data é dado meio gravado, e conta como AGUARDANDO. Errar
 * para "ainda está aqui" custa uma conferência no galpão; errar para "o cliente
 * levou" faz a fábrica procurar mercadoria que nunca saiu, e ninguém achar.
 */
export function situacaoRetirada(p: {
  retirado_em: string | null | undefined
  retirada_status: string | null | undefined
}): StatusRetirada {
  if (p.retirada_status === 'NAO_RETIRADO') return 'NAO_RETIRADO'
  if (p.retirada_status === 'RETIRADO' && p.retirado_em) return 'RETIRADO'
  return 'AGUARDANDO'
}

/** Papéis que tocam a expedição. Admin sempre. */
const CONFIRMAM: string[] = ['admin', 'logistica', 'pcp']

/**
 * Esta pessoa pode confirmar a retirada deste pedido, neste estado?
 *
 * ⚠️ Confirmar DUAS vezes não é engano inofensivo: a segunda reescreveria a data
 * e a pessoa da primeira, apagando quem de fato entregou a mercadoria. Quem já
 * saiu, saiu.
 *
 * Quem não retirou ontem pode retirar hoje — esse volta para a fila.
 */
export function podeConfirmarRetirada(
  quem: { papel: string },
  situacao: StatusRetirada,
): ResultadoRetirada {
  if (!CONFIRMAM.includes(quem.papel)) {
    return { ok: false, motivo: 'Sem permissão: quem confirma retirada é a logística, o PCP ou um administrador.' }
  }
  if (situacao === 'RETIRADO') {
    return { ok: false, motivo: 'Este pedido já foi retirado — a baixa não se repete.' }
  }
  return { ok: true }
}

export function rotuloRetirada(s: StatusRetirada): string {
  if (s === 'RETIRADO') return 'Retirado pelo cliente'
  if (s === 'NAO_RETIRADO') return 'Não retirou — segue pendente'
  return 'Aguardando o cliente buscar'
}
