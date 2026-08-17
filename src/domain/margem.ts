/**
 * MARGEM — o que transforma custo em preço.
 *
 * PEDIDO (Rodrigo, 07/08/2026): "outra aba para falar sobre as margens (…) o
 * Kaique consiga atualizar apenas o custo dos insumos, e o orçamento será mais
 * fácil".
 *
 * Este é o ÚNICO lugar do sistema onde markup vira preço. Antes disso a conta
 * estava congelada nas 455 linhas de `toledo_precos_matriz`, cada uma com seu
 * `mult_cheio` e `mult_piso` gravados — mudar a política de preço exigia regerar
 * a matriz inteira. Aqui são seis números numa tela.
 *
 * ─── COMO ISSO CASA COM "COM PAPEL / SEM PAPEL" ─────────────────────────────
 *
 * A calculadora do Kaique chama as duas modalidades de "Faturado" e "Não
 * Faturado". O sistema já tem esse par desde 04/08 com outro nome, e o nome do
 * sistema é o que vale (ver `domain/tabela-preco`, e o teste
 * impresso-sem-papel que impede a palavra "nota fiscal" de vazar no PDF):
 *
 *   Faturado      → COM PAPEL → markup sobre o custo LÍQUIDO (com crédito)
 *   Não Faturado  → SEM PAPEL → markup sobre o custo BRUTO   (sem crédito)
 *
 * O preço com papel sai MAIOR mesmo partindo de um custo menor, porque o markup
 * em cima dele é maior. É o desenho da planilha, não uma inversão.
 */

import { arredondar, type CustoComposicao } from '@/domain/custo-insumo'
import type { FaixaMetragem, PrecoItem } from '@/domain/precificacao'
import { faixaDeMetragem } from '@/domain/precificacao'
import type { TabelaPreco } from '@/domain/tabela-preco'

// ─── A configuração ─────────────────────────────────────────────────────────

/** Markup em % sobre o custo, por faixa de metragem. */
export type MarkupPorFaixa = Record<FaixaMetragem, number>

export interface Margens {
  com_papel: MarkupPorFaixa
  sem_papel: MarkupPorFaixa
  /** R$/m cobrados quando uma Telha Simples é pintada nos dois lados. */
  adicional_limpeza: number
}

/**
 * Os números que o Kaique deixou na calculadora, e que o seed grava.
 *
 * ⚠️ Constam aqui como PADRÃO DE PARTIDA, não como verdade: assim que ele mexer
 * na tela de Margens, o banco manda. Nunca ler esta constante para precificar —
 * ela existe para o seed e para os testes.
 */
export const MARGENS_DA_CALCULADORA: Margens = {
  com_papel: { ACIMA_100: 50, ACIMA_50: 60, ABAIXO_50: 70 },
  sem_papel: { ACIMA_100: 25, ACIMA_50: 32, ABAIXO_50: 40 },
  adicional_limpeza: 12,
}

// ─── A conta ────────────────────────────────────────────────────────────────

function markup(base: number, pct: number): number {
  const p = Number.isFinite(pct) ? pct : 0
  return base * (1 + p / 100)
}

export interface PrecosDaFaixa {
  faixa: FaixaMetragem
  comPapel: number
  semPapel: number
}

/**
 * Os dois preços da faixa, direto do custo.
 *
 * 🔴 AS DUAS TABELAS SAEM DO MESMO CUSTO. Quem as separa é o MARKUP.
 *
 * Rodrigo, 17/08/2026, com print: "COM PAPEL está mais barato que SEM PAPEL.
 * Sendo que SEM PAPEL é SEM NF = MAIS BARATO."
 *
 * Antes o sem papel era calculado sobre `totalBruto` (custo sem crédito de
 * imposto) e o com papel sobre `totalLiquido`. A leitura fiscal tinha lógica —
 * sem saída documentada a empresa não compensa o crédito da entrada — mas o
 * efeito na ponta era o oposto do que a Toledo pratica: onde o bruto era ~32%
 * maior que o líquido, a diferença comia os 25 pontos de markup a menos e o sem
 * nota saía MAIS CARO. No print: R$ 83,42 com papel contra R$ 92,09 sem.
 *
 * ⚠️ O preço COM papel não mudou nada com esta correção: ele já saía do
 * líquido. Quem desce é o sem papel — de propósito, para não reprecificar o que
 * já está sendo vendido com nota.
 *
 * A diferença entre as tabelas passa a ser exatamente a diferença dos markups,
 * que o Kaique vê e controla na tela de Margens. Regra que mora numa conta
 * fiscal embutida é regra que ninguém confere.
 */
export function precosNaFaixa(custo: CustoComposicao, m: Margens, faixa: FaixaMetragem): PrecosDaFaixa {
  return {
    faixa,
    comPapel: arredondar(markup(custo.totalLiquido, m.com_papel[faixa])),
    semPapel: arredondar(markup(custo.totalLiquido, m.sem_papel[faixa])),
  }
}

/** As três faixas de uma vez — é o que a tela do orçamento mostra lado a lado. */
export function tabelaDeFaixas(custo: CustoComposicao, m: Margens): PrecosDaFaixa[] {
  const faixas: FaixaMetragem[] = ['ACIMA_100', 'ACIMA_50', 'ABAIXO_50']
  return faixas.map((f) => precosNaFaixa(custo, m, f))
}

/**
 * O preço do item, no formato que o resto do sistema já consome.
 *
 * Devolve `PrecoItem` de propósito: a trava do mínimo
 * (`precificacao.validarPrecoPraticado`), a alçada de desconto
 * (`domain/alcada`) e o valor do item (`valorItemVenda`) continuam funcionando
 * sem saber que a origem do preço mudou.
 *
 * ⚠️ NÃO passar o resultado por `precificacao.precoDoItem`. Lá o fator de faixa
 * (1,15 / 1,30) seria aplicado DE NOVO sobre um preço que já saiu na faixa
 * certa — o preço abaixo de 50 m sairia 30% maior do que deveria. Aqui a faixa
 * já está embutida no markup.
 */
export function precoCalculado(
  custo: CustoComposicao,
  m: Margens,
  metros: number,
  tabela: TabelaPreco,
): PrecoItem {
  const faixa = faixaDeMetragem(metros)
  const { comPapel, semPapel } = precosNaFaixa(custo, m, faixa)

  // SEM PAPEL já parte do menor preço: não existe um segundo degrau abaixo dele.
  // Mesma regra de `tabela-preco.baseNaTabela`, para as duas origens de preço se
  // comportarem igual na hora de negociar.
  const cheio = tabela === 'SEM_NF' ? semPapel : comPapel

  // 🔴 O MÍNIMO NUNCA PODE FICAR ACIMA DO IDEAL.
  //
  // Descoberto na varredura de 08/08/2026 (qa/preco-ponta-a-ponta): em ~100 dos
  // 371 produtos o preço SEM papel saía MAIOR que o COM papel, e como o mínimo é
  // o sem papel, a tela mostrava mínimo R$ 42,74 com ideal R$ 39,03 — a trava
  // barrava a vendedora de vender pelo próprio preço de tabela.
  //
  // A CAUSA não é bug de conta, é desenho de margem: o par 50% (sobre o líquido)
  // × 25% (sobre o bruto) só funciona enquanto bruto/líquido fica abaixo de 1,20.
  // Em insumo com ICMS de 18% (bobina Natural 0,40 e todo o EPS) essa razão é
  // 1,33, e a ordem se inverte. A mesma inversão existe na calculadora do Kaique
  // — ela só não aparecia porque ninguém tinha varrido o catálogo inteiro.
  //
  // Grampear aqui mantém o sistema coerente enquanto o Kaique decide as margens:
  // se o sem papel não fica abaixo do preço de tabela, então não há desconto a
  // dar e o piso É o próprio preço. Nunca o contrário.
  const piso = Math.min(semPapel, cheio)

  return {
    faixa,
    cheio,
    piso,
    descontoMaximoPct: cheio <= 0 ? null : arredondar(100 * (1 - piso / cheio)),
  }
}

// ─── Comparação com a matriz antiga ─────────────────────────────────────────

/**
 * ⚠️ ESTA FUNÇÃO EXISTE POR UM MOTIVO SÉRIO.
 *
 * O motor de CUSTO portado da calculadora reproduz a planilha na quarta casa
 * decimal (ver custo-insumo.test). O que muda o preço é só a MARGEM — e ela
 * mudou muito:
 *
 *   matriz antiga, TELHA TERMO:  custo líquido × 1,89   (mult 1,80 × 1,05)
 *   calculadora,   acima de 100: custo líquido × 1,50
 *
 * Ou seja, ligar a precificação por insumo com as margens da calculadora derruba
 * o preço de tabela em ~20% a ~29%, dependendo do tipo — e mais ainda nas faixas
 * pequenas, onde a matriz aplicava 1,30 e a calculadora aplica 1,70 sobre um
 * multiplicador já menor.
 *
 * Nenhum sistema deve trocar o preço de um catálogo inteiro sem alguém ver o
 * número antes. Por isso a tela de Margens mostra esta comparação, e por isso a
 * origem do preço é uma CHAVE que o Kaique vira quando quiser — não um efeito
 * colateral deste deploy.
 */
export interface Comparacao {
  antesCheio: number
  antesPiso: number | null
  depoisCheio: number
  depoisPiso: number
  /** Variação do preço de tabela, em % (negativo = ficou mais barato). */
  variacaoCheioPct: number
  variacaoPisoPct: number | null
}

export function compararComMatriz(
  antes: { preco_cheio_base: number; preco_piso_base: number | null },
  depois: PrecosDaFaixa,
): Comparacao {
  const ac = Number(antes.preco_cheio_base)
  const ap = antes.preco_piso_base == null ? null : Number(antes.preco_piso_base)
  const pct = (de: number, para: number) => (de > 0 ? arredondar(100 * (para / de - 1)) : 0)

  return {
    antesCheio: arredondar(ac),
    antesPiso: ap == null ? null : arredondar(ap),
    depoisCheio: depois.comPapel,
    depoisPiso: depois.semPapel,
    variacaoCheioPct: pct(ac, depois.comPapel),
    variacaoPisoPct: ap == null ? null : pct(ap, depois.semPapel),
  }
}

/**
 * Quanto de desconto as margens deixam a vendedora dar, em %.
 *
 * A matriz antiga deixava ~22% de espaço entre o preço de tabela e o mínimo. Com
 * as margens da calculadora esse espaço cai para ~3%: com papel rende 50% de
 * markup sobre o líquido e sem papel rende 25% sobre o bruto, e os dois custos
 * são parecidos. Na prática a vendedora perde a régua de negociação.
 *
 * Isso pode ser exatamente o que o Kaique quer — preço de tabela real, sem jogo
 * de desconto. Mas é decisão dele, e a tela precisa dizer o número em vez de o
 * time descobrir na primeira negociação.
 */
export function espacoDeNegociacaoPct(custo: CustoComposicao, m: Margens, faixa: FaixaMetragem): number {
  const { comPapel, semPapel } = precosNaFaixa(custo, m, faixa)
  if (comPapel <= 0) return 0
  // Negativo vira zero: quando o sem papel supera o com papel não existe espaço
  // "menos que nenhum". Ver a nota do grampo em `precoCalculado`.
  return Math.max(0, arredondar(100 * (1 - semPapel / comPapel)))
}

/**
 * O SEM PAPEL FICOU MAIS CARO QUE O COM PAPEL neste produto?
 *
 * Sintoma de margem mal casada, não de conta errada — ver a nota longa em
 * `precoCalculado`. A tela de Margens usa isto para listar os produtos afetados
 * em vez de deixar o Kaique descobrir um a um.
 */
export function tabelasInvertidas(custo: CustoComposicao, m: Margens, faixa: FaixaMetragem): boolean {
  const { comPapel, semPapel } = precosNaFaixa(custo, m, faixa)
  return semPapel > comPapel
}

// ─── Origem do preço ────────────────────────────────────────────────────────

/**
 * De onde o orçamento tira o preço.
 *
 * `MATRIZ`  — as 455 linhas geradas da planilha. É o que está no ar hoje.
 * `INSUMOS` — calculado na hora, a partir do custo do insumo e das margens.
 *
 * A chave existe para a virada ser um ato consciente e reversível. Enquanto
 * estiver em MATRIZ, a tela de Insumos e a de Margens funcionam normalmente e
 * mostram o preço que SAIRIA — sem mexer em nenhum orçamento.
 */
export type OrigemPreco = 'MATRIZ' | 'INSUMOS'

export const ROTULO_ORIGEM: Record<OrigemPreco, string> = {
  MATRIZ: 'Tabela da planilha',
  INSUMOS: 'Calculado pelos insumos',
}

export function origemDe(valor: unknown): OrigemPreco {
  return String(valor ?? '').trim().toUpperCase() === 'INSUMOS' ? 'INSUMOS' : 'MATRIZ'
}
