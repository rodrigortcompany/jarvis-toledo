/**
 * REMONTE — dobra especial na ponta da telha, feita a partir de um DESENHO.
 *
 * ORIGEM (Rodrigo, lista de ajustes de 31/07/2026):
 *   "REMONTE: sim/não → superior/inferior → medida em cm → tem pingadeira?
 *    → avisar o PCP para ACOMPANHAR PELO DESENHO"
 *
 * É uma CASCATA: as perguntas seguintes só existem se a anterior foi respondida.
 * Marcar remonte sem dizer a ponta produz uma peça que ninguém sabe fabricar —
 * por isso a validação é dura aqui e no banco (constraint de coerência na 034).
 *
 * ⚠️ O remonte NÃO entra no metro linear cobrado nem na área consumida.
 * A pingadeira soma porque o Rodrigo mandou somar com a conta na mão ("5 m de
 * telha + 3 cm = 5,03 m lineares"). Para o remonte ele descreveu a cascata e o
 * aviso ao PCP — não a conta. Somar por dedução mudaria o preço de todo
 * orçamento com remonte sem ninguém ter pedido (Constitution Art. IV).
 * Se for para somar, é uma linha em `comprimentoEfetivoM` (src/domain/area.ts).
 *
 * ⚠️ A pingadeira DO REMONTE é independente da pingadeira DA TELHA. A telha pode
 * ter pingadeira na ponta de baixo e o remonte ter a dele em cima — são dois
 * campos porque são duas dobras em lugares diferentes da mesma peça.
 */

export type PosicaoRemonte = 'SUPERIOR' | 'INFERIOR'

export const POSICOES_REMONTE: { valor: PosicaoRemonte; rotulo: string }[] = [
  { valor: 'SUPERIOR', rotulo: 'Superior' },
  { valor: 'INFERIOR', rotulo: 'Inferior' },
]

/** Aviso que a folha de produção estampa quando o pedido tem remonte. */
export const AVISO_DESENHO = 'ACOMPANHAR PELO DESENHO'

export interface Remonte {
  remonte?: boolean | null
  remonte_posicao?: PosicaoRemonte | string | null
  /** `string` porque numeric do Postgres chega como texto no PostgREST. */
  remonte_tamanho_cm?: number | string | null
  remonte_pingadeira?: boolean | null
}

/** Tem remonte de verdade (marcado E com a ponta definida). */
export function temRemonte(m: Remonte): boolean {
  return Boolean(m.remonte) && posicaoValida(m.remonte_posicao)
}

function posicaoValida(p: unknown): p is PosicaoRemonte {
  return p === 'SUPERIOR' || p === 'INFERIOR'
}

export type ValidacaoRemonte = { ok: true } | { ok: false; erro: string }

/**
 * Valida a cascata. Só reclama de quem MARCOU remonte — medida sem remonte
 * passa direto, inclusive as milhares que já existem no banco.
 */
export function validarRemonte(m: Remonte): ValidacaoRemonte {
  if (!m.remonte) return { ok: true }
  if (!posicaoValida(m.remonte_posicao)) {
    return { ok: false, erro: 'Remonte marcado sem a posição (superior ou inferior).' }
  }
  const cm = Number(m.remonte_tamanho_cm)
  if (m.remonte_tamanho_cm != null && (!Number.isFinite(cm) || cm <= 0)) {
    return { ok: false, erro: 'Tamanho do remonte inválido — informe os centímetros ou deixe em branco.' }
  }
  return { ok: true }
}

/**
 * Normaliza o que veio do formulário para o formato do banco.
 * Sem remonte, tudo o que dependia dele é zerado — senão um "sim" desfeito
 * deixa posição e centímetros órfãos gravados, e a folha imprime remonte
 * numa telha que não tem.
 */
export function normalizarRemonte(m: Remonte): {
  remonte: boolean
  remonte_posicao: PosicaoRemonte | null
  remonte_tamanho_cm: number | null
  remonte_pingadeira: boolean
} {
  if (!temRemonte(m)) {
    return { remonte: false, remonte_posicao: null, remonte_tamanho_cm: null, remonte_pingadeira: false }
  }
  const cm = Number(m.remonte_tamanho_cm)
  return {
    remonte: true,
    remonte_posicao: m.remonte_posicao as PosicaoRemonte,
    remonte_tamanho_cm: Number.isFinite(cm) && cm > 0 ? cm : null,
    remonte_pingadeira: Boolean(m.remonte_pingadeira),
  }
}

/**
 * Linha do remonte para a FOLHA DE PRODUÇÃO, em caixa alta como o resto da folha.
 * Ex.: "REMONTE SUPERIOR 15 CM C/ PINGADEIRA". Sem remonte → null (a folha
 * simplesmente não imprime a linha).
 */
export function rotuloRemonte(m: Remonte): string | null {
  if (!temRemonte(m)) return null
  const partes = ['REMONTE', m.remonte_posicao === 'SUPERIOR' ? 'SUPERIOR' : 'INFERIOR']
  const cm = Number(m.remonte_tamanho_cm)
  if (Number.isFinite(cm) && cm > 0) partes.push(`${fmtCm(cm)} CM`)
  if (m.remonte_pingadeira) partes.push('C/ PINGADEIRA')
  return partes.join(' ')
}

/** Alguma medida do pedido tem remonte? É o gatilho do aviso na folha. */
export function exigeDesenho(medidas: Remonte[]): boolean {
  return medidas.some(temRemonte)
}

/** Centímetros sem casa decimal inútil (15 → "15", 12.5 → "12,5"). */
function fmtCm(n: number): string {
  return (Math.round(n * 100) / 100).toString().replace('.', ',')
}
