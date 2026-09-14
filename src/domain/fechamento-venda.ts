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

import { AVISO_CARTAO_SEM_PAPEL, AVISO_PARCELAMENTO_FORA_DA_TABELA, cartaoAceitaTabela, parcelamentoPermitido } from '@/domain/taxa-cartao'
import type { TabelaPreco } from '@/domain/tabela-preco'

export type ResultadoFechamento = { ok: true } | { ok: false; motivo: string }

export interface DadosDoFechamento {
  forma_pagamento: string | null | undefined
  entrada_valor: number | null | undefined
  /** Total do orçamento — é contra ele que a entrada é conferida. */
  valor_total: number | null | undefined
  /**
   * Em quantas vezes o saldo vai no link. Obrigatório quando a forma é CARTAO —
   * é dele que sai a taxa. Ver `domain/taxa-cartao.ts`.
   */
  cartao_parcelas?: number | null
  /**
   * A tabela do orçamento. 🔴 OBRIGATÓRIA de propósito: cartão é sempre com
   * papel, e um campo opcional deixaria passar sem conferência quem esquecesse
   * de mandá-la — foi exatamente assim que a regra ficou sem efeito de 31/08 a
   * 10/09, escrita e sem ninguém que a chamasse.
   */
  tabela: TabelaPreco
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

  // 🔴 CARTÃO SEM PARCELAMENTO NÃO É CONDIÇÃO, É METADE DE UMA.
  //
  // A taxa da operadora sai do número de vezes (domain/taxa-cartao). Fechar sem
  // ele deixaria a venda sem o valor do link, e alguém teria que arbitrar depois
  // — provavelmente na hora de cobrar, com o cliente esperando.
  //
  // ⚠️ A comparação é com o enum de `forma-pagamento.ts`, que grava 'CARTAO' sem
  // acento. O que chega aqui vem do Select da tela, não de texto livre.
  if (forma.toUpperCase() === 'CARTAO') {
    // 🔴 A TABELA VEM ANTES DO PARCELAMENTO. Em orçamento sem papel o que
    // precisa mudar é a tabela; pedir as vezes primeiro faria a vendedora
    // escolher 5x para só então descobrir que cartão não vale ali.
    if (!cartaoAceitaTabela(d.tabela)) return { ok: false, motivo: AVISO_CARTAO_SEM_PAPEL }
    const parcelas = d.cartao_parcelas
    if (parcelas == null) {
      return { ok: false, motivo: 'No cartão, informe em quantas vezes o saldo será parcelado.' }
    }
    // 🔴 A TABELA DA TOLEDO, não a da operadora (14/09/2026): a operadora
    // cobraria 5x, mas 5x não está na tabela de juros do cliente.
    if (!parcelamentoPermitido(Number(parcelas))) {
      return { ok: false, motivo: AVISO_PARCELAMENTO_FORA_DA_TABELA }
    }
  }

  return { ok: true }
}

/**
 * 🔴 QUEM LIBERA PARA PRODUÇÃO É QUEM TEM A PERMISSÃO, NUNCA UM NOME NO CÓDIGO.
 *
 * O Rodrigo citou "Kaique ou Jefferson ou o financeiro" (11/08/2026). O
 * Jefferson não existe como usuário — e amarrar código a nome de gente obriga a
 * mexer em código toda vez que alguém entra, sai ou muda de função. Cadastrar a
 * pessoa e marcar `libera_producao` resolve sem deploy.
 *
 * ⚠️ FLAG PRÓPRIA, e não `aprova_desconto`. A primeira versão disto reusava a
 * flag do desconto "porque as duas são aprovação" — e não são: aprovar desconto
 * é decisão COMERCIAL sobre margem; liberar produção é decisão FINANCEIRA sobre
 * caixa. Marcar alguém para aprovar preço lhe daria, de carona, o poder de
 * mandar a fábrica produzir antes de o dinheiro cair. Ninguém decidiu isso.
 */
export function podeLiberarProducao(quem: {
  papel: string
  libera_producao?: boolean | null
}): boolean {
  // 🔴 VENDEDORA NUNCA LIBERA, NEM COM A FLAG MARCADA.
  //
  // Liberar é dizer "o dinheiro entrou, pode produzir" sobre a venda que ela
  // mesma fechou — é o vendedor conferindo o próprio caixa. Sem esta linha, a
  // proteção seria só a flag estar desmarcada hoje: um clique bem-intencionado
  // na tela de permissões abriria o buraco, e ninguém ligaria uma coisa à outra.
  // Segurança por configuração ausente não é segurança.
  if (quem.papel === 'vendedor') return false
  return quem.papel === 'admin' || quem.papel === 'financeiro' || Boolean(quem.libera_producao)
}

// `situacaoDoFechamento` foi removida antes de nascer morta: ela devolvia
// AGUARDANDO/LIBERADO exatamente como `situacaoLiberacao` (domain/crm), que já
// está ligada no card há semanas. Duas funções decidindo a cor do mesmo card é
// como as duas telas de painel comercial começaram — e custou uma fusão.
