/**
 * CUSTO DE INSUMO — a conta que transforma nota de compra em R$ por metro de telha.
 *
 * ORIGEM: calculadora que o Kaique montou (`Calculadora_Precificacao_Telhas`,
 * recebida em 07/08/2026), que por sua vez traz as fórmulas da aba INSUMOS_CUSTOS
 * da planilha. Este arquivo é um PORT LITERAL daquelas fórmulas — nenhuma delas
 * foi "melhorada" no caminho.
 *
 * PEDIDO (Rodrigo, 07/08/2026): "vamos mudar o JEITO que vamos atualizar os
 * CUSTOS dos produtos da Toledo (…) o Kaique consiga atualizar apenas o custo dos
 * insumos, e o orçamento será mais fácil".
 *
 * A virada de chave: até aqui o preço vinha de uma MATRIZ de 455 linhas
 * (`toledo_precos_matriz`), gerada uma vez a partir da planilha. Quem quisesse
 * mudar um preço tinha que mexer em 455 linhas — ou pedir para alguém regerar a
 * matriz. Agora o preço NASCE do custo do insumo: Kaique muda o quilo da bobina
 * num lugar só e o catálogo inteiro se reprecifica.
 *
 * ─── AS DUAS COLUNAS ────────────────────────────────────────────────────────
 *
 * Todo insumo produz DOIS custos, e essa dualidade é a mesma "com papel × sem
 * papel" que o sistema já usa em `domain/tabela-preco`:
 *
 *   custoLiquido  → a empresa se credita de ICMS e PIS/COFINS, então o que
 *                   realmente sai do caixa é menos que a nota. Base do preço
 *                   COM PAPEL.
 *   custoBruto    → sem crédito de imposto: o que a nota diz, mais IPI e frete.
 *                   Base do preço SEM PAPEL.
 *
 * Por isso o preço COM PAPEL sai mais caro para o cliente mesmo partindo de um
 * custo menor: o markup em cima dele é maior. As duas pontas se encontram na
 * tela de Margens.
 */

// ─── O insumo, como o Kaique cadastra ───────────────────────────────────────

/**
 * `kg`  → o insumo é comprado por quilo e consumido por metro de telha, então
 *         precisa de `peso_kg_por_metro` para virar R$/m (bobinas e cola).
 * `pc`  → o insumo é comprado e consumido por peça, e cada peça já corresponde a
 *         um metro de telha (EPS). Não tem peso.
 */
export type UnidadeInsumo = 'kg' | 'pc'

export interface Insumo {
  /** Preço de compra na nota, por kg ou por peça. */
  custo_bruto: number
  icms_pct: number
  ipi_pct: number
  pis_cofins_pct: number
  /** Frete por kg ou por peça, já rateado pelo Kaique. */
  frete: number
  unidade: UnidadeInsumo
  /** Quantos kg deste insumo entram em UM metro de telha. Só faz sentido em `kg`. */
  peso_kg_por_metro?: number | null
  /**
   * A BOBINA QUE VALE SEM NOTA, quando é outra.
   *
   * 🔴 Achado na planilha "Precificação 2026" (17/08/2026): nas cores Natural, a
   * aba sem NF usa material de OUTRA ORIGEM — a importada (BOB-IMP) no lugar da
   * nacional (BOB-GAL). São 103 linhas na 0,40 e 3 na 0,50, sem exceção: é
   * regra, não erro de digitação. Nas demais cores a bobina é a mesma nas duas
   * tabelas e só o imposto separa.
   *
   * ⚠️ Só afeta `porMetroBruto`. O preço COM nota nunca olha para cá — se
   * olhasse, passaria a cobrar sobre material que não usa, e o erro apareceria
   * como preço baixo demais, que é o tipo de defeito que ninguém reclama.
   */
  sem_nf?: {
    custo_bruto: number
    icms_pct: number
    ipi_pct: number
    pis_cofins_pct: number
    frete: number
  } | null
}

export interface CustoInsumo {
  /** Compra menos os créditos de ICMS e PIS/COFINS, mais o IPI (que não credita). */
  custoLiquido: number
  custoLiquidoFrete: number
  /** R$ por metro de telha, COM crédito de imposto. Alimenta o preço com papel. */
  porMetroLiquido: number
  /** R$ por metro de telha, SEM crédito de imposto. Alimenta o preço sem papel. */
  porMetroBruto: number
}

// ─── A conta ────────────────────────────────────────────────────────────────

/**
 * ⚠️ FÓRMULA LITERAL DA PLANILHA. Três detalhes que parecem erro e não são:
 *
 * 1. ICMS e PIS/COFINS entram MULTIPLICADOS, não somados:
 *    `bruto × (1-icms) × (1-pis)`, e não `bruto × (1-icms-pis)`. Em 18% + 9,25%
 *    a diferença é R$ 0,13 no quilo — que numa telha termo vira quase R$ 1,20
 *    por metro. É assim na planilha e é assim aqui.
 *
 * 2. O IPI SOMA em vez de descontar. IPI não gera crédito para quem não é
 *    industrial na operação, então ele é custo de verdade.
 *
 * 3. O FRETE do insumo por PEÇA não entra no custo líquido — só no bruto.
 *    Isso é uma assimetria da planilha original, não uma decisão nossa. Hoje ela
 *    não muda nenhum número porque todo insumo `pc` está com frete zero; se o
 *    Kaique digitar um frete de EPS, o preço COM PAPEL vai ignorá-lo. A tela de
 *    Insumos avisa quando isso acontece, em vez de a gente "consertar" a fórmula
 *    por conta própria e o sistema passar a divergir da planilha dele.
 */
export function custoDoInsumo(m: Insumo): CustoInsumo {
  const bruto = num(m.custo_bruto)
  const icms = num(m.icms_pct)
  const ipi = num(m.ipi_pct)
  const pis = num(m.pis_cofins_pct)
  const frete = num(m.frete)

  const custoLiquido = bruto * (1 - icms / 100) * (1 - pis / 100) + bruto * (ipi / 100)
  const custoLiquidoFrete = custoLiquido + frete

  // O bruto sai da bobina SEM NOTA quando ela existe (Natural), senão do mesmo
  // insumo. Fórmula da planilha: `(Custo_Bruto + Custo_Bruto×IPI + Frete) × peso`.
  const alt = m.sem_nf
  const brutoSemNf = alt ? num(alt.custo_bruto) : bruto
  const ipiSemNf = alt ? num(alt.ipi_pct) : ipi
  const freteSemNf = alt ? num(alt.frete) : frete
  const brutoComIpiEFrete = brutoSemNf + brutoSemNf * (ipiSemNf / 100) + freteSemNf

  if (m.unidade === 'kg') {
    const peso = num(m.peso_kg_por_metro)
    return {
      custoLiquido,
      custoLiquidoFrete,
      porMetroLiquido: peso * custoLiquidoFrete,
      porMetroBruto: peso * brutoComIpiEFrete,
    }
  }

  return {
    custoLiquido,
    custoLiquidoFrete,
    // ⚠️ item 3 acima: sem o frete, de propósito.
    porMetroLiquido: custoLiquido,
    porMetroBruto: brutoComIpiEFrete,
  }
}

/**
 * O frete deste insumo está sendo ignorado no preço com papel?
 *
 * Existe para a tela poder avisar em vez de o número sumir calado. Ver item 3
 * de `custoDoInsumo`.
 */
export function freteIgnoradoNoLiquido(m: Insumo): boolean {
  return m.unidade === 'pc' && num(m.frete) > 0
}

/**
 * Insumo em kg sem peso por metro é insumo que entra no orçamento valendo ZERO.
 *
 * Foi assim que a trava do preço mínimo ficou muda por uma semana em julho: um
 * campo nulo não dá erro, ele dá zero — e zero passa em qualquer validação. Quem
 * chama isso é a tela de cadastro, para barrar antes de virar preço.
 */
export function insumoIncompleto(m: Insumo): boolean {
  if (m.unidade !== 'kg') return false
  const peso = m.peso_kg_por_metro
  return peso == null || !Number.isFinite(Number(peso)) || Number(peso) <= 0
}

// ─── Soma da composição ─────────────────────────────────────────────────────

/** Uma linha do "de onde vem esse preço" que a vendedora vê no orçamento. */
export interface ItemComposicao {
  descricao: string
  /** Código do insumo, para quem for conferir com a nota de compra. */
  codigo: string
  liquido: number
  bruto: number
  /**
   * Quilos deste insumo em UM metro de telha.
   *
   * Anda junto do custo de propósito: os dois saem da mesma escolha, e mantê-los
   * separados foi como o pedido nasceu com `peso_kg = 0` enquanto o preço estava
   * certo — o sistema sugeria o MENOR caminhão da frota para qualquer carga,
   * porque `sugerirVeiculo` procura o menor que comporta o peso.
   */
  pesoKg?: number
  /**
   * Quanto UM metro de telha consome deste insumo, na UNIDADE DE ESTOQUE dele
   * — não necessariamente quilos. Bobina/cola são comprados a quilo: aqui vale
   * o mesmo número que `pesoKg`. EPS é comprado por PEÇA: aqui vale 1 (uma peça
   * por metro), não o peso da peça — é a mesma distinção que `domain/peso.ts`
   * já faz (`qtd_por_metro × peso_kg_por_unidade` = peso; os dois números não
   * são o mesmo). Confundir os dois faz o EPS "consumir" 0,4 quando a baixa de
   * estoque devia ser 1 peça — off por um fator de 2,5×, calado.
   */
  qtdPorMetro?: number
  /**
   * O MESMO material que a receita (`domain/receita.ts`) referencia por
   * `material_id` — a ponte entre "o que precificou" e "o que dá baixa no
   * estoque". `null`/ausente = este insumo ainda não tem essa ponte (bobina sem
   * `toledo_cores.material_id`, migration 050) e NÃO pode virar consumo calado;
   * ver `consumoDaComposicao` em `domain/composicao-telha.ts`.
   */
  material_id?: string | null
}

export interface CustoComposicao {
  itens: ItemComposicao[]
  /** Quilos por metro linear de telha montada — soma das faces e do isolante. */
  pesoPorMetroKg: number
  /** Custo por metro com crédito de imposto — base do preço COM PAPEL. */
  totalLiquido: number
  /** Custo por metro sem crédito — base do preço SEM PAPEL. */
  totalBruto: number
}

/**
 * Soma a composição inteira. Arredonda UMA vez, no fim.
 *
 * ⚠️ Arredondar item a item e depois somar dá diferença de centavos que ninguém
 * consegue explicar quando o cliente confere a conta. Os itens carregam o valor
 * cheio; só o total (e a exibição) arredondam.
 */
export function somarComposicao(itens: ItemComposicao[]): CustoComposicao {
  let liquido = 0
  let bruto = 0
  let peso = 0
  for (const i of itens) {
    liquido += num(i.liquido)
    bruto += num(i.bruto)
    peso += num(i.pesoKg)
  }
  return {
    itens,
    // 🔴 O TOTAL NÃO É ARREDONDADO AQUI — o markup vem depois.
    //
    // Arredondar o custo antes de multiplicar move o preço final em até um
    // centavo, e o markup AMPLIFICA o erro: meio centavo de custo vira quase um
    // centavo de preço a 1,70×. Foi o que separou o sistema da calculadora do
    // Kaique em 1.081 das 1.296 combinações — todas por exatamente R$ 0,01,
    // nenhuma por regra errada. O HTML dele soma os floats crus, multiplica e só
    // formata no fim; aqui é igual.
    //
    // Quem PRECISA do valor bonito arredonda na hora de mostrar: `extratoDoPreco`
    // devolve `custoUsado: arredondar(...)` para a tela de conferência, e
    // `fmtNum` cuida do resto. Arredondamento é assunto de exibição, não de
    // conta.
    totalLiquido: liquido,
    totalBruto: bruto,
    // 3 casas: o peso vira tonelagem de caminhão, e arredondar a 2 casas por
    // metro erra quilos num pedido de 800 m.
    pesoPorMetroKg: Math.round(peso * 1000) / 1000,
  }
}

// ─── Auxiliares ─────────────────────────────────────────────────────────────

/**
 * Aceita o `numeric` do Postgres, que chega no browser como STRING.
 *
 * Sem isso `4.50 * "6.71"` funciona por coerção mas `"4.50" + "6.71"` vira
 * `"4.506.71"` — e é sempre a soma que quebra, nunca o produto.
 */
function num(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : 0
}

export function arredondar(n: number): number {
  return Math.round(n * 100) / 100
}
