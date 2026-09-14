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
 *     "toledometais".
 *   - Depoimentos: os três cartões que o Rodrigo mandou em 14/09/2026 ("nessa
 *     parte pegar 3"), com o texto COMPLETO de cada um.
 *
 * 🔴 SEM NOME DA EQUIPE (Rodrigo, 14/09/2026: "tira o nome da vendedora
 * (creuza, pedro, etc)"). Proposta impressa dura mais que o emprego de qualquer
 * um, e cliente de outra vendedora lendo "fui atendido pela Creuza" pergunta
 * pela Creuza. O resto do texto é do cliente: só o nome sai — "orientado pela
 * vendedora Creuza, que" vira "orientado pela vendedora, que" —, e a frase que só
 * existia para citar o entregador ("feita pelo Cido não poderia deixar de
 * mencionalo") sai inteira. Nada é acrescentado.
 *
 * O tempo da avaliação ("8 meses", "1 ano") NÃO vai para o papel: relativo ao
 * dia do print, envelhece na gaveta do cliente.
 *
 * Sem I/O. Os anos de mercado são contados a partir da fundação, e não
 * gravados como "16": o orçamento impresso em 2027 não pode dizer 16.
 */

/** "A Toledo atua desde 2010" — toledometais.com. */
export const ANO_DE_FUNDACAO = 2010

export interface Depoimento {
  autor: string
  texto: string
  /** "Google" quando o cartão veio de avaliação do Google; `null` no depoimento do site. */
  fonte: 'Google' | null
}

/** Nomes da equipe que apareciam nos depoimentos originais — não podem voltar ao papel. */
export const NOMES_DA_EQUIPE_NOS_DEPOIMENTOS = ['Creuza', 'Creusa', 'Cido', 'Pedro'] as const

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
  /** Os três cartões de 14/09/2026, completos e sem nome da equipe (ver o topo). */
  depoimentos: [
    {
      autor: 'Ivan Antonio de Queiróz',
      fonte: 'Google',
      texto:
        'Empresa excelente! Qualidade e preço imbatíveis. O atendimento foi maravilhoso, onde fui convidado a conhecer o processo de fabricação das telhas. Fui muito bem recebido e orientado pela vendedora, que me ajudou muito na decisão da melhor cor externa e acabamento interno em pintura madeira! Agradeço imensamente pelo apoio.',
    },
    {
      autor: 'Welling Tom',
      fonte: null,
      texto:
        'Um atendimento fantástico, rapidez absurda na entrega, assistência até na instalação e produto de qualidade inenarrável! Fui enrolado por outras empresas por 35 dd! Aqui resolvi e recebi em 6dd. Super indico!',
    },
    {
      autor: 'Paulo Sérgio Rodrigues',
      fonte: 'Google',
      texto:
        'Atendimento de quem sabe e conhece o que está vendendo! Fui atendido pela colaboradora que me ajudou na decisão custo benefício. Minha obra ficou show! Empresa organizada, ótimo atendimento, rapidez na entrega. Super indico material super resistente.',
    },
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
