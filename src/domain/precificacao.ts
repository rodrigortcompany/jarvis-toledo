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
