/**
 * FOLHAS DA PRODUÇÃO — uma folha por GRUPO DE PRODUÇÃO, não por pedido.
 *
 * ORIGEM (mapa mental 4.1): "1 folha pra cada Modelo de Telha (Só esse PDF precisa
 * ser dividido)". Na call o Kaique ampliou o critério, e é ele que vale:
 *
 *   "Qualquer coisa que não for do mesmo GRUPO DE PRODUÇÃO tem que ser dividido —
 *    até cor. Um forro amadeirado e um forro branco: dois pedidos de produção."
 *   "Trapézio 40 metade branco e metade preto: geram dois pedidos de produção."
 *   "Quando a gente fala modelo aqui, é MODELO + COR. EPS também."
 *
 * EXCEÇÃO explícita: mesmo modelo e mesma cor, só MEDIDAS diferentes → MESMA folha.
 *   "A não ser que só as medidas sejam diferentes, aí mantém o mesmo papel."
 *
 * POR QUÊ (o custo do erro, na fala do Kaique): "cada um vai pra uma máquina. Senão
 * o mesmo pedido tem que sair de uma máquina e falta máquina." E: "o cara pega no
 * aperto da produção do dia, esquece um, aí cai numa dessa: dois fretes, dois tudo."
 *
 * ESCOPO: SÓ o PDF de produção é dividido. Orçamento e carregamento continuam
 * inteiros ("o restante não tem problema" — Kaique).
 */

/** Campos do item que definem o grupo de produção. Medidas NÃO entram de propósito. */
export interface ItemAgrupavel {
  produto_id: string
  cor_superior?: string | null
  cor_inferior?: string | null
  acabamento_forro?: string | null
  pintura_face?: string | null
  pintura_cor?: string | null
  isolante_tipo?: string | null
  isolante_espessura_mm?: number | string | null
}

export interface FolhaProducao<T> {
  /** Chave estável do grupo (útil como React key e para depurar). */
  chave: string
  /** 1-based — vira "FOLHA 2/4" no cabeçalho. */
  numero: number
  /** Total de folhas do pedido — o "4" de "2/4". */
  total: number
  itens: T[]
}

/** Normaliza um pedaço da chave: vazio/nulo viram '-', texto vira MAIÚSCULA sem espaço. */
function parte(v: unknown): string {
  if (v == null) return '-'
  const s = String(v).trim()
  return s === '' ? '-' : s.toUpperCase()
}

/**
 * Chave do grupo de produção: MODELO + CORES + ACABAMENTO + PINTURA + EPS.
 * Duas telhas com a mesma chave saem na mesma folha, mesmo com medidas diferentes.
 */
export function chaveGrupoProducao(i: ItemAgrupavel): string {
  return [
    parte(i.produto_id),
    parte(i.cor_superior),
    parte(i.cor_inferior),
    parte(i.acabamento_forro),
    parte(i.pintura_face),
    parte(i.pintura_cor),
    parte(i.isolante_tipo),
    parte(i.isolante_espessura_mm),
  ].join('|')
}

/**
 * Divide os itens do pedido em folhas de produção, preservando a ordem de entrada
 * (a 1ª folha é a do 1º item do pedido — previsível para quem confere o papel).
 */
export function agruparFolhasProducao<T extends ItemAgrupavel>(itens: T[]): FolhaProducao<T>[] {
  const grupos = new Map<string, T[]>()
  for (const item of itens) {
    const k = chaveGrupoProducao(item)
    const lista = grupos.get(k)
    if (lista) lista.push(item)
    else grupos.set(k, [item])
  }
  const total = grupos.size
  let numero = 0
  return [...grupos.entries()].map(([chave, itensDoGrupo]) => ({
    chave,
    numero: ++numero,
    total,
    itens: itensDoGrupo,
  }))
}

/**
 * Rótulo "1/4" para o cabeçalho da folha e para o card do PCP (mapa mental 3.3/5.2).
 * Kaique: "se colocar só 'pedido' o cara não sabe quantos tem. Fica vago."
 * Pedido de folha única não ganha rótulo — não há o que confundir.
 */
export function rotuloFolha(numero: number, total: number): string | null {
  return total > 1 ? `${numero}/${total}` : null
}
