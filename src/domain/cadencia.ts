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

// ─── Motor por realização (migration 046) ───────────────────────────────────
//
// 🔴 UMA TAREFA POR VEZ. Thiago, assessor comercial, 07/08/2026:
//
//   "Se o vendedor vê seis atividades atrasadas, ele vai pro próximo dia. Se ele
//    vê só uma, ele faz — 'só uma, vou resolver' — e aí já vem a próxima."
//
// `gerarTarefasCadencia` (acima) cria a fila inteira na entrada do lead e é o
// que existia antes. Aqui a régua é por ETAPA e por REALIZAÇÃO: entrou na etapa
// nasce a primeira, concluiu nasce a próxima. Uma tarefa perdida não derruba as
// sete seguintes, porque as sete seguintes ainda não existem.
//
// Os passos e os scripts foram copiados do Pipedrive da Toledo em 13/08/2026 —
// ver `docs/CADENCIA-PIPEDRIVE.md`.

export interface PassoEtapa {
  ordem: number
  etapa: string | null
  offset_dias: number
  canal: string
  titulo: string
  /** Script pronto para a vendedora copiar — o "mastigado" do Thiago. */
  mensagem?: string | null
  /** Renova todo dia até o lead sair da etapa (caso "Em orçamento"). */
  looping?: boolean | null
}

const daEtapa = (passos: PassoEtapa[], etapa: string) =>
  passos.filter((p) => p.etapa === etapa && String(p.titulo ?? '').trim()).sort((a, b) => a.ordem - b.ordem)

/** O passo que nasce quando o negócio ENTRA na etapa. null = etapa sem régua. */
export function primeiroDaEtapa(passos: PassoEtapa[], etapa: string): PassoEtapa | null {
  return daEtapa(passos, etapa)[0] ?? null
}

/**
 * O passo que nasce ao CONCLUIR o de ordem `ordemAtual`.
 *
 * `null` quando a régua daquela etapa acabou — é esse null que carimba
 * `cadencia_terminou_em` e começa a contagem do lead perdido. Passo em
 * `looping` devolve a si mesmo: "Em orçamento" se renova até o lead sair da
 * etapa, em vez de terminar.
 */
export function proximoDaEtapa(passos: PassoEtapa[], etapa: string, ordemAtual: number): PassoEtapa | null {
  const lista = daEtapa(passos, etapa)
  const atual = lista.find((p) => p.ordem === ordemAtual)
  if (atual?.looping) return atual
  return lista.find((p) => p.ordem > ordemAtual) ?? null
}

/**
 * Monta a tarefa de um passo a partir da data-base (entrada na etapa, ou a
 * conclusão da tarefa anterior).
 *
 * O script vai junto no texto de propósito: a vendedora abre a tarefa e já tem
 * o que falar, sem procurar em outro lugar.
 */
export function tarefaDoPasso(passo: PassoEtapa, dataBaseISO: string): TarefaGerada {
  const canal = (canalValido(passo.canal) ? passo.canal : 'OUTRO') as CanalTarefa
  const offset = Number.isFinite(passo.offset_dias) ? Math.max(0, Math.trunc(passo.offset_dias)) : 0
  const script = String(passo.mensagem ?? '').trim()
  return {
    ordem: passo.ordem,
    canal,
    data_tarefa: somarDias(dataBaseISO.slice(0, 10), offset),
    // Sem script, nada de separador solto pendurado no fim do texto.
    texto: `${emojiCanal(canal)} ${String(passo.titulo).trim()}${script ? `\n\n${script}` : ''}`,
  }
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

// ─── Follow-up pós-entrega (mapa mental 1.6) ───────────────────────────────

/**
 * "Após 3 dias da ENTREGA do pedido, entrar um AVISO/TAREFA para fazer o
 *  Follow-up e perguntar como foi, avaliar, etc" (mapa mental, literal).
 *
 * ⚠️ Não confundir com a mensagem POS_ENTREGA_D7 do WhatsApp, que já existia:
 * aquela fala com o CLIENTE em D+7; esta é uma TAREFA INTERNA para o VENDEDOR
 * em D+3. São coisas diferentes, com dono e prazo diferentes.
 */
export const DIAS_FOLLOWUP_POS_ENTREGA = 3

export interface TarefaPosEntrega {
  data_tarefa: string
  texto: string
}

/** Tarefa de follow-up a partir da data de entrega (ISO 'YYYY-MM-DD'). */
export function tarefaPosEntrega(entregaISO: string, numeroPedido?: number | null): TarefaPosEntrega {
  return {
    data_tarefa: somarDias(entregaISO, DIAS_FOLLOWUP_POS_ENTREGA),
    texto:
      `Follow-up pós-entrega${numeroPedido != null ? ` do pedido ${numeroPedido}` : ''}: ` +
      'ligar para o cliente, perguntar como foi a entrega e pedir a avaliação.',
  }
}
