/**
 * QUEM PODE RECEBER PINTURA ELETROSTÁTICA.
 *
 * REGRA (Rodrigo, 31/07/2026), dita duas vezes — uma para cada cor da cascata:
 * "COR INTERNA (se for cor de bobina PRÉ-PINTADA, somente liberar pintura
 * eletrostática se for material NATURAL)" · idem para COR EXTERNA.
 *
 * Ou seja: só se pinta chapa NUA. A bobina pré-pintada já sai da siderúrgica com
 * a tinta curada em forno; jogar eletrostática por cima é retrabalho que não
 * adere direito — e, pior, é uma venda que a fábrica não consegue entregar como
 * prometido. Barrar na hora do orçamento é mais barato do que descobrir na
 * máquina.
 *
 * Bobinas naturais hoje: Natural 0,40 / 0,50 / 0,65 (galvalume nu).
 * Pré-pintadas (PP): Amadeirado, Branco, Cerâmica, Grafite, Preto.
 *
 * ⚠️ A regra é POR FACE. Numa sanduíche a face de cima pode ser natural e a de
 * baixo pré-pintada: aí só a de cima aceita pintura.
 */

/** Cor de bobina do catálogo (`toledo_cores`). `tipo`: NATURAL | PP | ELETROSTATICA. */
export interface CorBobina {
  nome: string
  tipo: string
}

/** Normaliza nome de cor para comparar (sem acento, maiúsculo, sem espaço nas pontas). */
function chave(s: string | null | undefined): string {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toUpperCase()
    .trim()
}

/**
 * A bobina desta cor é NATURAL (chapa nua)?
 *
 * Cor desconhecida devolve `false` — fail-closed. Se o cadastro não sabe dizer
 * o que é aquela bobina, o sistema não libera pintura em cima dela.
 */
export function bobinaEhNatural(nomeDaCor: string | null | undefined, cores: CorBobina[]): boolean {
  const k = chave(nomeDaCor)
  if (!k) return false
  const cor = cores.find((c) => chave(c.nome) === k)
  return cor?.tipo === 'NATURAL'
}

export interface CoresDaTelha {
  /** Cor da bobina de baixo (face inferior). */
  cor_interna?: string | null
  /** Cor da bobina de cima (face superior). */
  cor_externa?: string | null
}

export interface FacesPintaveis {
  superior: boolean
  inferior: boolean
}

/**
 * Quais faces aceitam eletrostática, dadas as cores escolhidas na cascata.
 *
 * ⚠️ TELHA SIMPLES é chapa ÚNICA e a matriz grava a cor ora em `cor_interna`,
 * ora em `cor_externa` (a outra fica null). Nesse caso a única cor existente
 * governa as DUAS faces — é a mesma chapa, com dois lados pintáveis.
 */
export function facesPintaveis(sel: CoresDaTelha, cores: CorBobina[]): FacesPintaveis {
  const temInterna = chave(sel.cor_interna) !== ''
  const temExterna = chave(sel.cor_externa) !== ''

  // Chapa única: a cor que existir vale para os dois lados.
  if (temInterna !== temExterna) {
    const unica = temInterna ? sel.cor_interna : sel.cor_externa
    const ok = bobinaEhNatural(unica, cores)
    return { superior: ok, inferior: ok }
  }

  return {
    superior: bobinaEhNatural(sel.cor_externa, cores),
    inferior: bobinaEhNatural(sel.cor_interna, cores),
  }
}

/** Frase curta para a tela explicar por que a face está bloqueada. */
export function motivoBloqueio(corDaBobina: string | null | undefined): string {
  const nome = String(corDaBobina ?? '').trim()
  return nome
    ? `${nome} é bobina pré-pintada — eletrostática só em chapa natural.`
    : 'Escolha a cor da bobina primeiro.'
}
