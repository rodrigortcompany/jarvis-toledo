/**
 * CONDIÇÃO DE PAGAMENTO COM CARTÃO — a entrada em PIX, o saldo no link, e o juro
 * que o COMPRADOR paga por parcelar.
 *
 * 🔴 DESDE 14/09/2026 (Rodrigo, com a tabela "CONDIÇÕES DE PARCELAMENTO /
 * ENTRADA 30%"): a entrada padrão é **30%**, o saldo parcela em **3, 6, 9 ou 12
 * vezes**, e o juro do comprador é a tabela da Toledo (`JUROS_PARCELAMENTO`),
 * não mais o CET da operadora. Decidido para o orçamento E o fechamento, no
 * mesmo dia. O CET da Pagar.me continua aqui, mas só para medir o que a
 * operadora retém. O que está abaixo sobre "até 5" e "40%" é a regra de 31/08,
 * mantida como histórico do porquê de o juro ser do comprador.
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
 * 🔴 OS JUROS DO COMPRADOR — a tabela da Toledo, por faixa, sobre o SALDO.
 *
 * Rodrigo, 14/09/2026, a tabela "CONDIÇÕES DE PARCELAMENTO / ENTRADA 30% /
 * SALDO 3X 5,1 · 6X 10,2 · 9X 15,3 · 12X 20,4" — 1,7% por parcela, simples. É o
 * que vira preço: `acrescimoDoCliente = saldo × jurosPct`.
 *
 * AS INTERMEDIÁRIAS (4, 5, 7, 8, 10 e 11x) entraram no mesmo dia, quando ele
 * pediu "todas as parcelas de 3x até 12x" no orçamento, "pro lead escolher de
 * forma mais fácil". Perguntado qual juro usar, escolheu o MESMO PASSO da
 * tabela (1,7% × parcelas) — e não o degrau da faixa de cima ou de baixo.
 * Escritas por extenso, e não calculadas: é preço, e cada número tem que poder
 * ser lido e conferido aqui.
 *
 * 1x e 2x não existem para venda: `condicaoCartao` recusa em vez de inventar.
 */
export const JUROS_PARCELAMENTO: { parcelas: number; jurosPct: number }[] = [
  { parcelas: 3, jurosPct: 5.1 },
  { parcelas: 4, jurosPct: 6.8 },
  { parcelas: 5, jurosPct: 8.5 },
  { parcelas: 6, jurosPct: 10.2 },
  { parcelas: 7, jurosPct: 11.9 },
  { parcelas: 8, jurosPct: 13.6 },
  { parcelas: 9, jurosPct: 15.3 },
  { parcelas: 10, jurosPct: 17 },
  { parcelas: 11, jurosPct: 18.7 },
  { parcelas: 12, jurosPct: 20.4 },
]

/** O maior parcelamento que a casa vende (14/09/2026). Era 5 até então (Kaique, 31/08). */
export const PARCELAS_MAXIMAS = 12

/** A regra da casa desde 14/09/2026: 30% de entrada em PIX. Editável na proposta e na venda. Era 40%. */
export const ENTRADA_PADRAO_PCT = 30

/** As parcelas que a tela oferece — todas as da tabela, de 3 a 12. */
export const PARCELAS_SUGERIDAS = JUROS_PARCELAMENTO.map((t) => t.parcelas)

/** Tudo que a Toledo pode oferecer: de 3 a 12 vezes. */
export const PARCELAS_OFERECIDAS = JUROS_PARCELAMENTO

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

/**
 * O juro do COMPRADOR naquele parcelamento, em percentual — a tabela da Toledo.
 *
 * 🔴 DEVOLVE `null` FORA DA TABELA, e nunca zero: zero faria o link sair sem
 * juro nenhum enquanto a operadora retém de verdade.
 */
export function jurosDoParcelamento(parcelas: number): number | null {
  if (!Number.isInteger(parcelas)) return null
  return JUROS_PARCELAMENTO.find((t) => t.parcelas === parcelas)?.jurosPct ?? null
}

/** "de 3x a 12x" — lido da tabela, para a frase não desatualizar sozinha. */
export const FAIXA_DE_PARCELAS = `de ${JUROS_PARCELAMENTO[0].parcelas}x a ${JUROS_PARCELAMENTO[JUROS_PARCELAMENTO.length - 1].parcelas}x`

/** A mesma frase em todo lugar que recusa um parcelamento: diz quais existem. */
export const AVISO_PARCELAMENTO_FORA_DA_TABELA = `Parcelamento fora da tabela — a Toledo vende ${FAIXA_DE_PARCELAS}.`

/** A Toledo vende nesse parcelamento? Só as faixas da tabela de juros. */
export function parcelamentoPermitido(parcelas: number): boolean {
  return jurosDoParcelamento(parcelas) != null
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

/** "5,1" / "20,4" — o percentual como o cliente lê na tabela. */
export function formatarPct(v: number): string {
  return v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })
}

/** "3x — juros de 5,1%", para a vendedora ler o juro da escolha sem abrir tabela. */
export function rotuloParcelamento(parcelas: number): string {
  const juros = jurosDoParcelamento(parcelas)
  if (juros == null) return `${parcelas}x — fora da tabela`
  return `${parcelas}x — juros de ${formatarPct(juros)}%`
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
  /** 🔴 O JURO DO COMPRADOR aplicado (tabela da Toledo), congelado nesta venda em `cartao_taxa_pct`. */
  taxaPct: number
  /** O CET da operadora para esta faixa — só para medir a retenção, nunca preço. */
  cetOperadoraPct: number
  /** Entrada em PIX, na conta da Toledo. Não passa pela operadora. */
  entrada: number
  /** % da entrada, para a tela repetir o que foi combinado. */
  entradaPct: number
  /** O saldo do produto, ANTES do juro. */
  saldoBase: number
  /** 🔴 O JURO COBRADO DO COMPRADOR: `saldoBase × taxaPct`. */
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
   * 🔴 O QUE A OPERADORA RETÉM DE VERDADE: `saldoNoLink × cetOperadoraPct`.
   *
   * A taxa incide sobre o valor passado no cartão — que já inclui o juro. Não é
   * a mesma coisa que o acréscimo, e somar o acréscimo como se fosse receita da
   * Toledo seria contar dinheiro que a operadora levou.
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
 * parcelamento não fazem sentido — **inclusive fora de 3, 6, 9 e 12 vezes**,
 * que é regra comercial e não limitação técnica. Uma condição com números plausíveis e
 * errados vira link enviado ao cliente, e link errado é dinheiro a menos que
 * ninguém percebe até conciliar.
 */
export function condicaoCartao(v: {
  /** Total da venda, na tabela COM NOTA, antes do juro do parcelamento. */
  total: number
  parcelas: number
  /** Padrão 30%, a regra da casa (`ENTRADA_PADRAO_PCT`). */
  entradaPct?: number
}): CondicaoCartao | null {
  const total = Number(v.total)
  if (!Number.isFinite(total) || total <= 0) return null

  const entradaPct = v.entradaPct == null ? ENTRADA_PADRAO_PCT : Number(v.entradaPct)
  if (!Number.isFinite(entradaPct) || entradaPct < 0 || entradaPct > 100) return null

  const taxaPct = jurosDoParcelamento(v.parcelas)
  if (taxaPct == null) return null
  // A retenção precisa do CET da faixa; faixa vendida sem CET cadastrado é
  // tabela desalinhada, e a conta não sai pela metade.
  const cetOperadoraPct = taxaDoParcelamento(v.parcelas)
  if (cetOperadoraPct == null) return null

  const entrada = round2((total * entradaPct) / 100)
  const saldoBase = round2(total - entrada)

  // Venda quitada na entrada não passa pelo cartão: sem saldo não há juro a
  // cobrar nem taxa a pagar.
  if (saldoBase <= 0) {
    return {
      parcelas: v.parcelas,
      taxaPct,
      cetOperadoraPct,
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

  // O juro do comprador — saldo vezes o juro da tabela da Toledo.
  const acrescimoDoCliente = round2((saldoBase * taxaPct) / 100)
  const saldoNoLink = round2(saldoBase + acrescimoDoCliente)

  // A divisão mora em `dividirNoLink`: é a mesma que o pagamento do pedido mostra.
  const { valorParcela, ultimaParcela } = dividirNoLink(saldoNoLink, v.parcelas)

  // 🔴 A RETENÇÃO É SOBRE O QUE PASSOU NO CARTÃO, não sobre o saldo.
  const retencaoDaOperadora = round2((saldoNoLink * cetOperadoraPct) / 100)
  const liquidoDoCartao = round2(saldoNoLink - retencaoDaOperadora)
  const liquidoTotal = round2(entrada + liquidoDoCartao)

  return {
    parcelas: v.parcelas,
    taxaPct,
    cetOperadoraPct,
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

// ─── A PROPOSTA ─────────────────────────────────────────────────────────────

export interface OpcoesDePagamento {
  total: number
  entradaPct: number
  /** Entrada em PIX. */
  entrada: number
  /** O que sobra depois da entrada, sem juro. */
  saldo: number
  /** Uma condição por faixa da tabela; vazio sem papel ou sem saldo. */
  cartao: CondicaoCartao[]
  /** O saldo à vista no PIX: o valor sem juro de cartão. */
  pix: { saldo: number; total: number }
  /**
   * Quanto o cliente deixa de pagar no PIX frente à maior faixa oferecida — é
   * o "desconto à vista" do Rodrigo sem inventar desconto: o preço é o mesmo, o
   * que some é o juro. `null` quando não há cartão para comparar.
   */
  economiaNoPix: number | null
}

/**
 * As opções de pagamento que TODO orçamento mostra (Rodrigo, 14/09/2026): a
 * entrada (30% por padrão), o saldo em cada faixa do cartão e o saldo à vista
 * no PIX, sem juro.
 *
 * 🔴 CADA FAIXA É `condicaoCartao`, não uma conta paralela: o papel diz "6x de
 * R$ 1.285,66" e o fechamento da venda tem que chegar no mesmo centavo.
 *
 * 🔴 SEM PAPEL NÃO HÁ CARTÃO (`cartaoAceitaTabela`) — a proposta mostra só a
 * entrada e o saldo no PIX.
 */
export function opcoesDePagamento(v: { total: number; entradaPct?: number; aceitaCartao: boolean }): OpcoesDePagamento | null {
  const total = Number(v.total)
  if (!Number.isFinite(total) || total <= 0) return null
  const entradaPct = v.entradaPct == null ? ENTRADA_PADRAO_PCT : Number(v.entradaPct)
  if (!Number.isFinite(entradaPct) || entradaPct < 0 || entradaPct > 100) return null

  const entrada = round2((total * entradaPct) / 100)
  const saldo = round2(Math.max(0, total - entrada))
  const cartao =
    v.aceitaCartao && saldo > 0
      ? JUROS_PARCELAMENTO.map((t) => condicaoCartao({ total, parcelas: t.parcelas, entradaPct })).filter(
          (c): c is CondicaoCartao => c != null,
        )
      : []
  const maior = cartao.length > 0 ? cartao[cartao.length - 1] : null
  return {
    total,
    entradaPct,
    entrada,
    saldo,
    cartao,
    pix: { saldo, total },
    economiaNoPix: maior ? maior.acrescimoDoCliente : null,
  }
}

/**
 * A ENTRADA QUE VALE NA PROPOSTA, em percentual — uma só, com precedência:
 *
 *   1. condição de cartão combinada no orçamento (`cartao_parcelas` gravado):
 *      a entrada DELA (`entrada_valor` ÷ total) — o papel mostra o combinado;
 *   2. a entrada da proposta que a vendedora ajustou (`orc_entrada_pct`);
 *   3. o padrão da casa, 30%.
 *
 * 🔴 A PROPOSTA GUARDA PERCENTUAL, não reais: "30%" continua certo quando a
 * vendedora mexe nos itens; "R$ 3.000" viraria 25% de um orçamento maior sem
 * ninguém ter decidido isso.
 *
 * Valor gravado torto (texto, fora de 0–100) cai no padrão, nunca em NaN.
 */
export function entradaDaProposta(v: {
  total: number
  entradaPctDaProposta: number | string | null | undefined
  cartaoParcelas: number | null | undefined
  entradaValor: number | string | null | undefined
}): number {
  const total = Number(v.total)
  if (v.cartaoParcelas != null && Number.isFinite(total) && total > 0) {
    const valor = Number(v.entradaValor ?? 0)
    // 🔴 SEM ARREDONDAR. `salvarCondicaoCartao` e o Ganho passam `entrada/total×100`
    // cru para `condicaoCartao`; arredondar aqui fazia o papel recalcular a
    // entrada a partir de outro percentual — R$ 999,98 no impresso contra
    // R$ 1.000,00 no fechamento, num total de R$ 48.765,43 (revisão, 14/09).
    const pct = Number.isFinite(valor) ? (valor / total) * 100 : 0
    return Math.min(100, Math.max(0, pct))
  }
  const gravado = v.entradaPctDaProposta == null || v.entradaPctDaProposta === '' ? NaN : Number(v.entradaPctDaProposta)
  if (Number.isFinite(gravado) && gravado >= 0 && gravado <= 100) return gravado
  return ENTRADA_PADRAO_PCT
}

/**
 * O que a vendedora digitou no campo de entrada da proposta. Vazio = volta ao
 * padrão da casa (`null` no banco). Aceita "30", "12,5", "50%".
 *
 * 🔴 Fora de 0–100 é recusado com o motivo — o banco também trava
 * (migration 075), mas a frase certa tem que vir antes do erro de constraint.
 */
export function interpretarEntradaPct(bruto: string): { ok: true; pct: number | null } | { ok: false; motivo: string } {
  const limpo = bruto.trim().replace(/%$/, '').trim().replace(',', '.')
  if (limpo === '') return { ok: true, pct: null }
  const n = /^-?\d+(\.\d+)?$/.test(limpo) ? Number(limpo) : NaN
  if (!Number.isFinite(n) || n < 0 || n > 100) {
    return { ok: false, motivo: 'A entrada precisa ser um percentual entre 0 e 100.' }
  }
  return { ok: true, pct: Math.round(n * 100) / 100 }
}
