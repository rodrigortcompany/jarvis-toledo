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
  /**
   * A TERCEIRA TABELA — venda para quem revende (Rodrigo, 31/08/2026).
   *
   * 🔴 `null` = NÃO CONFIGURADA, e a tabela fica indisponível na venda. Não é o
   * mesmo que markup zero: zero é um número válido que venderia a telha pelo
   * custo, sem nada avisar. A planilha antiga trazia ~1,28–1,35, mas isso é de
   * outra época e o Kaique não confirmou — semear aquele número seria inventar
   * preço (Art. IV).
   *
   * ⚠️ TRÊS FAIXAS, como as outras duas. Ficou aberto na call de 18/08 se a
   * revenda varia por volume ou tem multiplicador único; três faixas comportam
   * o único (basta repetir o número) e o contrário não.
   */
  revenda: MarkupPorFaixa | null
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
  // 🔴 A calculadora do Kaique não tem coluna de revenda — a planilha ANTIGA
  // tinha, com outro modelo. Nasce nula, e o Kaique preenche na tela.
  revenda: null,
  adicional_limpeza: 12,
}

/** Markup de um tipo específico de telha — só as duas tabelas, sem o adicional. */
export type MargensDoTipo = Pick<Margens, 'com_papel' | 'sem_papel' | 'revenda'>

/**
 * A margem que vale para ESTE tipo de telha.
 *
 * 🔴 A planilha "Precificação 2026" sempre usou multiplicador POR TIPO — 1,80 na
 * Termo, 1,90 no Termoforro, 1,95 na Simples, 2,00 no Semi Termo. O sistema
 * tinha um só, calibrado no da Termo, e por isso a Termo batia 99,5% enquanto a
 * Telha Simples vendia 7,4% abaixo da tabela da fábrica em todas as faixas —
 * R$ 4,32 por metro, sem nada na tela avisar a vendedora.
 *
 * ⚠️ Tipo sem margem própria CAI NO PADRÃO, nunca em zero. Zero passaria em
 * qualquer validação e venderia a telha pelo custo. E é o que permite um tipo
 * novo nascer com preço — sai pelo padrão até alguém configurá-lo, em vez de
 * não sair.
 *
 * O `adicional_limpeza` vem sempre do padrão: ele não é margem de produto, é o
 * custo de limpar a chapa pintada dos dois lados. Por tipo, viraria quatro
 * lugares guardando o mesmo número.
 */
export function margensDoTipo(
  padrao: Margens,
  porTipo: Record<string, MargensDoTipo> | null | undefined,
  tipo: string | null | undefined,
): Margens {
  const dele = porTipo?.[String(tipo ?? '')]
  if (!dele) return padrao
  return {
    com_papel: dele.com_papel,
    sem_papel: dele.sem_papel,
    // ⚠️ A revenda do tipo só sobrepõe quando o tipo TEM uma. Sem isso, um tipo
    // com margens próprias e sem revenda apagaria a revenda do padrão da casa.
    revenda: dele.revenda ?? padrao.revenda,
    adicional_limpeza: padrao.adicional_limpeza,
  }
}

/** Os seis campos da tela de Margens, como o formulário os nomeia. */
export interface CamposMargem {
  cp_100: number; cp_50: number; cp_0: number
  sp_100: number; sp_50: number; sp_0: number
  /** Revenda: `null` em qualquer um dos três desliga a tabela. */
  rv_100?: number | null; rv_50?: number | null; rv_0?: number | null
}

/**
 * A TRADUÇÃO ÚNICA entre o que a tela mostra e o que o cálculo consome.
 *
 * 🔴 Existe para não haver "o campo da tela" e "o campo do banco" divergindo.
 * Foi essa divergência que quebrou o preço em 17/08: a tela gravava a margem
 * global e o cálculo lia a margem por tipo. O Kaique zerou os campos, a tela
 * confirmou o salvamento, e o preço não mudou — ele passou doze minutos da call
 * de 18/08 tentando entender a conta.
 *
 * ⚠️ ZERO É UM VALOR, não "não preenchido". Foi zerando que ele descobriu o
 * bug; se `0` virasse padrão ou nulo aqui, zerar deixaria de ser uma forma de
 * testar o sistema, e some a única ferramenta de conferência que ele tinha.
 */
export function margensDeFormulario(c: CamposMargem): MargensDoTipo {
  const n = (v: number) => (Number.isFinite(v) ? v : 0)
  // 🔴 A REVENDA SÓ EXISTE COM AS TRÊS FAIXAS PREENCHIDAS. Uma faixa vazia
  // viraria zero pelo `n()` acima e venderia aquela metragem pelo custo — o
  // erro que a coluna nula existe para impedir. Meio preenchido é não
  // preenchido.
  const rv = [c.rv_100, c.rv_50, c.rv_0]
  const revendaCompleta = rv.every((v) => v != null && Number.isFinite(Number(v)))
  return {
    com_papel: { ACIMA_100: n(c.cp_100), ACIMA_50: n(c.cp_50), ABAIXO_50: n(c.cp_0) },
    sem_papel: { ACIMA_100: n(c.sp_100), ACIMA_50: n(c.sp_50), ABAIXO_50: n(c.sp_0) },
    revenda: revendaCompleta
      ? { ACIMA_100: Number(c.rv_100), ACIMA_50: Number(c.rv_50), ABAIXO_50: Number(c.rv_0) }
      : null,
  }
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
  /** `null` quando a revenda não está configurada. */
  revenda: number | null
}

/**
 * 🔴 CADA TABELA SAI DA SUA BASE DE CUSTO.
 *
 * DECISÃO DO RODRIGO, 25/08/2026, olhando a tela de conferência:
 *   "Quando é sem papel, ele não vai pegar os valores do líquido, ele vai pegar
 *    os valores do BRUTO. Vai somar todos esses valores do bruto e aí fazer o
 *    multiplicador. Quando for com nota fiscal, aí ele puxa dos líquidos. Com
 *    nota fiscal está certo; o sem nota fiscal tem que puxar do valor bruto."
 *
 *   com nota → custo LÍQUIDO (a empresa credita ICMS e PIS/COFINS na entrada)
 *   sem nota → custo BRUTO   (compra sem nota não gera crédito nenhum)
 *
 * É o modelo da calculadora do Kaique, e é economicamente certo: o crédito de
 * imposto só existe quando existe documento. Sem nota, o custo real da empresa
 * é o valor cheio.
 *
 * ⚠️ HISTÓRICO — EU JÁ TINHA MUDADO ISSO, E ESTAVA ERRADO. Em 17/08 e de novo
 * em 18/08 eu fiz as duas tabelas saírem do líquido, porque o Rodrigo tinha
 * reclamado (com razão) que o SEM NOTA saía mais caro que o com nota em 98 de
 * 371 produtos. Só que apagar a diferença de imposto trata o SINTOMA e destrói
 * a informação: o custo sem nota é maior mesmo, e fingir que não é distorce a
 * margem real de toda venda sem nota.
 *
 * 🔴 A INVERSÃO CONTINUA EXISTINDO E NÃO SE RESOLVE AQUI. Com estas margens
 * (com 70/60/50 · sem 40/32/25) e a razão bruto/líquido de até 1,329, o sem
 * nota fica MAIS CARO em 684 dos 3.120 preços do catálogo — 21,9%. A conta não
 * fecha porque `1,25 × 1,33 > 1,50`.
 *
 * A saída é a margem, não a base: para o sem nota nunca passar o com nota, o
 * markup sem papel precisa ficar abaixo de ~28% (até 50 m), ~20% (50–100 m) e
 * ~13% (acima de 100 m). Enquanto o Kaique não decidir esses números, o piso
 * segue grampeado em `precoCalculado` (`Math.min(semPapel, cheio)`), que impede
 * o efeito mais grave — a trava do mínimo barrar a venda pelo próprio preço de
 * tabela — sem esconder o preço que a régua produz.
 */
export function precosNaFaixa(custo: CustoComposicao, m: Margens, faixa: FaixaMetragem): PrecosDaFaixa {
  return {
    faixa,
    comPapel: arredondar(markup(custo.totalLiquido, m.com_papel[faixa])),
    semPapel: arredondar(markup(custo.totalBruto, m.sem_papel[faixa])),
    // 🔴 REVENDA SAI DO CUSTO LÍQUIDO, como o com papel.
    //
    // Quem revende é lojista, e lojista precisa de nota para creditar o imposto
    // na entrada — não existe revenda sem documento. Partir do bruto cobraria do
    // revendedor um custo de imposto que a Toledo credita, e o preço sairia alto
    // pelo motivo errado.
    //
    // ⚠️ Isto é raciocínio, não instrução do Kaique. Se a revenda dele for sem
    // nota, a base muda aqui — e só aqui.
    revenda: m.revenda ? arredondar(markup(custo.totalLiquido, m.revenda[faixa])) : null,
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
  const { comPapel, semPapel, revenda } = precosNaFaixa(custo, m, faixa)

  // SEM PAPEL já parte do menor preço: não existe um segundo degrau abaixo dele.
  // Mesma regra de `tabela-preco.baseNaTabela`, para as duas origens de preço se
  // comportarem igual na hora de negociar.
  //
  // 🔴 REVENDA NÃO CONFIGURADA CAI NO COM PAPEL, nunca em zero nem em nulo.
  //
  // Se alguém marcar revenda numa venda antes de o Kaique preencher os três
  // markups, o preço tem que sair — e tem que sair pelo mais CARO dos que
  // existem, não pelo mais barato. Cair no com papel erra para o lado que o
  // vendedor percebe (o cliente reclama do preço alto); cair em zero erraria
  // para o lado que ninguém percebe até o fim do mês.
  //
  // A tela não oferece a opção enquanto a revenda for nula — isto é a rede
  // debaixo dela, para o caso de a escolha chegar por importação ou script.
  const daTabela = tabela === 'SEM_NF' ? semPapel : tabela === 'REVENDA' ? (revenda ?? comPapel) : comPapel

  // 🔴 SEM PAPEL É MAIS BARATO QUE COM PAPEL. SEMPRE. É REGRA DE NEGÓCIO.
  //
  // Rodrigo, 09/09/2026: "SEM NF precisa ser mais barato". Não é preferência
  // nem meta — é o que a venda sem nota SIGNIFICA. Nenhuma combinação de custo
  // e markup pode produzir o contrário na tela da vendedora.
  //
  // O que acontecia sem esta linha: com a razão bruto/líquido em 1,33 (bobina
  // com ICMS de 18%), `1,25 × 1,33 = 1,66` contra `1,50` do com papel, e a
  // Telha Termo saía a R$ 93,65 sem papel contra R$ 85,86 com papel. Sem erro,
  // sem aviso, com cara de preço apurado.
  //
  // ⚠️ O GRAMPO ANTIGO NÃO PEGAVA ISSO. `Math.min(semPapel, cheio)`, logo
  // abaixo, protege o PISO — e na tabela SEM_NF o `cheio` JÁ ERA o sem papel,
  // então ele se comparava consigo mesmo e passava reto. A trava do piso e a
  // ordem entre as tabelas são duas perguntas diferentes.
  //
  // ⚠️ E O TETO NÃO É SILENCIOSO. `tetoDoComPapel` sobe junto para a tela poder
  // dizer que grampeou: quando ele é `true`, o cadastro está furado (custo ou
  // markup), e esconder isso trocaria um preço errado por um preço certo com a
  // causa enterrada. Quem vê o aviso vai consertar a origem.
  const cheio = Math.min(daTabela, comPapel)
  const tetoDoComPapel = cheio < daTabela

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
    tetoDoComPapel,
  }
}

// ─── Extrato de conferência ─────────────────────────────────────────────────

export interface ItemDoExtrato {
  descricao: string
  codigo: string
  liquido: number
  bruto: number
  /** O que ENTROU na conta desta tabela — líquido ou bruto, conforme o caso. */
  usado: number
}

export interface ExtratoDoPreco {
  faixa: FaixaMetragem
  metros: number
  tabela: TabelaPreco
  /** Qual coluna de custo alimentou o preço. */
  baseUsada: 'LIQUIDO' | 'BRUTO'
  itens: ItemDoExtrato[]
  custoUsado: number
  markupPct: number
  /** O mesmo markup como o Kaique pensa: 89% → 1,89. */
  multiplicador: number
  preco: number
}

/**
 * DE ONDE VEIO ESTE PREÇO — o extrato que o botão de conferência mostra.
 *
 * 🔴 Pedido do Kaique na call de 18/08/2026: "um botãozinho só para
 * administrador. Ao apertar, mostra o valor de cada insumo que está
 * precificando, qual tabela está usando — se é acima de cem metros, de zero a
 * cinquenta ou de cinquenta a cem — e também o multiplicador. Então por exemplo
 * oitenta por cento, vai estar lá vezes um ponto oito, e daí o valor final."
 *
 * ⚠️ NASCEU DE UM ERRO DE CONFERÊNCIA. Sem ver a origem, ele conferiu
 * 52,57 × 1,80 = R$ 94,63 contra um R$ 94,60 na tela e deu por certo — mas
 * aquele 94,60 era o preço SEM papel a 40%, outra conta inteira. Três centavos
 * separaram a validação do engano, e a conclusão errada ("só o sem papel está
 * quebrado") custou doze minutos de call.
 *
 * Por isso o extrato mostra a CADEIA, não o resultado: um número sozinho pode
 * ser confirmado por acidente; a cadeia que o produziu, não.
 */
export function extratoDoPreco(
  custo: CustoComposicao,
  m: Margens,
  metros: number,
  tabela: TabelaPreco,
): ExtratoDoPreco {
  const faixa = faixaDeMetragem(metros)
  const semPapel = tabela === 'SEM_NF'
  const markupPct = semPapel ? m.sem_papel[faixa] : m.com_papel[faixa]
  // Cada tabela na sua base — ver `precosNaFaixa`. A conferência é onde o
  // Kaique confere na mão, então ela tem que somar a MESMA coluna que o preço
  // usou; mostrar líquido e cobrar bruto seria pior que não ter o botão.
  const custoUsado = semPapel ? custo.totalBruto : custo.totalLiquido
  const mult = 1 + (Number.isFinite(markupPct) ? markupPct : 0) / 100
  return {
    faixa,
    metros,
    tabela,
    baseUsada: semPapel ? 'BRUTO' : 'LIQUIDO',
    itens: custo.itens.map((i) => ({
      descricao: i.descricao,
      codigo: i.codigo,
      liquido: arredondar(i.liquido),
      bruto: arredondar(i.bruto),
      usado: arredondar(semPapel ? i.bruto : i.liquido),
    })),
    custoUsado: arredondar(custoUsado),
    markupPct,
    // 4 casas: 117,35% vira 2,1735 — arredondar a 2 esconderia a escada de faixa.
    multiplicador: Math.round(mult * 10000) / 10000,
    preco: arredondar(markup(custoUsado, markupPct)),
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
 * O TETO DO MARKUP SEM PAPEL para nenhum produto inverter.
 *
 * A ordem entre as tabelas é aritmética, não sorte:
 *
 *     inverte quando   custoBruto/custoLíquido  >  (1+markupCom)/(1+markupSem)
 *
 * Isolando o markup sem papel, o maior valor que ainda mantém o sem nota abaixo
 * do com nota, no PIOR produto do catálogo, é:
 *
 *     markupSem  <  (1+markupCom)/piorRazão − 1
 *
 * 🔴 EXISTE PARA A TELA DE MARGENS RESPONDER, e não só acusar. Kaique ajusta os
 * seis números sozinho (decisão do Rodrigo, 25/08); dizer "127 produtos estão
 * invertidos" sem dizer qual número resolve é dar o problema sem a alavanca.
 *
 * Arredonda PARA BAIXO na primeira casa: para cima entregaria um número que
 * inverte, e o ponto do campo é ser seguro de digitar.
 *
 * ⚠️ O TETO É INCLUSIVO. Nele os dois preços EMPATAM, e empate não é inversão —
 * `invertidos` compara com `>`, não `>=`. Quem compra sem nota não paga mais
 * caro; paga igual, que já é a régua de margem no limite.
 *
 * ⚠️ E O `floor` PRECISA DA FOLGA DE PONTO FLUTUANTE. `1,50/1,25` dá
 * 1,1999999999999997 em JS, e sem o epsilon o teto de 20% saía 19,9% — um
 * décimo a menos, todo dia, sem ninguém entender de onde vinha.
 */
export function tetoDoMarkupSemPapel(markupComPapelPct: number, piorRazao: number): number {
  if (!Number.isFinite(piorRazao) || piorRazao <= 0) return markupComPapelPct
  const teto = ((1 + (Number.isFinite(markupComPapelPct) ? markupComPapelPct : 0) / 100) / piorRazao - 1) * 100
  return Math.floor(teto * 10 + 1e-6) / 10
}

/**
 * A PIOR razão custo bruto ÷ custo líquido entre os produtos comparados.
 *
 * É ela que decide se a régua de margem comporta a diferença de imposto. Sai da
 * lista de invertidos quando há algum; sem invertidos não há o que avisar.
 */
export function piorRazaoDeCusto(invertidos: { comPapel: number; semPapel: number }[], m: Margens): number {
  let pior = 0
  for (const i of invertidos) {
    if (i.comPapel <= 0) continue
    // preco_sem/preco_com = (bruto×(1+ms)) / (liq×(1+mc))  ⇒  razão de custo =
    // (preco_sem/preco_com) × (1+mc)/(1+ms)
    const r =
      (i.semPapel / i.comPapel) *
      ((1 + m.com_papel.ACIMA_100 / 100) / (1 + m.sem_papel.ACIMA_100 / 100))
    if (r > pior) pior = r
  }
  return pior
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
