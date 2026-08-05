/**
 * PAGINAÇÃO DAS LISTAS.
 *
 * ORIGEM (Rodrigo, 04/08/2026): "para facilitar a localização dos pedidos,
 * orçamentos, etc… porque orçamento são mais de 2 mil por mês."
 *
 * ⚠️ O QUE ESTAVA ERRADO NÃO ERA SÓ "FALTAR PÁGINA". A lista trazia `.limit(200)`
 * e o rodapé dizia "200 orçamentos" — o número parecia um TOTAL. Com 2 mil por
 * mês, quem olhasse o rodapé leria menos de um décimo do mês como se fosse o mês
 * inteiro. O aviso "mostrando os 200 mais recentes" só aparecia quando batia
 * exatamente 200, então 200 de verdade também acionava o aviso e 199 de 2 mil
 * não acionaria nada.
 *
 * Daqui em diante a lista sabe o TOTAL (count do banco) e diz em qual pedaço
 * dele a pessoa está.
 */

export const POR_PAGINA = 50

export interface Paginacao {
  /** Página atual, 1-based. */
  pagina: number
  /** Total de registros que casam com o filtro — não o que veio nesta página. */
  total: number
  porPagina: number
  totalPaginas: number
  /** Índices para o `.range()` do PostgREST (0-based, inclusivo nas duas pontas). */
  de: number
  ate: number
  /** Número do primeiro e do último registro DESTA página, 1-based, para o rodapé. */
  primeiro: number
  ultimo: number
  temAnterior: boolean
  temProxima: boolean
}

/**
 * Página pedida na URL, saneada.
 *
 * ⚠️ Página além do fim volta para a ÚLTIMA, não para vazio: acontece toda vez
 * que alguém está na página 7 e aperta um filtro que reduz o resultado. Cair
 * numa tela vazia parece "o filtro não achou nada" quando na verdade achou.
 */
export function paginar(paginaBruta: unknown, total: number, porPagina: number = POR_PAGINA): Paginacao {
  const tam = Number.isFinite(porPagina) && porPagina > 0 ? Math.floor(porPagina) : POR_PAGINA
  const t = Number.isFinite(total) && total > 0 ? Math.floor(total) : 0
  const totalPaginas = Math.max(1, Math.ceil(t / tam))

  const pedida = Number(String(paginaBruta ?? '1').trim())
  const pagina = Math.min(Math.max(Number.isFinite(pedida) && pedida >= 1 ? Math.floor(pedida) : 1, 1), totalPaginas)

  const de = (pagina - 1) * tam
  const ate = de + tam - 1

  return {
    pagina,
    total: t,
    porPagina: tam,
    totalPaginas,
    de,
    ate,
    primeiro: t === 0 ? 0 : de + 1,
    ultimo: Math.min(de + tam, t),
    temAnterior: pagina > 1,
    temProxima: pagina < totalPaginas,
  }
}

/**
 * Janela de páginas para os botões: sempre a primeira, a última, e as vizinhas
 * da atual. `null` é onde entra o "…".
 *
 * Sem isso, 2 mil orçamentos com 50 por página renderizariam 40 botões — uma
 * régua de números que ninguém lê e que quebra no celular.
 */
export function janelaDePaginas(pagina: number, totalPaginas: number, vizinhos = 1): (number | null)[] {
  if (totalPaginas <= 1) return [1]
  const marcadas = new Set<number>([1, totalPaginas])
  for (let p = pagina - vizinhos; p <= pagina + vizinhos; p++) {
    if (p >= 1 && p <= totalPaginas) marcadas.add(p)
  }
  const ordenadas = [...marcadas].sort((a, b) => a - b)

  const saida: (number | null)[] = []
  let anterior = 0
  for (const p of ordenadas) {
    // Buraco de exatamente 1 vira o número, não reticências: "1 … 3" ocupa mais
    // espaço que "1 2 3" e esconde uma página a um clique.
    if (anterior && p - anterior === 2) saida.push(anterior + 1)
    else if (anterior && p - anterior > 2) saida.push(null)
    saida.push(p)
    anterior = p
  }
  return saida
}

/**
 * Monta o link de uma página preservando TODOS os filtros já aplicados.
 *
 * ⚠️ É o ponto onde a paginação costuma quebrar: trocar de página perdendo o
 * filtro devolve a pessoa para a lista inteira, e ela nem percebe que os
 * resultados mudaram de universo.
 */
export function hrefPagina(base: string, filtros: Record<string, string | undefined | null>, pagina: number): string {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(filtros)) {
    // `ok`/`erro` ficam de fora: são avisos de uma ação que já aconteceu, e
    // repeti-los a cada troca de página faria o pop-up voltar do nada.
    if (k === 'pagina' || k === 'ok' || k === 'erro') continue
    const s = String(v ?? '').trim()
    if (s) p.set(k, s)
  }
  if (pagina > 1) p.set('pagina', String(pagina))
  const qs = p.toString()
  return qs ? `${base}?${qs}` : base
}
