// Regras puras das CADÊNCIAS comerciais (sequência de tarefas automáticas que
// dispara na entrada de um lead — pedido do Rodrigo, estilo Pipedrive/playbook).
// SEM Next/Supabase. Datas em 'yyyy-mm-dd' com aritmética em UTC (determinística,
// imune a DST/fuso local — CONVENTIONS 8 proíbe setDate(0)/aritmética local).

export type CanalTarefa = 'LIGACAO' | 'WHATSAPP' | 'EMAIL' | 'VISITA' | 'ORCAMENTO' | 'OUTRO'
export type TipoFunilCadencia = 'NOVO' | 'RECORRENCIA' | 'AMBOS'

export const CANAIS: { valor: CanalTarefa; rotulo: string; emoji: string }[] = [
  { valor: 'LIGACAO', rotulo: 'Ligação', emoji: '📞' },
  { valor: 'WHATSAPP', rotulo: 'WhatsApp', emoji: '💬' },
  { valor: 'EMAIL', rotulo: 'E-mail', emoji: '✉️' },
  { valor: 'VISITA', rotulo: 'Visita', emoji: '🚗' },
  { valor: 'ORCAMENTO', rotulo: 'Orçamento', emoji: '📄' },
  { valor: 'OUTRO', rotulo: 'Tarefa', emoji: '✅' },
]

const CANAL_MAP = new Map(CANAIS.map((c) => [c.valor, c]))

export function rotuloCanal(canal: string): string {
  return CANAL_MAP.get(canal as CanalTarefa)?.rotulo ?? canal
}
export function emojiCanal(canal: string): string {
  return CANAL_MAP.get(canal as CanalTarefa)?.emoji ?? '✅'
}
export function canalValido(canal: string): canal is CanalTarefa {
  return CANAL_MAP.has(canal as CanalTarefa)
}

export const TIPOS_FUNIL_CADENCIA: { valor: TipoFunilCadencia; rotulo: string }[] = [
  { valor: 'AMBOS', rotulo: 'Qualquer lead' },
  { valor: 'NOVO', rotulo: 'Só leads novos' },
  { valor: 'RECORRENCIA', rotulo: 'Só clientes recorrentes' },
]

/** Soma N dias a uma data 'yyyy-mm-dd' em UTC (sem DST/fuso). Retorna 'yyyy-mm-dd'. */
export function somarDias(iso: string, n: number): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  dt.setUTCDate(dt.getUTCDate() + n)
  return dt.toISOString().slice(0, 10)
}

export interface PassoCadencia {
  ordem: number
  offset_dias: number
  canal: string
  titulo: string
}

export interface TarefaGerada {
  ordem: number
  canal: CanalTarefa
  data_tarefa: string
  /** Texto salvo em toledo_atividades_crm.texto (com emoji do canal). */
  texto: string
}

/**
 * Gera as tarefas de uma cadência a partir da data de entrada do lead.
 * data_tarefa = entrada + offset_dias. Passos sem título são ignorados.
 */
export function gerarTarefasCadencia(passos: PassoCadencia[], dataEntradaISO: string): TarefaGerada[] {
  const base = dataEntradaISO.slice(0, 10)
  return [...passos]
    .filter((p) => String(p.titulo ?? '').trim().length > 0)
    .sort((a, b) => a.ordem - b.ordem || a.offset_dias - b.offset_dias)
    .map((p) => {
      const canal = (canalValido(p.canal) ? p.canal : 'OUTRO') as CanalTarefa
      const offset = Number.isFinite(p.offset_dias) ? Math.max(0, Math.trunc(p.offset_dias)) : 0
      return {
        ordem: p.ordem,
        canal,
        data_tarefa: somarDias(base, offset),
        texto: `${emojiCanal(canal)} ${String(p.titulo).trim()}`,
      }
    })
}

/**
 * Escolhe a cadência a aplicar na entrada do lead: a `padrao` ativa cujo
 * tipo_funil casa com o do lead (match exato ganha de 'AMBOS'). null = nenhuma.
 */
export function escolherCadencia(
  cadencias: { id: string; tipo_funil: string; padrao?: boolean }[],
  tipoFunilLead: 'NOVO' | 'RECORRENCIA',
): string | null {
  const candidatas = cadencias.filter((c) => c.tipo_funil === tipoFunilLead || c.tipo_funil === 'AMBOS')
  if (candidatas.length === 0) return null
  // match exato do tipo tem prioridade sobre 'AMBOS'
  const exata = candidatas.find((c) => c.tipo_funil === tipoFunilLead)
  return (exata ?? candidatas[0]).id
}

// ─── Validação do editor de passos ───────────────────────────────────────────

export interface ErroPasso {
  indice: number
  msg: string
}

/** Valida os passos de uma cadência no editor. Retorna [] se tudo ok. */
export function validarPassos(passos: PassoCadencia[]): ErroPasso[] {
  const erros: ErroPasso[] = []
  if (passos.length === 0) erros.push({ indice: -1, msg: 'Adicione ao menos um passo.' })
  passos.forEach((p, i) => {
    if (!String(p.titulo ?? '').trim()) erros.push({ indice: i, msg: 'O passo precisa de um título.' })
    if (!Number.isFinite(p.offset_dias) || p.offset_dias < 0) erros.push({ indice: i, msg: 'O prazo (dias) não pode ser negativo.' })
    if (!canalValido(p.canal)) erros.push({ indice: i, msg: 'Canal inválido.' })
  })
  return erros
}

/** Reindexa `ordem` 1..N na ordem do array (usado ao salvar o editor). */
export function reindexar(passos: PassoCadencia[]): PassoCadencia[] {
  return passos.map((p, i) => ({ ...p, ordem: i + 1 }))
}
