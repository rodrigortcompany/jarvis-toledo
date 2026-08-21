/**
 * COMO A MERCADORIA ENTROU — com nota ou sem nota.
 *
 * Kaique, 18/08/2026: "quando eu fizer a compra da bobina, eu tenho que
 * mencionar com nota ou sem nota, para eu saber DOIS ESTOQUES: o que eu tenho
 * com nota e o que eu tenho sem nota. Na hora que é sem nota, ele calcula o
 * preço bruto, daí não interfere imposto nenhum."
 *
 * É o que separa as duas linhas do DRE. Sem isso, "vendeu tanto com nota e tanto
 * sem nota" não tem como ser respondido — e ele foi explícito: "não dá para ser
 * tudo misturadão. O estoque é diferente. Da entrada até a saída."
 */
export const ORIGENS_FISCAIS = ['COM_NOTA', 'SEM_NOTA'] as const
export type OrigemFiscal = (typeof ORIGENS_FISCAIS)[number]

export const ROTULO_ORIGEM_FISCAL: Record<OrigemFiscal, string> = {
  COM_NOTA: 'Com nota',
  SEM_NOTA: 'Sem nota',
}

export function origemFiscalValida(v: unknown): v is OrigemFiscal {
  return typeof v === 'string' && (ORIGENS_FISCAIS as readonly string[]).includes(v)
}
