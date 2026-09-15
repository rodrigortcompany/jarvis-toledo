// Cálculo de área — a moeda universal do sistema é o m² (PLANO 0.3).
// Golden test: 06 × 4,85 m com largura útil 1,00 = 29,10 m².

import { mmDoComprimento } from '@/domain/milimetros'

export interface Medida {
  quantidade: number
  /** Comprimento da telha COMO DIGITADO — é o que a fábrica lê na folha. */
  comprimento_m: number
  /** Largura especial em cm (raro). Se ausente, usa a largura útil do produto. */
  largura_especial_cm?: number | null
  /** Tem pingadeira (dobra na ponta)? Consome chapa a mais. */
  pingadeira?: boolean | null
  /** Tamanho da pingadeira em cm — só vale quando `pingadeira` é true. */
  pingadeira_tamanho_cm?: number | null
  /** REMONTE — também é chapa que sai da bobina, logo também soma (04/08/2026). */
  remonte?: boolean | null
  remonte_posicao?: string | null
  remonte_tamanho_cm?: number | string | null
}

/**
 * COMPRIMENTO EFETIVO DA CHAPA: telha + pingadeira + remonte.
 *
 * REGRA DA PINGADEIRA (Rodrigo, 31/07/2026): "se houver pingadeira, somar o
 * tamanho da telha + pingadeira e então fazer a multiplicação total do valor
 * como se a telha inteira tivesse o comprimento. Ex.: 5 metros de telha + 3 cm
 * de pingadeira = 5,03 metros lineares para soma."
 *
 * REGRA DO REMONTE (Rodrigo, 04/08/2026): "SOMA SIM. Exemplo: telha tem 5
 * metros, e remonte de 50 cm, valor tem que ser em cima de 5,5 metros."
 *
 * As duas somam pelo mesmo motivo: são chapa que sai da bobina. Uma peça com as
 * duas soma as duas (5 m + 3 cm + 50 cm = 5,53 m).
 *
 * ⚠️ NÃO altera `comprimento_m`. Os dois números têm leitores diferentes: a
 * FOLHA DE PRODUÇÃO imprime "5,00", "COM PINGADEIRA 3 CM" e "REMONTE 50 CM" em
 * campos separados, porque é assim que o operador corta e dobra. Somar dentro
 * do comprimento faria a máquina cortar 5,53 e dobrar mais — telha errada. O
 * efetivo existe só para VALOR e CONSUMO, que é onde a chapa a mais é real.
 *
 * Marcado sem tamanho não vira centímetro chutado: soma zero. Chutar aqui seria
 * cobrar do cliente um número que ninguém digitou.
 */
export function comprimentoEfetivoM(m: Medida): number {
  const base = Number(m.comprimento_m)
  if (!Number.isFinite(base) || base <= 0) return 0

  let total = base

  if (m.pingadeira) {
    const cm = Number(m.pingadeira_tamanho_cm)
    if (Number.isFinite(cm) && cm > 0) total += cm / 100
  }

  // Remonte só conta com a ponta definida — dado quebrado não vira cobrança
  // (mesma trava de domain/remonte.temRemonte).
  if (m.remonte && (m.remonte_posicao === 'SUPERIOR' || m.remonte_posicao === 'INFERIOR')) {
    const cm = Number(m.remonte_tamanho_cm)
    if (Number.isFinite(cm) && cm > 0) total += cm / 100
  }

  return total
}

/**
 * Arredonda para 2 casas, meio-centavo SEMPRE para cima (half-up, afastando do
 * zero) — a regra que qualquer pessoa espera ao conferir uma conta.
 *
 * ⚠️ Por que não é `Math.round((x + EPSILON) * 100)`, como era antes:
 * `Number.EPSILON` é relativo ao número 1. Em valores maiores ele fica pequeno
 * demais para corrigir o ruído binário, e o arredondamento virava LOTERIA POR
 * MAGNITUDE: 1,005 e 2,675 subiam certo, mas **8,165 descia para 8,16**. Em
 * dinheiro isso é meio centavo indo pro lado errado sem explicação.
 *
 * A tolerância fixa de 1e-9 (um bilionésimo) corrige o ruído de representação
 * sem alcançar nenhum valor que alguém digite: 1,0049999 continua descendo
 * para 1,00.
 *
 * O sinal é tratado à parte porque `Math.round(-100.5)` devolve -100 (arredonda
 * para +∞), o que faria -1,005 virar -1,00 enquanto +1,005 vira +1,01.
 */
export function round2(x: number): number {
  if (!Number.isFinite(x)) return 0
  const sinal = x < 0 ? -1 : 1
  return (sinal * Math.round(Math.abs(x) * 100 + 1e-9)) / 100
}

/** Área de uma medida: quantidade × comprimento EFETIVO × largura (m). */
export function areaMedida(m: Medida, larguraUtilM: number): number {
  const largura = m.largura_especial_cm != null ? m.largura_especial_cm / 100 : larguraUtilM
  return round2(m.quantidade * comprimentoEfetivoM(m) * largura)
}

/**
 * Área total de um item: soma das medidas.
 *
 * ⚠️ Soma CRU e arredonda UMA vez. Antes somava as medidas já arredondadas, e o
 * erro multiplicava: 10 medidas de 1,005 m² viravam 10,10 m² em vez de 10,05 —
 * meio por cento a mais de material planejado, por linha de pedido. Arredondar
 * só na ponta é a diferença entre erro de exibição e erro de conta.
 */
export function areaItem(medidas: Medida[], larguraUtilM: number): number {
  const total = medidas.reduce((acc, m) => {
    const largura = m.largura_especial_cm != null ? m.largura_especial_cm / 100 : larguraUtilM
    return acc + m.quantidade * comprimentoEfetivoM(m) * largura
  }, 0)
  return round2(total)
}

/** Total de telhas (peças) de um item. */
export function totalTelhas(medidas: Medida[]): number {
  return medidas.reduce((acc, m) => acc + m.quantidade, 0)
}

/**
 * 🔴 O TETO DA CASA: 10 METROS. NENHUMA TELHA PASSA DISSO.
 *
 * Rodrigo, 19/08/2026: "comprimento máximo deve ser 10 metros, não pode ser
 * maior que 10."
 *
 * Isto NÃO substitui o limite do produto — se o cadastro do Termoforro diz 8 m,
 * valem os 8. O teto só impede que um cadastro frouxo (os produtos hoje trazem
 * 12 m) autorize o que a fábrica não faz. Sempre vence o MENOR dos dois.
 *
 * Por que virou constante e não campo de cadastro: o limite não é comercial, é
 * físico — perfiladeira, pátio e carroceria. Campo editável convida alguém a
 * "liberar só desta vez", e o pedido para na produção depois de vendido.
 *
 * O que a falta disso já custou: o negócio `ee2d71dc` tem um item com
 * `comprimento_m: 5000` — dez telhas de CINCO MIL METROS, 50.000 m² gravados
 * como se fosse venda. Digitação de quem quis 5,00 e não tinha nada no caminho
 * para dizer não.
 */
export const COMPRIMENTO_MAX_M = 10

export interface LimiteComprimento {
  /** Limite do cadastro do produto. Só vale se for MENOR que o teto da casa. */
  comprimento_max_produto_m?: number | null
  /** Maior carroceria ATIVA da frota (m). Venda acima disso = BLOQUEIO (PLANO 2.3). */
  maior_carroceria_ativa_m?: number | null
}

export type ValidacaoComprimento =
  | { ok: true }
  | { ok: false; motivo: 'EXCEDE_MAXIMO' | 'EXCEDE_PRODUTO' | 'EXCEDE_FROTA'; limite_m: number }

/**
 * Valida o comprimento de UMA telha na venda.
 *
 * A ordem dos motivos é a ordem de quem manda: o teto da casa primeiro (não se
 * negocia), depois o produto, depois a frota. `EXCEDE_FROTA` é bloqueio com
 * exceção registrada à parte; os outros dois não têm exceção.
 */
export function validarComprimento(comprimentoM: number, lim: LimiteComprimento = {}): ValidacaoComprimento {
  if (comprimentoM > COMPRIMENTO_MAX_M) {
    return { ok: false, motivo: 'EXCEDE_MAXIMO', limite_m: COMPRIMENTO_MAX_M }
  }
  const doProduto = lim.comprimento_max_produto_m
  if (doProduto != null && Number.isFinite(doProduto) && comprimentoM > doProduto) {
    return { ok: false, motivo: 'EXCEDE_PRODUTO', limite_m: doProduto }
  }
  if (lim.maior_carroceria_ativa_m != null && comprimentoM > lim.maior_carroceria_ativa_m) {
    return { ok: false, motivo: 'EXCEDE_FROTA', limite_m: lim.maior_carroceria_ativa_m }
  }
  return { ok: true }
}

/** A frase que a tela e o servidor mostram — a mesma nos dois, de propósito. */
export function motivoDoComprimento(v: Exclude<ValidacaoComprimento, { ok: true }>): string {
  // Em milímetros, como a vendedora digita desde 15/09/2026 (`domain/milimetros`).
  const n = mmDoComprimento(v.limite_m)
  if (v.motivo === 'EXCEDE_MAXIMO') return `Comprimento máximo é ${n} — a fábrica não produz telha maior.`
  if (v.motivo === 'EXCEDE_PRODUTO') return `Este produto vai até ${n}.`
  return `Não cabe na frota: a maior carroceria ativa tem ${n}.`
}

/**
 * Comprimento de telha para EXIBIR/EDITAR: sempre 2 casas, vírgula decimal.
 *
 * ORIGEM (call, Rodrigo olhando a tela): "10 telhas de 5,4 — acho que tem que
 * colocar o zero no campo final pra não confundir a cabeça do pessoal lá na
 * produção. 5,40."
 *
 * O prefill do pedido vindo do orçamento mandava `String(5.4)` = "5.4": ponto
 * decimal (errado em pt-BR) e sem o zero. Aqui vira "5,40".
 */
export function fmtComprimento(m: number | null | undefined): string {
  if (m == null || !Number.isFinite(Number(m))) return ''
  return Number(m).toFixed(2).replace('.', ',')
}

/**
 * COMPRIMENTO TOTAL em metros lineares — a unidade de VENDA da telha.
 *
 * ORIGEM (Rodrigo, 27/07/2026): "a metragem total é de COMPRIMENTO, o modelo da
 * telha não importa na medida do orçamento — não importa o modelo, a metragem é a
 * mesma." E: "não considerar esse negócio de largura no orçamento, apenas comprimento".
 *
 * CONFIRMADO NA PLANILHA do Kaique:
 *   · abas chamadas "PRECIFICACAO_METRO Com NF" / "sem NF"
 *   · colunas "Preço +50m" e "Preço -50m" — o m é METRO
 *   · insumos com "Peso por m de telha"
 * Ou seja: o preço é R$ por METRO LINEAR de telha; a largura já está embutida no
 * preço de cada modelo. Multiplicar pela largura útil (o que o sistema fazia)
 * SUBFATURAVA todo orçamento.
 *
 * ⚠️ Não confundir com `areaItem`: a ÁREA continua existindo e é usada pela
 * PRODUÇÃO (receita, consumo de material, peso). Só o VALOR é por metro linear.
 */
export function comprimentoTotal(medidas: Medida[]): number {
  const total = medidas.reduce((soma, m) => {
    const q = Number(m.quantidade)
    // Pingadeira entra aqui (comprimentoEfetivoM): é chapa que sai da bobina,
    // então é metro vendido e metro consumido.
    const c = comprimentoEfetivoM(m)
    if (!Number.isFinite(q) || q <= 0 || c <= 0) return soma
    return soma + q * c
  }, 0)
  return round2(total)
}
