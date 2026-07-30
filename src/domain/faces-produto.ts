/**
 * QUANTAS FACES DE BOBINA o produto tem.
 *
 * REGRA (Kaique, áudio de 30/07/2026): "eu vi aqui que você colocou cor
 * superior e cor inferior — se for telha trapézio, daí não teria, né?"
 *
 * Ele está certo, e a distinção é física: a telha TRAPÉZIO é uma chapa só, sai
 * de UMA bobina — logo tem UMA cor. Sanduíche e forro são duas chapas coladas
 * no isolante, cada uma da sua bobina, e por isso podem ter cores diferentes em
 * cima e embaixo.
 *
 * ⚠️ Isto vale para a COR DA BOBINA (pré-pintada), não para a pintura
 * ELETROSTÁTICA: a eletrostática é tinta aplicada depois, e uma chapa única tem
 * dois lados que podem ser pintados. Por isso a escolha de pintura por face
 * continua disponível em qualquer produto — quem tem uma face só é a bobina.
 */

/** Tipos de produto formados por DUAS chapas (duas bobinas). */
const TIPOS_DUAS_FACES = new Set(['SANDUICHE', 'FORRO', 'TERMOACUSTICA', 'TERMOPIR'])

/**
 * O produto tem duas faces de bobina (logo, duas cores possíveis)?
 *
 * Tipo desconhecido devolve `false` — uma face é o caso mais simples e o mais
 * comum; oferecer um segundo campo de cor que não existe faria a vendedora
 * preencher informação que a produção não sabe usar.
 */
export function temDuasFacesDeBobina(tipoProduto: string | null | undefined): boolean {
  if (!tipoProduto) return false
  return TIPOS_DUAS_FACES.has(tipoProduto.trim().toUpperCase())
}

/** Rótulo do campo de cor conforme o produto — "Cor" quando só existe uma. */
export function rotuloCorSuperior(tipoProduto: string | null | undefined): string {
  return temDuasFacesDeBobina(tipoProduto) ? 'Cor superior' : 'Cor da telha'
}
