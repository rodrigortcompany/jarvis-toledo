// Transições de status + gate de pagamento — PLANO 1.3 (PEDIDO/EVENTO_STATUS) e 3.4.
// "Deu OK e foi pago, já vai para o PCP" (call 09:25) — pagamento é pré-condição.
// Toda violação: bloqueio OU alerta com override registrado em EVENTO_STATUS.

export type StatusPagamento = 'PENDENTE' | 'PARCIAL' | 'PAGO'
export type StatusOP = 'PENDENTE' | 'EM_PRODUCAO' | 'FINALIZADO'

const TRANSICOES_OP: Record<StatusOP, StatusOP[]> = {
  PENDENTE: ['EM_PRODUCAO'],
  EM_PRODUCAO: ['FINALIZADO', 'PENDENTE'], // voltar pra fila é permitido (erro operacional)
  FINALIZADO: [],
}

export type ResultadoTransicao =
  | { ok: true }
  | { ok: false; motivo: string; permite_override: boolean }

/**
 * Pedido pode entrar na fila do PCP?
 * Gates, na ordem: consumo calculável → PAGO → LIBERADO PELO FINANCEIRO.
 *
 * A liberação (mapa mental 1.2) é o passo humano que o Kaique pediu entre o VENDIDO
 * e o PCP: "às vezes o cara manda o PDF fake; cliente que compra e paga depois, ou
 * está esperando cair na conta — não vou liberar a produção". Pagar não basta:
 * alguém do financeiro (ou Kaique/Jefferson) confirma que o dinheiro entrou.
 *
 * `liberado` é opcional para não quebrar chamadores antigos: ausente = não checa.
 */
export function podeEntrarFilaPCP(args: {
  status_pagamento: StatusPagamento
  /**
   * Existe COMO calcular o consumo deste pedido — por RECEITA cadastrada ou,
   * quando ela falta, pela COMPOSIÇÃO do produto (mesma fonte que já faz o
   * preço e o peso; ver `domain/composicao-telha.consumoDaComposicao`).
   *
   * O nome ficou `receita_existe` por compatibilidade com quem já chama esta
   * função — o que o gate protege não é a existência de uma linha na tabela de
   * receita, é saber QUANTO consome. Falso quer dizer que NENHUM dos dois
   * caminhos fechou: aí sim não dá para fabricar sem saber o que baixa do
   * estoque.
   */
  receita_existe: boolean
  liberado?: boolean
}): ResultadoTransicao {
  if (!args.receita_existe) {
    return {
      ok: false,
      motivo: 'Produto sem receita cadastrada e sem composição que calcule o consumo',
      permite_override: false,
    }
  }
  if (args.status_pagamento !== 'PAGO') {
    return {
      ok: false,
      motivo: `Pagamento ${args.status_pagamento} — pedido só entra no PCP após PAGO`,
      permite_override: true, // liberação com override registrado (quem, quando, por quê)
    }
  }
  if (args.liberado === false) {
    return {
      ok: false,
      motivo: 'Aguardando liberação do financeiro — confirme o recebimento antes de produzir',
      permite_override: true, // admin pode forçar, mas fica registrado quem forçou
    }
  }
  return { ok: true }
}

/** Transição de OP no Kanban. */
export function podeTransicionarOP(de: StatusOP, para: StatusOP): ResultadoTransicao {
  if (TRANSICOES_OP[de].includes(para)) return { ok: true }
  return { ok: false, motivo: `Transição ${de} → ${para} não permitida`, permite_override: false }
}

export interface EventoStatus {
  entidade: string
  entidade_id: string
  de: string
  para: string
  usuario_id: string
  motivo?: string | null
  override_validacao?: boolean
}

/** Monta o registro de EVENTO_STATUS (histórico + auditoria de overrides). */
export function montarEvento(e: EventoStatus): EventoStatus & { ts: string } {
  return { ...e, ts: new Date().toISOString() }
}
