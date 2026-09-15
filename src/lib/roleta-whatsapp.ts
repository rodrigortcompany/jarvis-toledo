/**
 * A ROLETA DO WHATSAPP — o lado do servidor (banco e uazapi).
 *
 * As DECISÕES moram em `domain/roleta-whatsapp` (testadas ramo a ramo). Aqui fica
 * só o que toca o mundo: ler a configuração, perguntar ao CRM se o telefone é
 * conhecido, ler o histórico da conversa na uazapi, girar a vez e criar o lead.
 *
 * ⚠️ SERVER-ONLY: lê o token da uazapi e o segredo do webhook. Nunca importar de
 * componente client.
 */

import { db } from '@/lib/data'
import { aplicarCadenciaDaEtapa } from '@/app/painel/crm/cadencia-da-etapa'
import {
  origemDoLead,
  proximaDaRoleta,
  resumirConversa,
  variantesDoTelefone,
  type ContatoNoCrm,
  type Decisao,
  type MensagemRecebida,
  type ModoRoleta,
  type Reserva,
  type ResumoConversa,
} from '@/domain/roleta-whatsapp'

export interface ConfigRoleta {
  modo: ModoRoleta
  participantes: string[]
  ultimaVendedoraId: string | null
  numerosIgnorados: string[]
  webhookSegredo: string | null
  uazapiUrl: string | null
  uazapiToken: string | null
  numeroCentral: string | null
}

const limpo = (v: unknown): string | null => {
  const s = String(v ?? '').trim()
  return s || null
}

export async function lerConfigRoleta(): Promise<ConfigRoleta | null> {
  const { data, error } = await db()
    .from('toledo_roleta_whatsapp')
    .select('modo, participantes, ultima_vendedora_id, numeros_ignorados, webhook_segredo, uazapi_url, uazapi_token, numero_central')
    .eq('id', 1)
    .maybeSingle()
  if (error) throw new Error(`roleta: falha ao ler a configuração: ${error.message}`)
  if (!data) return null
  return {
    modo: (['DESLIGADA', 'TESTE', 'LIGADA'].includes(String(data.modo)) ? data.modo : 'DESLIGADA') as ModoRoleta,
    participantes: ((data.participantes as string[] | null) ?? []).filter(Boolean),
    ultimaVendedoraId: limpo(data.ultima_vendedora_id),
    numerosIgnorados: (data.numeros_ignorados as string[] | null) ?? [],
    webhookSegredo: limpo(data.webhook_segredo),
    uazapiUrl: limpo(data.uazapi_url)?.replace(/\/+$/, '') ?? null,
    uazapiToken: limpo(data.uazapi_token),
    numeroCentral: limpo(data.numero_central)?.replace(/\D/g, '') || null,
  }
}

const ETAPAS_FECHADAS = new Set(['VENDIDO', 'PERDIDO'])

export interface ContatoEncontrado extends ContatoNoCrm {
  clienteId: string | null
  jaComprou: boolean
}

/** O que o CRM sabe desse telefone — negócios (pelo telefone do contato ou do cliente) e cadastro. */
export async function contatoNoCrm(telefone: string): Promise<ContatoEncontrado> {
  const { data, error } = await db().rpc('toledo_roleta_contato', { p_variantes: variantesDoTelefone(telefone) })
  // 🔴 Erro não pode virar "contato novo": seria lead duplicado para cliente com negócio aberto.
  if (error) throw new Error(`roleta: falha ao buscar o contato: ${error.message}`)
  const r = (data ?? {}) as {
    clientes?: { id: string; vendedor_id: string | null }[]
    negocios?: { id: string; vendedor_id: string | null; etapa: string; cliente_id: string | null }[]
  }
  const negocios = r.negocios ?? []
  const clientes = r.clientes ?? []
  const aberto = negocios.find((n) => !ETAPAS_FECHADAS.has(n.etapa))
  return {
    existe: negocios.length > 0 || clientes.length > 0,
    negocioAberto: aberto ? { vendedorId: aberto.vendedor_id } : null,
    vendedoraDona: negocios.find((n) => n.vendedor_id)?.vendedor_id ?? clientes.find((c) => c.vendedor_id)?.vendedor_id ?? null,
    clienteId: clientes[0]?.id ?? negocios.find((n) => n.cliente_id)?.cliente_id ?? null,
    jaComprou: negocios.some((n) => n.etapa === 'VENDIDO'),
  }
}

/**
 * NO MODO TESTE nenhum negócio é criado — então a segunda mensagem do mesmo lead
 * encontraria o contato "sem negócio" e rodaria a roleta de novo, pulando a vez
 * de alguém. O que o teste já distribuiu conta como negócio aberto.
 */
export async function aberturaSimuladaNoTeste(telefone: string, mensagemId: string): Promise<{ vendedorId: string | null } | null> {
  const { data, error } = await db()
    .from('toledo_roleta_eventos')
    .select('vendedor_id')
    .in('telefone', variantesDoTelefone(telefone))
    .eq('modo', 'TESTE')
    .in('decisao', ['ROLETA', 'MESMA_VENDEDORA'])
    .neq('mensagem_id', mensagemId)
    .order('recebido_em', { ascending: false })
    .limit(1)
  if (error) throw new Error(`roleta: falha ao ler o teste: ${error.message}`)
  const linha = (data ?? [])[0] as { vendedor_id: string | null } | undefined
  return linha ? { vendedorId: linha.vendedor_id } : null
}

/**
 * O histórico da conversa na uazapi — o nó "HTTP Request" do n8n (`/message/find`).
 * `null` quando não dá para ler (sem token, fora do ar, resposta torta): a decisão
 * vira SEM_DONA em vez de adivinhar primeiro contato.
 */
export async function lerConversaUazapi(cfg: ConfigRoleta, chatId: string): Promise<ResumoConversa | null> {
  if (!cfg.uazapiUrl || !cfg.uazapiToken) return null
  try {
    const r = await fetch(`${cfg.uazapiUrl}/message/find`, {
      method: 'POST',
      headers: { token: cfg.uazapiToken, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ chatid: chatId, limit: 50 }),
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    })
    if (!r.ok) return null
    const corpo = (await r.json()) as { messages?: unknown }
    if (!Array.isArray(corpo.messages)) return null
    return resumirConversa(corpo.messages)
  } catch {
    return null
  }
}

/**
 * Reserva a mensagem ANTES de decidir. `mensagem_id` é UNIQUE: a uazapi reenvia o
 * webhook quando não recebe 200, e a segunda entrega não pode girar a roleta de novo.
 */
export async function reservarMensagem(
  m: MensagemRecebida,
  modo: Exclude<ModoRoleta, 'DESLIGADA'>,
): Promise<Reserva> {
  // Reserva esquecida (função que morreu no meio) não pode travar o telefone para
  // sempre: passados 2 minutos, ela é descartada.
  await db()
    .from('toledo_roleta_eventos')
    .delete()
    .eq('telefone', m.telefone)
    .eq('decisao', 'PROCESSANDO')
    .lt('recebido_em', new Date(Date.now() - 120_000).toISOString())
  const { error } = await db()
    .from('toledo_roleta_eventos')
    .insert({
      mensagem_id: m.mensagemId,
      telefone: m.telefone,
      nome: m.nome,
      origem: m.anuncio ? 'ANUNCIO' : 'ORGANICO',
      decisao: 'PROCESSANDO',
      modo,
    })
  if (!error) return 'nova'
  if (error.code === '23505') {
    // Duas travas únicas: a do telefone (migration 077) é "espere a vez"; a do
    // `mensagem_id` é reenvio da mesma mensagem.
    return /um_processando_por_telefone/.test(`${error.message} ${error.details ?? ''}`) ? 'ocupado' : 'repetida'
  }
  throw new Error(`roleta: falha ao reservar a mensagem: ${error.message}`)
}

/** Devolve a reserva quando o processamento falhou antes de criar qualquer coisa — o reenvio da uazapi tenta de novo. */
export async function liberarMensagem(mensagemId: string): Promise<void> {
  await db().from('toledo_roleta_eventos').delete().eq('mensagem_id', mensagemId).eq('decisao', 'PROCESSANDO')
}

export async function concluirEvento(
  mensagemId: string,
  r: { decisao: Decisao | 'ERRO'; motivo: string; vendedorId?: string | null; negocioId?: string | null },
): Promise<void> {
  const { error } = await db()
    .from('toledo_roleta_eventos')
    .update({ decisao: r.decisao, motivo: r.motivo.slice(0, 500), vendedor_id: r.vendedorId ?? null, negocio_id: r.negocioId ?? null })
    .eq('mensagem_id', mensagemId)
  if (error) throw new Error(`roleta: falha ao registrar a decisão: ${error.message}`)
}

/** Vendedoras que podem receber: participantes da roleta que continuam ativas, na ordem da roleta. */
async function participantesAtivas(participantes: string[]): Promise<string[]> {
  if (participantes.length === 0) return []
  const { data, error } = await db().from('toledo_profiles').select('user_id').in('user_id', participantes).eq('papel', 'vendedor').eq('ativo', true)
  if (error) throw new Error(`roleta: falha ao ler as vendedoras: ${error.message}`)
  const ativas = new Set(((data ?? []) as { user_id: string }[]).map((p) => p.user_id))
  return participantes.filter((id) => ativas.has(id))
}

/**
 * A VEZ DE QUEM — gira o ponteiro com trava otimista: só grava se ninguém girou
 * entre a leitura e a escrita. Duas mensagens de leads diferentes no mesmo
 * segundo não entregam os dois para a mesma vendedora.
 */
export async function girarRoleta(participantes: string[]): Promise<string | null> {
  const fila = await participantesAtivas(participantes)
  if (fila.length === 0) return null
  for (let tentativa = 0; tentativa < 6; tentativa++) {
    const { data: atual, error: e1 } = await db().from('toledo_roleta_whatsapp').select('ultima_vendedora_id').eq('id', 1).maybeSingle()
    if (e1 || !atual) throw new Error(`roleta: falha ao ler a vez: ${e1?.message ?? 'sem configuração'}`)
    const ultima = (atual.ultima_vendedora_id as string | null) ?? null
    const proxima = proximaDaRoleta(fila, ultima)
    if (!proxima) return null
    const q = db().from('toledo_roleta_whatsapp').update({ ultima_vendedora_id: proxima }).eq('id', 1)
    const { data: gravou, error: e2 } = await (ultima ? q.eq('ultima_vendedora_id', ultima) : q.is('ultima_vendedora_id', null)).select('id')
    if (e2) throw new Error(`roleta: falha ao girar a vez: ${e2.message}`)
    if ((gravou ?? []).length === 1) return proxima
  }
  throw new Error('roleta: não consegui girar a vez (concorrência)')
}

export async function nomeDaVendedora(id: string | null): Promise<string | null> {
  if (!id) return null
  const { data } = await db().from('toledo_profiles').select('nome').eq('user_id', id).maybeSingle()
  return (data?.nome as string | undefined) ?? null
}

/**
 * O LEAD NO FUNIL — "Novo lead", na carteira da vendedora, com a mesma primeira
 * tarefa de follow-up do lead criado à mão.
 *
 * Sem cidade de propósito: o cadastro manual exige (frete), mas a mensagem do
 * WhatsApp não traz. A vendedora completa na primeira conversa.
 */
export async function criarLeadDaRoleta(args: {
  mensagem: MensagemRecebida
  contato: ContatoEncontrado
  vendedoraId: string
  decisao: 'ROLETA' | 'MESMA_VENDEDORA'
}): Promise<string> {
  const { mensagem: m, contato, vendedoraId, decisao } = args
  const base = {
    vendedor_id: vendedoraId,
    etapa: 'LEAD',
    tipo_funil: contato.jaComprou ? 'RECORRENCIA' : 'NOVO',
    origem: origemDoLead(m),
  }
  const insert: Record<string, unknown> = contato.clienteId
    ? { ...base, cliente_id: contato.clienteId }
    : { ...base, contato_nome: m.nome ?? m.telefone, contato_telefone: m.telefone }

  const { data, error } = await db().from('toledo_negocios').insert(insert).select('id').single()
  if (error || !data) throw new Error(`roleta: falha ao criar o negócio: ${error?.message ?? 'sem retorno'}`)
  const negocioId = data.id as string

  const nome = await nomeDaVendedora(vendedoraId)
  const como = decisao === 'ROLETA' ? `roleta: vez de ${nome ?? 'vendedora'}` : `cliente da carteira de ${nome ?? 'vendedora'}, sem roleta`
  await db()
    .from('toledo_atividades_crm')
    .insert({ negocio_id: negocioId, tipo: 'NOTA', texto: `Lead do WhatsApp${m.anuncio ? ' (anúncio)' : ''} — ${como}.`, usuario_id: null })
  try {
    await aplicarCadenciaDaEtapa(negocioId, 'LEAD', vendedoraId, vendedoraId)
  } catch {
    // Cadência é best-effort, como no lead manual: nunca derruba a criação.
  }
  // Sem telefone na auditoria: o registro completo da mensagem está em toledo_roleta_eventos.
  await db()
    .from('toledo_auditoria')
    .insert({ usuario_id: null, acao: 'roleta.criar_lead', entidade: 'negocio', entidade_id: negocioId, depois: { ...base, decisao } })
  return negocioId
}
