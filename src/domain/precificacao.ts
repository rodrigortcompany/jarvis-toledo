/**
 * PRECIFICAÇÃO — valor cheio, faixa de metragem e piso de negociação.
 *
 * ORIGEM: planilha "Precificação 2026" do Kaique (docs/PRECIFICACAO_KAIQUE.md).
 *
 * DECISÃO DO RODRIGO (27/07/2026), que define o vocabulário deste módulo:
 *   "Não coloca sem NF escrito claramente. Coloca apenas o VALOR CHEIO, e depois
 *    o máximo que as medidas conseguem abaixar o valor. Não consegue colocar
 *    MENOS que aquilo."
 *
 *   → `precoCheio` = preço de tabela, o que a vendedora vê primeiro
 *   → `precoPiso`  = o mínimo que ela pode chegar negociando
 *
 * ⚠️ A origem do piso (a coluna "sem NF" da planilha) NÃO aparece em nenhum rótulo,
 * mensagem de erro ou nome de variável daqui pra frente. Para quem usa o sistema
 * existem só "valor" e "mínimo". Isso é intencional — não renomear de volta.
 */

// ─── Faixa de metragem ──────────────────────────────────────────────────────

/**
 * Quem compra mais paga menos por METRO. Verificado nas 437 linhas da planilha:
 * a razão é EXATAMENTE 1,15 e 1,30 sobre o preço base, sem uma exceção.
 * Por isso é regra de domínio, não tabela.
 *
 * ⚠️ A faixa é em METROS LINEARES, não m². As colunas da planilha se chamam
 * literalmente "Preço +50m" e "Preço -50m", e as abas "PRECIFICACAO_METRO".
 */
export type FaixaMetragem = 'ACIMA_100' | 'ACIMA_50' | 'ABAIXO_50'

export const FATOR_FAIXA: Record<FaixaMetragem, number> = {
  ACIMA_100: 1,
  ACIMA_50: 1.15,
  ABAIXO_50: 1.3,
}

export const ROTULO_FAIXA: Record<FaixaMetragem, string> = {
  ACIMA_100: 'acima de 100 m',
  ACIMA_50: 'de 50 a 100 m',
  ABAIXO_50: 'abaixo de 50 m',
}

/**
 * Faixa a partir dos METROS LINEARES do item.
 * Os limites são inclusivos no topo: 100 m exatos ainda é "acima de 100"
 * (quem fecha 100 m leva o melhor preço — não faria sentido punir o número redondo).
 */
export function faixaDeMetragem(metros: number): FaixaMetragem {
  if (!Number.isFinite(metros) || metros <= 0) return 'ABAIXO_50'
  if (metros >= 100) return 'ACIMA_100'
  if (metros >= 50) return 'ACIMA_50'
  return 'ABAIXO_50'
}

/** Aplica o fator da faixa a um preço base (2 casas). */
export function precoNaFaixa(precoBase: number, faixa: FaixaMetragem): number {
  return arredondar(precoBase * FATOR_FAIXA[faixa])
}

// ─── Preço do item ──────────────────────────────────────────────────────────

export interface BasePreco {
  /** Preço por metro linear na faixa acima de 100 m. */
  preco_cheio_base: number
  /** Piso por metro linear na faixa acima de 100 m. `null` = planilha não trouxe piso. */
  preco_piso_base: number | null
}

export interface PrecoItem {
  faixa: FaixaMetragem
  /** Preço de tabela já na faixa do item. */
  cheio: number
  /** Mínimo já na faixa. `null` = sem piso definido para este produto. */
  piso: number | null
  /** Desconto máximo em % que o piso permite. `null` quando não há piso. */
  descontoMaximoPct: number | null
  /**
   * 🔴 O preço foi GRAMPEADO no com papel porque a tabela escolhida saía mais
   * cara que ele.
   *
   * Sem papel mais caro que com papel é impossível como regra de negócio
   * (Rodrigo, 09/09/2026) e perfeitamente possível como aritmética, quando a
   * razão bruto/líquido passa do que os markups comportam. O grampo mantém o
   * preço correto na tela; este campo existe para que a CAUSA não fique
   * enterrada — cadastro furado que ninguém vê continua furado.
   *
   * Opcional porque `precoDoItem` (a origem antiga, pela matriz) não calcula as
   * duas tabelas e não tem como responder.
   */
  tetoDoComPapel?: boolean
}

/** Calcula o preço cheio e o piso do item, já na faixa da metragem. */
export function precoDoItem(base: BasePreco, metros: number): PrecoItem {
  const faixa = faixaDeMetragem(metros)
  const cheio = precoNaFaixa(base.preco_cheio_base, faixa)
  const piso = base.preco_piso_base == null ? null : precoNaFaixa(base.preco_piso_base, faixa)
  return {
    faixa,
    cheio,
    piso,
    // O fator da faixa é o MESMO nos dois, então o % de desconto não muda com a
    // metragem — mas calculamos sobre os valores da faixa para bater com a tela.
    descontoMaximoPct: piso == null || cheio <= 0 ? null : arredondar(100 * (1 - piso / cheio)),
  }
}

// ─── Trava do piso ──────────────────────────────────────────────────────────

export type ResultadoPreco =
  | { ok: true; preco: number }
  | { ok: false; preco: number; piso: number; motivo: string }

/**
 * O preço praticado pode ficar abaixo do mínimo? Não.
 *
 * Produto SEM piso na planilha (caso TELHA TERMOPIR TM40/1100) passa — não há
 * dado para travar, e inventar um piso seria pior que não ter. Nesses casos quem
 * segura é a alçada de desconto da vendedora (domain/alcada).
 */
export function validarPrecoPraticado(preco: number, piso: number | null): ResultadoPreco {
  const p = Number(preco)
  if (!Number.isFinite(p) || p < 0) {
    return { ok: false, preco: 0, piso: piso ?? 0, motivo: 'Valor inválido.' }
  }
  if (piso == null) return { ok: true, preco: arredondar(p) }
  // Tolerância de meio centavo: arredondamento de tela não pode barrar a venda.
  if (p + 0.005 < piso) {
    return {
      ok: false,
      preco: arredondar(p),
      piso,
      motivo: `Valor abaixo do mínimo permitido para este produto (${fmtBRL(piso)} por metro).`,
    }
  }
  return { ok: true, preco: arredondar(p) }
}

/** Preço final após desconto %, já validado contra o piso. */
export function precoComDesconto(cheio: number, descontoPct: number, piso: number | null): ResultadoPreco {
  const d = Number.isFinite(descontoPct) ? Math.min(Math.max(descontoPct, 0), 100) : 0
  return validarPrecoPraticado(arredondar(cheio * (1 - d / 100)), piso)
}

// ─── Auxiliares ─────────────────────────────────────────────────────────────

function arredondar(n: number): number {
  return Math.round(n * 100) / 100
}

function fmtBRL(n: number): string {
  return `R$ ${n.toFixed(2).replace('.', ',')}`
}

/**
 * Chave de busca na matriz de preço. Cor ausente vira string vazia para casar
 * com o índice único do banco (que usa coalesce).
 */
export function chavePreco(args: {
  tipo: string
  maquina: string
  espessura_mm: number | null
  cor_interna: string | null
  cor_externa: string | null
}): string {
  return [
    args.tipo.trim().toUpperCase(),
    args.maquina.trim().toUpperCase(),
    args.espessura_mm ?? '',
    (args.cor_interna ?? '').trim().toUpperCase(),
    (args.cor_externa ?? '').trim().toUpperCase(),
  ].join('|')
}

// ─── Regra do 0,50 mm (cascata de cores) ────────────────────────────────────

export interface CorDisponivel {
  nome: string
  tipo: 'PP' | 'NATURAL'
  espessura_mm: number | null
}

/**
 * Cores válidas para uma espessura de chapa.
 *
 * ORIGEM: comentário do mapa mental "0.50mm não tem opção PRÉ PINTADA" — e a
 * planilha explica o porquê: TODA bobina pré-pintada é 0,43 mm; 0,50 só existe
 * em galvalume natural. Não é regra comercial, é o estoque de matéria-prima.
 *
 * `espessuraChapa` null = sem filtro (mostra tudo).
 */
export function coresParaEspessura(cores: CorDisponivel[], espessuraChapa: number | null): CorDisponivel[] {
  if (espessuraChapa == null) return cores
  return cores.filter((c) => c.espessura_mm == null || Math.abs(c.espessura_mm - espessuraChapa) < 0.005)
}

/** A espessura escolhida elimina as pré-pintadas? (usado para explicar na tela) */
export function bloqueiaPrePintada(cores: CorDisponivel[], espessuraChapa: number | null): boolean {
  if (espessuraChapa == null) return false
  const disponiveis = coresParaEspessura(cores, espessuraChapa)
  return cores.some((c) => c.tipo === 'PP') && !disponiveis.some((c) => c.tipo === 'PP')
}

// ─── Cascata de seleção (mapa mental 2.1) ───────────────────────────────────

/**
 * "Filtros dos produtos: 1- Modelo da telha → se for termoacústica, precisa saber
 *  o EPS (30 ou 50) → 2- Pintura: interna e externa" (mapa mental).
 *
 * A cascata é dirigida pela PRÓPRIA matriz de preço: cada passo só oferece o que
 * existe de verdade na planilha. Isso mata duas classes de erro de uma vez —
 * combinação inexistente e combinação sem preço.
 *
 * A regra do 0,50 mm cai fora de graça: se não existe linha com chapa 0,50 e cor
 * pré-pintada, a cor simplesmente não aparece.
 */
export interface LinhaMatriz {
  tipo: string
  maquina: string
  espessura_mm: number | null
  cor_interna: string | null
  cor_externa: string | null
  preco_cheio_base: number
  preco_piso_base: number | null
}

export interface SelecaoCascata {
  tipo?: string | null
  maquina?: string | null
  espessura_mm?: number | null
  cor_interna?: string | null
  cor_externa?: string | null
}

export interface OpcoesCascata {
  tipos: string[]
  maquinas: string[]
  espessuras: number[]
  coresInternas: string[]
  coresExternas: string[]
  /** Linha resolvida quando a seleção chega a uma combinação única. */
  linha: LinhaMatriz | null
  /** Quantas linhas ainda casam — 0 = combinação inexistente. */
  candidatas: number
}

function casa(v: unknown, escolhido: unknown): boolean {
  if (escolhido === null || escolhido === undefined || escolhido === '') return true
  return String(v ?? '') === String(escolhido)
}

function unicos<T>(vs: T[]): T[] {
  return [...new Set(vs)]
}

export function opcoesCascata(linhas: LinhaMatriz[], sel: SelecaoCascata = {}): OpcoesCascata {
  const porTipo = linhas.filter((l) => casa(l.tipo, sel.tipo))
  const porMaquina = porTipo.filter((l) => casa(l.maquina, sel.maquina))
  const porEspessura = porMaquina.filter((l) => casa(l.espessura_mm, sel.espessura_mm))
  const porInterna = porEspessura.filter((l) => casa(l.cor_interna, sel.cor_interna))
  const finais = porInterna.filter((l) => casa(l.cor_externa, sel.cor_externa))

  return {
    tipos: unicos(linhas.map((l) => l.tipo)).sort(),
    maquinas: unicos(porTipo.map((l) => l.maquina)).sort(),
    espessuras: unicos(porMaquina.map((l) => l.espessura_mm).filter((e): e is number => e != null)).sort((a, b) => a - b),
    coresInternas: unicos(porEspessura.map((l) => l.cor_interna).filter((c): c is string => !!c)).sort(),
    coresExternas: unicos(porInterna.map((l) => l.cor_externa).filter((c): c is string => !!c)).sort(),
    linha: finais.length === 1 ? finais[0] : null,
    candidatas: finais.length,
  }
}

/** O tipo escolhido usa EPS? (TELHA SIMPLES não usa) */
export function exigeEspessura(linhas: LinhaMatriz[], tipo: string | null | undefined): boolean {
  if (!tipo) return false
  return linhas.some((l) => l.tipo === tipo && l.espessura_mm != null)
}


// ─── Pintura eletrostática (mapa mental 2.1) ────────────────────────────────

/**
 * "ELETROSTATICA → TABELA DE CORES (cada cor tem um valor)" (mapa mental).
 *
 * Fonte: tabela ITEM-CORES com valor + carta do fornecedor. A maioria R$ 12,
 * Preto R$ 13, Laranja e Vermelho R$ 14, Amarelo R$ 17.
 *
 * UNIDADE — REGRA FINAL (Rodrigo, 29 e 30/07/2026): "metro linear, mesmo
 * esquema do metro da telha" · "a largura não importa, QUALQUER telha é cobrada
 * por METRO LINEAR — a largura é a mesma matéria-prima para qualquer telha".
 *
 * Ou seja: o valor da tabela de cores é somado DIRETO ao R$/metro. A largura
 * útil NÃO entra em nenhuma conta de dinheiro deste sistema.
 *
 * ⚠️ Aqui existiam `adicionalPorM2` e `adicionalPorMetro`, que convertiam o
 * adicional multiplicando pela largura útil do perfil. Nenhuma tela chamava,
 * mas ficaram removidas de propósito: função que multiplica preço por largura
 * é convite para o bug voltar pela porta dos fundos.
 */

/**
 * Preço final por metro: tabela da faixa + adicional de pintura já convertido.
 * O piso sobe junto — pintar não pode virar brecha para furar o mínimo.
 *
 * ⚠️ O adicional NÃO passa pelo fator da faixa. A faixa é desconto de volume da
 * telha; nada no material do Kaique diz que a pintura barateia com o tamanho do
 * pedido, e inventar isso seria dar desconto que ninguém autorizou.
 */
export function precoComPintura(base: PrecoItem, adicionalMetro: number | null): PrecoItem {
  const add = adicionalMetro != null && Number.isFinite(adicionalMetro) && adicionalMetro > 0 ? arredondar(adicionalMetro) : 0
  if (add === 0) return base
  const cheio = arredondar(base.cheio + add)
  const piso = base.piso == null ? null : arredondar(base.piso + add)
  return {
    faixa: base.faixa,
    cheio,
    piso,
    descontoMaximoPct: piso == null || cheio <= 0 ? null : arredondar(100 * (1 - piso / cheio)),
  }
}

/**
 * Adicional da pintura eletrostática, em R$ POR METRO LINEAR.
 *
 * DECISÃO (Rodrigo, 29/07/2026): "por face, somando ao preço" e
 * "metro linear (mesmo esquema do metro da telha)".
 *
 * Ou seja: o valor cadastrado na cor entra DIRETO no preço por metro, sem
 * multiplicar por largura — exatamente como o preço da telha, onde a largura do
 * perfil já está embutida no valor de cada modelo. É também o que ele já tinha
 * dito em 28/07: "quando falamos m² = 1 unidade".
 *
 * Confirmado em 30/07: "a largura não importa — qualquer telha é cobrada por
 * METRO LINEAR; a largura é a mesma matéria-prima para qualquer telha". Não
 * existe mais nenhuma função de conversão por largura neste arquivo.
 *
 * Pintar os DOIS lados soma as duas faces — são duas demãos, dois custos.
 */
export function adicionalEletrostaticoPorMetro(
  precoSuperiorM2: number | null | undefined,
  precoInferiorM2: number | null | undefined,
): number {
  const val = (v: number | null | undefined) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)
  return arredondar(val(precoSuperiorM2) + val(precoInferiorM2))
}

/**
 * Descrição da pintura, UMA LINHA POR FACE.
 *
 * PEDIDO (Rodrigo, 29/07/2026): "a cor da pintura deve ficar separado por FACE
 * — Pintura eletrostática: FACE SUPERIOR, COR xxxxxx. E outro bloco se tiver
 * face inferior."
 *
 * Antes era uma frase só juntando as duas ("face superior Amarelo, face
 * inferior Branco"). Na folha de produção isso é pior do que parece: quem está
 * na máquina lê rápido e uma linha com duas cores é exatamente onde se troca
 * uma pela outra. Bloco separado por face não deixa dúvida.
 *
 * Devolve [] quando não há pintura — quem chama decide se some ou mostra nada.
 */
export function linhasEletrostatica(corSuperior: string | null, corInferior: string | null, peca = false): string[] {
  // Na PEÇA (cumieira) as faces são externa e interna — "é possivel colocar pintura
  // eletrostática em ambas as faces (interno e externo)" (Rodrigo, 15/09/2026). A
  // superior da telha é a externa (crm/sincronizar-orcamento: cor_superior = externa).
  const [sup, inf] = peca ? ['FACE EXTERNA', 'FACE INTERNA'] : ['FACE SUPERIOR', 'FACE INFERIOR']
  const linhas: string[] = []
  if (corSuperior) linhas.push(`Pintura eletrostática: ${sup}, cor ${corSuperior}`)
  if (corInferior) linhas.push(`Pintura eletrostática: ${inf}, cor ${corInferior}`)
  return linhas
}

/**
 * VALOR DE VENDA DE UM ITEM — a única fórmula do sistema.
 *
 * A telha é vendida por METRO LINEAR (planilha "PRECIFICACAO_METRO"): o preço
 * NÃO se multiplica pela área nem pela largura útil.
 *
 * ⚠️ Existe porque a conta estava escrita DUAS vezes: o servidor
 * (`prepararItens`) fazia `metros × preço` e a tela do pedido fazia
 * `área × preço`. Como a largura útil é 0,92 na TR100, a vendedora lia
 * R$ 4.600 na tela e o sistema cobrava R$ 5.000 do cliente — e nenhum teste
 * pegava, porque cada lado estava internamente coerente. Fórmula de dinheiro
 * duplicada é fórmula que vai divergir; a partir daqui os dois lados chamam
 * esta função.
 *
 * O desconto é grampeado em 0–100 (a alçada por vendedora é validada antes,
 * em domain/alcada) e o arredondamento acontece UMA vez, no fim.
 */
export function valorItemVenda(
  metrosLineares: number,
  precoPorMetro: number | null | undefined,
  descontoPct: number,
): number {
  if (typeof precoPorMetro !== 'number' || !Number.isFinite(precoPorMetro)) return 0
  if (!Number.isFinite(metrosLineares) || metrosLineares <= 0) return 0
  const desc = Math.min(Math.max(Number.isFinite(descontoPct) ? descontoPct : 0, 0), 100)
  return arredondar(metrosLineares * precoPorMetro * (1 - desc / 100))
}

/**
 * NOME DO TIPO DE TELHA — o MESMO DA PLANILHA.
 *
 * Em 04/08/2026 chegamos a traduzir para nome comercial (TELHA SIMPLES → Telha
 * Galvalume, TELHA TERMO → Telha Termoacústica…). O KAIQUE PEDIU PARA VOLTAR:
 * o pessoal da fábrica conhece os nomes da planilha, e ver um nome na planilha
 * e outro na tela é o tipo de diferença que faz alguém orçar a telha errada.
 *
 * O mapa fica vazio de propósito, em vez de a função ser apagada: se um dia a
 * tradução voltar, é preencher aqui — sem caçar as chamadas espalhadas.
 */
const NOME_COMERCIAL: Record<string, string> = {}

export function rotuloTipoTelha(tipo: string | null | undefined): string {
  const t = String(tipo ?? '').trim()
  if (!t) return ''
  return NOME_COMERCIAL[t.toUpperCase()] ?? t
}
