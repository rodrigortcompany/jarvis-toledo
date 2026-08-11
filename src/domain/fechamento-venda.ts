/**
 * FECHAMENTO DA VENDA — o que a vendedora informa ao marcar GANHO, e quem
 * aprova depois.
 *
 * Régua descrita pelo Rodrigo (11/08/2026):
 *
 *   Novo lead → Em orçamento (automático, ao anexar produto com valor)
 *   → vendedora move para GANHO, informando forma de pagamento e entrada
 *   → card AMARELO, aguardando aprovação
 *   → Kaique, financeiro ou quem tiver a permissão aprova
 *   → sai do amarelo e entra no PCP para produzir
 *
 * ⚠️ A aprovação vive na PERMISSÃO, não em nome de pessoa — ver
 * `podeAprovarFechamento`.
 *
 * SEM I/O: recebe valores e devolve decisão.
 */

import { podeAprovarDesconto } from '@/domain/aprovacao-desconto'

export type ResultadoFechamento = { ok: true } | { ok: false; motivo: string }

export interface DadosDoFechamento {
  forma_pagamento: string | null | undefined
  entrada_valor: number | null | undefined
  /** Total do orçamento — é contra ele que a entrada é conferida. */
  valor_total: number | null | undefined
}

const n = (v: unknown): number => {
  const x = typeof v === 'number' ? v : Number(v ?? 0)
  return Number.isFinite(x) ? x : 0
}

/**
 * A venda pode ser fechada com estes dados?
 *
 * Entrada ZERO é resposta válida — há venda sem entrada. O que não passa é
 * entrada MAIOR que o total: isso é digitação, não negócio, e gravá-la criaria
 * saldo negativo a receber, fazendo o financeiro cobrar valor que o cliente já
 * pagou a mais.
 */
export function validarFechamento(d: DadosDoFechamento): ResultadoFechamento {
  const forma = String(d.forma_pagamento ?? '').trim()
  if (!forma) return { ok: false, motivo: 'Informe a forma de pagamento para fechar a venda.' }

  // Sem documento não há total contra o que conferir a entrada — e uma venda
  // ganha sem orçamento não tem o que mandar para a produção.
  if (d.valor_total == null) {
    return { ok: false, motivo: 'Esta venda ainda não tem orçamento com valor. Anexe os produtos antes de marcar Ganho.' }
  }

  const entrada = n(d.entrada_valor)
  if (entrada < 0) return { ok: false, motivo: 'A entrada não pode ser negativa.' }

  const total = n(d.valor_total)
  if (entrada > total) {
    return { ok: false, motivo: `Entrada de R$ ${entrada.toFixed(2)} é maior que o total da venda (R$ ${total.toFixed(2)}).` }
  }

  return { ok: true }
}

/**
 * 🔴 QUEM APROVA É QUEM TEM A PERMISSÃO, NUNCA UM NOME NO CÓDIGO.
 *
 * O Rodrigo citou "Kaique ou Jefferson ou o financeiro". O Jefferson não existe
 * como usuário — e amarrar código a nome de gente obriga a mexer em código toda
 * vez que alguém entra, sai ou muda de função. Cadastrar a pessoa e marcar a
 * flag `aprova_desconto` no perfil dela resolve sem deploy.
 *
 * Reusa a regra da aprovação de desconto, que já existia. Duas regras de "quem
 * manda" divergiriam no primeiro dia em que alguém mudasse uma só.
 */
export function podeAprovarFechamento(quem: { papel: string; aprova_desconto?: boolean | null }): boolean {
  return podeAprovarDesconto(quem)
}

export type SituacaoFechamento = 'N_A' | 'SEM_REGISTRO' | 'AGUARDANDO' | 'LIBERADO'

/**
 * Em que pé está a venda ganha — é isto que pinta o card.
 *
 * ⚠️ `SEM_REGISTRO` é a venda ganha que não passou por este fluxo: veio de antes
 * da regra, ou entrou pela importação do ERP. Ela não pode aparecer como
 * "aguardando aprovação", porque ninguém pediu aprovação nenhuma — mas também
 * não está liberada. Chamar as duas coisas de amarelo encheria a fila de
 * aprovação com trabalho que não existe.
 */
export function situacaoDoFechamento(v: {
  etapa: string
  fechadoEm: string | null
  liberadoEm: string | null
}): SituacaoFechamento {
  if (v.etapa !== 'VENDIDO') return 'N_A'
  if (v.liberadoEm) return 'LIBERADO'
  return v.fechadoEm ? 'AGUARDANDO' : 'SEM_REGISTRO'
}
