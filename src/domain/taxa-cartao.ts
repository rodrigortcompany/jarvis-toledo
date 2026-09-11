/**
 * CONDIÇÃO DE PAGAMENTO COM CARTÃO — a entrada em PIX, o saldo no link, e o juro
 * que o COMPRADOR paga por parcelar.
 *
 * 🔴 A REGRA, confirmada pelo Kaique por WhatsApp em 31/08/2026:
 *
 *     "Isso acrescenta no preço."
 *     "Até 5 máximo."
 *
 * O adicional do parcelamento é **por conta do comprador** — é juro, e entra no
 * preço. E o parcelamento vai **até 5 vezes**, não até 12.
 *
 * Isso confirma o que ele já tinha ditado na call de 18/08 (`35:16`): *"já puxa
 * o preço com nota fiscal, e aí MAIS a porcentagem... ela tem que pegar o saldo
 * e fazer vezes a taxa do cartão."*
 *
 * ⚠️ HOUVE UMA VERSÃO SEM REPASSE, no dia 31/08, antes da confirmação do
 * Kaique. Ela foi substituída por esta. Se aparecer código ou documento falando
 * em "a taxa é custo da Toledo, não repassada", é daquela versão e está velho.
 *
 * O resto da condição vem da mesma call:
 *
 * 1. **Cartão implica preço COM NOTA.** Não há venda no cartão sem nota — o
 *    dinheiro entra rastreado pela operadora. Quem confere é
 *    `cartaoAceitaTabela` — até 10/09 isto era só texto (ver a nota lá).
 * 2. **Sempre 40% de entrada em PIX**, na conta da Toledo, e o saldo no link.
 * 3. **O juro incide sobre o SALDO**, não sobre o total: a entrada é PIX e não
 *    passa pela operadora, então não há custo a repassar sobre ela.
 * 4. **A nota é 100% do valor**, não só da parte parcelada.
 *
 * ─── OS DOIS NÚMEROS QUE NÃO SÃO O MESMO ────────────────────────────────────
 *
 * Repassar a taxa cria duas grandezas parecidas que muita gente confunde, e
 * confundi-las custa dinheiro:
 *
 *   `acrescimoDoCliente` = saldo × taxa
 *      O juro cobrado. É a conta do Kaique, e é o que vai no link.
 *
 *   `retencaoDaOperadora` = (saldo + acréscimo) × taxa
 *      O que a Pagar.me de fato retém — ela cobra sobre o valor PASSADO no
 *      cartão, que já inclui o juro. Sempre MAIOR que o acréscimo.
 *
 * A diferença entre os dois é pequena por venda (R$ 43,96 num saldo de R$ 6.000
 * a 8,56%) e é real: a Toledo não recompõe o saldo inteiro. Não "consertei" a
 * conta do Kaique — a regra é dele e ele confere por ela — mas os dois números
 * ficam expostos, porque uma diferença invisível por venda vira surpresa no
 * fechamento do mês.
 *
 * ⚠️ SEM I/O. Recebe números, devolve a condição.
 */

import { comNfDe, type TabelaPreco } from '@/domain/tabela-preco'

/**
 * CUSTO EFETIVO TOTAL da proposta Pagar.me **D2**, emitida para TOLEDO METAIS
 * (CNPJ 31.648.689/0001-99).
 *
 * O CET é o que o PDF chama de "combinação das taxas de MDR e antecipação
 * automática" — já inclui o custo de receber em D+2 em vez de esperar o
 * parcelamento cair. É o número certo para formar preço, e não o MDR puro
 * (2,76% / 3,20% / 3,44%), que sozinho ignora a antecipação contratada.
 *
 * ⚠️ A TABELA VAI ATÉ 12x PORQUE O PDF VAI, mas a Toledo só vende até 5 (ver
 * `PARCELAS_MAXIMAS`). As faixas de 6 a 12 ficam aqui como o documento é, não
 * como oferta — apagá-las faria o teste que confere o sistema contra o PDF
 * perder metade da prova.
 *
 * 🔴 ESTES NÚMEROS TÊM DONO E TÊM PRAZO. A proposta valia até **20/08/2026**, e
 * o próprio PDF condiciona as taxas a um faturamento de R$ 45.000/mês no cartão:
 * mês 2 exige 70% disso, mês 3 em diante 85%, e abaixo disso há
 * "repreciificação com base no faturamento real". Quando a taxa mudar, muda
 * AQUI — e as vendas já fechadas continuam com a taxa congelada nelas
 * (`toledo_negocios.cartao_taxa_pct`), pela mesma razão que o custo congela:
 * recalcular o passado distorce todo o período para trás.
 *
 * Fonte: `TOLEDO METAIS - D2.pdf`, página 7 ("Custo efetivo total").
 */
export const TAXAS_CARTAO: { parcelas: number; cet: number }[] = [
  { parcelas: 1, cet: 4.44 },
  { parcelas: 2, cet: 5.87 },
  { parcelas: 3, cet: 6.76 },
  { parcelas: 4, cet: 7.66 },
  { parcelas: 5, cet: 8.56 },
  { parcelas: 6, cet: 9.45 },
  { parcelas: 7, cet: 10.57 },
  { parcelas: 8, cet: 11.46 },
  { parcelas: 9, cet: 12.35 },
  { parcelas: 10, cet: 13.25 },
  { parcelas: 11, cet: 14.14 },
  { parcelas: 12, cet: 15.03 },
]

/**
 * 🔴 O TETO DA CASA — "até 5 máximo" (Kaique, 31/08/2026).
 *
 * Não é limite técnico da operadora, que aceita 12: é decisão comercial. Por
 * isso mora aqui e não na tabela, e por isso `condicaoCartao` RECUSA acima
 * disso em vez de calcular calado — uma condição em 10x montada por engano vira
 * link enviado ao cliente com o dobro do juro combinado.
 */
export const PARCELAS_MAXIMAS = 5

/** A regra da casa: 40% de entrada em PIX. Editável na venda, mas é o padrão. */
export const ENTRADA_PADRAO_PCT = 40

/** "Ou 3 ou 5 vezes" (call de 18/08) — o que a tela oferece em primeiro lugar. */
export const PARCELAS_SUGERIDAS = [3, 5]

/** Tudo que a Toledo pode oferecer: 1 a 5. */
export const PARCELAS_OFERECIDAS = TAXAS_CARTAO.filter((t) => t.parcelas <= PARCELAS_MAXIMAS)

const round2 = (n: number) => Math.round(n * 100) / 100

/**
 * A taxa daquele parcelamento, em percentual, **como está na proposta**.
 *
 * ⚠️ RESPONDE ATÉ 12x, porque a pergunta é "o que diz o PDF". Quem decide o que
 * a Toledo aceita é `condicaoCartao`, com `PARCELAS_MAXIMAS`. Separar as duas
 * perguntas deixa o teste contra o documento continuar existindo.
 *
 * 🔴 DEVOLVE `null` FORA DA TABELA, e nunca zero. Zero é uma resposta legítima
 * ("não há taxa") e faria o sistema cobrar do cliente o valor sem juro nenhum
 * enquanto a operadora retém de verdade.
 */
export function taxaDoParcelamento(parcelas: number): number | null {
  if (!Number.isInteger(parcelas)) return null
  return TAXAS_CARTAO.find((t) => t.parcelas === parcelas)?.cet ?? null
}

/** A Toledo vende nesse parcelamento? */
export function parcelamentoPermitido(parcelas: number): boolean {
  return Number.isInteger(parcelas) && parcelas >= 1 && parcelas <= PARCELAS_MAXIMAS
}

/**
 * 🔴 CARTÃO É SEMPRE COM PAPEL — Kaique, call de 18/08/2026 (`35:16`): "para
 * cartão, a regra é, ela sempre vai ser quando é com papel, quando é fiscal,
 * quando tem que tirar nota". Rodrigo confirmou em 10/09/2026.
 *
 * A regra estava no topo deste arquivo desde 31/08 e NINGUÉM a conferia: a
 * condição de cartão aparecia em orçamento sem papel e o juro saía calculado
 * sobre o preço sem nota. Agora ela tem quem pergunte — a tela do orçamento, as
 * duas portas do Ganho, a action que salva a condição, a troca de tabela e uma
 * constraint no banco (migration 073).
 *
 * Revenda passa: é com papel (ver `comNfDe`).
 */
export function cartaoAceitaTabela(tabela: TabelaPreco): boolean {
  return comNfDe(tabela)
}

/** A mesma frase em todo lugar que barra: diz a regra e o que fazer. */
export const AVISO_CARTAO_SEM_PAPEL =
  'Cartão é sempre com papel. Para parcelar, troque a tabela do orçamento para C/ Papel.'

/** "5x — 8,56%", para a vendedora ler o juro da escolha sem abrir tabela. */
export function rotuloParcelamento(parcelas: number): string {
  const cet = taxaDoParcelamento(parcelas)
  if (cet == null) return `${parcelas}x — taxa não cadastrada`
  const pct = cet.toFixed(2).replace('.', ',')
  return parcelas === 1 ? `À vista — ${pct}%` : `${parcelas}x — ${pct}%`
}

/**
 * As parcelas do link: iguais, arredondadas para BAIXO, e a última absorve o
 * centavo que sobra.
 *
 * 🔴 UMA CONTA SÓ. O orçamento mostra "5x de R$ 1.302,72" ao cliente e o
 * pagamento do pedido mostra ao financeiro o que conferir — se cada tela
 * dividisse do seu jeito, os dois números divergiriam no centavo. E dividir
 * arredondando as duas pontas faria a soma das parcelas não fechar com o link:
 * números que não batem, e a venda para para explicar centavo.
 */
export function dividirNoLink(saldoNoLink: number, parcelas: number): { valorParcela: number; ultimaParcela: number } {
  if (!(saldoNoLink > 0) || !Number.isInteger(parcelas) || parcelas < 1) return { valorParcela: 0, ultimaParcela: 0 }
  const valorParcela = Math.floor((saldoNoLink / parcelas) * 100) / 100
  return { valorParcela, ultimaParcela: round2(saldoNoLink - valorParcela * (parcelas - 1)) }
}

export interface CondicaoCartao {
  /** Em quantas vezes o saldo foi dividido no link. Sempre ≤ `PARCELAS_MAXIMAS`. */
  parcelas: number
  /** A taxa aplicada, congelada nesta venda. */
  taxaPct: number
  /** Entrada em PIX, na conta da Toledo. Não passa pela operadora. */
  entrada: number
  /** % da entrada, para a tela repetir o que foi combinado. */
  entradaPct: number
  /** O saldo do produto, ANTES do juro. */
  saldoBase: number
  /** 🔴 O JURO COBRADO DO COMPRADOR: `saldoBase × taxa`. A conta do Kaique. */
  acrescimoDoCliente: number
  /** O que vai no link: saldo + juro. É o que o cliente parcela. */
  saldoNoLink: number
  /** Cada parcela do link (a última pode diferir em centavos). */
  valorParcela: number
  /** A última, que absorve o centavo da divisão. */
  ultimaParcela: number
  /** Entrada + saldo no link — o desembolso total do cliente. */
  totalCliente: number
  /**
   * 🔴 O QUE A OPERADORA RETÉM DE VERDADE: `saldoNoLink × taxa`.
   *
   * Maior que `acrescimoDoCliente`, porque a taxa incide sobre o valor passado
   * no cartão — que já inclui o juro. Não é a mesma coisa, e somar o acréscimo
   * como se fosse receita da Toledo seria contar dinheiro que a Pagar.me levou.
   */
  retencaoDaOperadora: number
  /** O que cai da parte do cartão, em D+2. */
  liquidoDoCartao: number
  /** Entrada (integral) + líquido do cartão: o que a venda realmente entrega. */
  liquidoTotal: number
  /**
   * Quanto o líquido ficou abaixo do valor da venda SEM juro. É o resíduo que a
   * conta do Kaique não recompõe — pequeno, real, e invisível se ninguém mostrar.
   */
  residuoNaoRecomposto: number
}

/**
 * Monta a condição de cartão de uma venda.
 *
 * 🔴 DEVOLVE `null` em vez de uma conta inventada quando o total, a entrada ou o
 * parcelamento não fazem sentido — **inclusive acima de 5 vezes**, que é regra
 * comercial e não limitação técnica. Uma condição com números plausíveis e
 * errados vira link enviado ao cliente, e link errado é dinheiro a menos que
 * ninguém percebe até conciliar.
 */
export function condicaoCartao(v: {
  /** Total da venda, na tabela COM NOTA, antes do juro do parcelamento. */
  total: number
  parcelas: number
  /** Padrão 40%, a regra da casa. */
  entradaPct?: number
}): CondicaoCartao | null {
  const total = Number(v.total)
  if (!Number.isFinite(total) || total <= 0) return null

  const entradaPct = v.entradaPct == null ? ENTRADA_PADRAO_PCT : Number(v.entradaPct)
  if (!Number.isFinite(entradaPct) || entradaPct < 0 || entradaPct > 100) return null

  if (!parcelamentoPermitido(v.parcelas)) return null
  const taxaPct = taxaDoParcelamento(v.parcelas)
  if (taxaPct == null) return null

  const entrada = round2((total * entradaPct) / 100)
  const saldoBase = round2(total - entrada)

  // Venda quitada na entrada não passa pelo cartão: sem saldo não há juro a
  // cobrar nem taxa a pagar.
  if (saldoBase <= 0) {
    return {
      parcelas: v.parcelas,
      taxaPct,
      entrada,
      entradaPct,
      saldoBase: 0,
      acrescimoDoCliente: 0,
      saldoNoLink: 0,
      valorParcela: 0,
      ultimaParcela: 0,
      totalCliente: entrada,
      retencaoDaOperadora: 0,
      liquidoDoCartao: 0,
      liquidoTotal: entrada,
      residuoNaoRecomposto: 0,
    }
  }

  // O juro do comprador — saldo vezes a taxa, exatamente como o Kaique ditou.
  const acrescimoDoCliente = round2((saldoBase * taxaPct) / 100)
  const saldoNoLink = round2(saldoBase + acrescimoDoCliente)

  // A divisão mora em `dividirNoLink`: é a mesma que o pagamento do pedido mostra.
  const { valorParcela, ultimaParcela } = dividirNoLink(saldoNoLink, v.parcelas)

  // 🔴 A RETENÇÃO É SOBRE O QUE PASSOU NO CARTÃO, não sobre o saldo.
  const retencaoDaOperadora = round2((saldoNoLink * taxaPct) / 100)
  const liquidoDoCartao = round2(saldoNoLink - retencaoDaOperadora)
  const liquidoTotal = round2(entrada + liquidoDoCartao)

  return {
    parcelas: v.parcelas,
    taxaPct,
    entrada,
    entradaPct,
    saldoBase,
    acrescimoDoCliente,
    saldoNoLink,
    valorParcela,
    ultimaParcela,
    totalCliente: round2(entrada + saldoNoLink),
    retencaoDaOperadora,
    liquidoDoCartao,
    liquidoTotal,
    residuoNaoRecomposto: round2(Math.max(0, total - liquidoTotal)),
  }
}
