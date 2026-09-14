/**
 * A APRESENTAÇÃO DA TOLEDO METAIS — a primeira página do orçamento completo.
 *
 * Rodrigo, 14/09/2026: "primeira página mostrando empresa, prova social, quanto
 * tempo no mercado", com referência na proposta da SegEnergy (capa + prova
 * social, e o orçamento na página seguinte).
 *
 * 🔴 NADA AQUI É INVENTADO — cada dado tem a fonte ao lado. Proposta comercial
 * vai para o cliente, e número bonito sem origem é promessa que a Toledo não
 * fez. Dado novo entra COM a fonte, ou não entra.
 *
 *   - Rodrigo, 14/09/2026 (mensagem): "16 anos no mercado", "mais de 5.000.000
 *     m² de telhas fabricados", "+180 avaliações no Google (4.8)".
 *   - toledometais.com, lido em 14/09/2026: "A Toledo atua desde 2010, com mais
 *     de 16 anos de experiência"; "Modernidade é uma das nossas principais
 *     qualidades, com equipamentos de última geração"; as cinco linhas de
 *     produto; "R. Mauro Simões, 660. Itapira-SP"; "(19) 3843-2616"; Instagram
 *     "toledometais"; os depoimentos.
 *
 * ⚠️ DOS QUATRO DEPOIMENTOS DO SITE, SÓ DOIS ENTRAM: os de Wellington e
 * Reginaldo Afonso estão CORTADOS no próprio HTML ("assistência até na instal",
 * "não só no") — completar a frase seria escrever pelo cliente.
 *
 * Sem I/O. Os anos de mercado são contados a partir da fundação, e não
 * gravados como "16": o orçamento impresso em 2027 não pode dizer 16.
 */

/** "A Toledo atua desde 2010" — toledometais.com. */
export const ANO_DE_FUNDACAO = 2010

export interface Depoimento {
  autor: string
  texto: string
}

export const APRESENTACAO_TOLEDO = {
  /** Rodrigo, 14/09/2026: "mais de 5.000.000 m² de telhas fabricados". Em duas partes para caber no cartão. */
  metrosFabricados: { destaque: '+5 milhões', rotulo: 'de m² de telhas fabricados' },
  /**
   * Rodrigo, 14/09/2026: "+180 avaliações no Google (4.8)". ⚠️ FOTOGRAFIA DO
   * DIA: diferente dos anos, não se atualiza sozinho — conferir no Google e
   * trocar aqui de tempos em tempos.
   */
  google: { nota: 4.8, avaliacoes: 180 },
  /** toledometais.com — as linhas de produto, na ordem do site. */
  produtos: [
    'Telhas Térmicas PIR',
    'Telhas Forro',
    'Telhas Termoacústicas',
    'Telhas Termofilme',
    'Telhas Metálicas Simples',
  ],
  /** toledometais.com, literal. */
  modernidade: 'Modernidade é uma das nossas principais qualidades, com equipamentos de última geração.',
  /** toledometais.com, literais e completos (ver o topo). */
  depoimentos: [
    { autor: 'Natara Zanovello', texto: 'Excelência no atendimento. Material de altíssima qualidade.' },
    { autor: 'Hélio Luz', texto: 'Atendimento excelente, indico a todos que precisarem!' },
  ] satisfies Depoimento[],
  /** toledometais.com. */
  endereco: 'R. Mauro Simões, 660 · Itapira/SP',
  telefone: '(19) 3843-2616',
  instagram: '@toledometais',
} as const

/**
 * Anos de mercado na data do documento: ano de `hojeISO` menos a fundação.
 * Em 14/09/2026, 16 — o número que o Rodrigo e o site dizem.
 */
export function anosDeMercado(hojeISO: string): number {
  const ano = Number(hojeISO.slice(0, 4))
  if (!Number.isInteger(ano) || ano < ANO_DE_FUNDACAO) return 0
  return ano - ANO_DE_FUNDACAO
}

/** "4,8" — a nota como se lê no Google. */
export function notaGoogle(nota: number): string {
  return nota.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
}
