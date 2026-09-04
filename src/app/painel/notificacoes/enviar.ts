// Núcleo de ENVIO das notificações ao cliente (server-only). Adaptador uazapi +
// orquestrador dispararNotificacao (usado pelo gatilho do PCP, pelo cron do D+7 e
// pelo "enviar teste"). É SEMPRE best-effort: nunca lança pro chamador (não pode
// derrubar a transição de status do pedido). Todo disparo vira uma linha de log.
import 'server-only'
import { db, fmtData, fmtNum } from '@/lib/data'
import { hojeSP } from '@/domain/kanban'
import { somarDias } from '@/domain/cadencia'
import { renderTemplate, normalizarNumeroEnvio, type EventoNotif, type MidiaAnexo } from '@/domain/notificacao'

interface Config {
  base_url: string | null
  instancia: string | null
  token: string | null
  ativo: boolean
}

export async function carregarConfig(): Promise<Config | null> {
  const { data } = await db().from('toledo_notif_config').select('base_url, instancia, token, ativo').eq('id', 1).maybeSingle()
  return (data as Config) ?? null
}

// ── Adaptador uazapi ─────────────────────────────────────────────────────────
async function postUaz(cfg: Config, path: string, body: unknown): Promise<{ ok: boolean; data?: Record<string, unknown>; erro?: string }> {
  try {
    const r = await fetch(`${String(cfg.base_url).replace(/\/$/, '')}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', token: String(cfg.token ?? '') },
      body: JSON.stringify(body),
    })
    const txt = await r.text()
    if (!r.ok) return { ok: false, erro: `HTTP ${r.status}: ${txt.slice(0, 240)}` }
    let data: Record<string, unknown> = {}
    try {
      data = JSON.parse(txt)
    } catch {
      /* resposta não-JSON, tudo bem */
    }
    return { ok: true, data }
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : 'falha de rede' }
  }
}

/** Resultado de um envio pelo canal. */
type ResultadoCanal = { status: 'ENVIADO' | 'ERRO' | 'SEM_CANAL'; erro?: string; ref?: string }

/** Envia texto (+ mídia best-effort) pelo uazapi. Sem canal configurado → SEM_CANAL. */
async function enviarPeloCanal(numero: string | null, corpo: string, midia: MidiaAnexo[]): Promise<ResultadoCanal> {
  const cfg = await carregarConfig()
  if (!cfg || !cfg.ativo || !cfg.base_url || !cfg.token) return { status: 'SEM_CANAL', erro: 'Canal WhatsApp não configurado/ativo.' }
  if (!numero) return { status: 'ERRO', erro: 'Cliente sem telefone válido.' }

  const t = await postUaz(cfg, '/send/text', { number: numero, text: corpo })
  if (!t.ok) return { status: 'ERRO', erro: t.erro }
  const ref = String(t.data?.messageid ?? t.data?.id ?? (t.data?.key as Record<string, unknown> | undefined)?.id ?? '') || undefined

  // Mídia: cada anexo é best-effort (imagem/documento/video).
  for (const m of midia) {
    const type = m.tipo === 'imagem' ? 'image' : m.tipo === 'video' ? 'video' : 'document'
    await postUaz(cfg, '/send/media', { number: numero, type, file: m.url, docName: m.nome })
  }
  return { status: 'ENVIADO', ref }
}

// ── Log ──────────────────────────────────────────────────────────────────────
interface EnvioLog {
  pedidoId?: string | null
  clienteId?: string | null
  evento: string
  telefone?: string | null
  corpo: string
  midia: MidiaAnexo[]
  status: 'PENDENTE' | 'AGENDADO' | 'ENVIADO' | 'ERRO' | 'SEM_CANAL'
  erro?: string | null
  agendadoPara?: string | null
  ref?: string | null
  teste?: boolean
  usuarioId?: string | null
}

async function registrarEnvio(l: EnvioLog): Promise<void> {
  await db().from('toledo_notif_envios').insert({
    pedido_id: l.pedidoId ?? null,
    cliente_id: l.clienteId ?? null,
    evento: l.evento,
    telefone: l.telefone ?? null,
    corpo: l.corpo,
    midia: l.midia,
    status: l.status,
    erro: l.erro ?? null,
    agendado_para: l.agendadoPara ?? null,
    enviado_em: l.status === 'ENVIADO' ? new Date().toISOString() : null,
    ref_externa: l.ref ?? null,
    teste: l.teste ?? false,
    usuario_id: l.usuarioId ?? null,
  })
}

// ── Orquestrador: dispara a notificação de um EVENTO para um PEDIDO ───────────
interface DadosPedido {
  clienteId: string | null
  telefone: string | null
  dados: Record<string, string>
}

async function montarDadosPedido(pedidoId: string): Promise<DadosPedido | null> {
  const { data: ped } = await db()
    .from('toledo_pedidos')
    .select('id, numero, valor_total, previsao_entrega, previsao_producao, contrato_url, cliente:cliente_id(id, nome, telefones), vendedor:vendedor_id(nome)')
    .eq('id', pedidoId)
    .maybeSingle()
  if (!ped) return null
  const cliente = (ped as unknown as { cliente: { id: string; nome: string; telefones: string[] } | null }).cliente
  const vendedor = (ped as unknown as { vendedor: { nome: string } | null }).vendedor
  const telefone = Array.isArray(cliente?.telefones) ? cliente!.telefones[0] ?? null : null
  return {
    clienteId: cliente?.id ?? null,
    telefone,
    dados: {
      cliente: cliente?.nome ?? 'cliente',
      pedido: String((ped as { numero: number }).numero ?? ''),
      previsao_entrega: (ped as { previsao_entrega: string | null }).previsao_entrega ? fmtData((ped as { previsao_entrega: string }).previsao_entrega) : '',
      previsao_producao: (ped as { previsao_producao: string | null }).previsao_producao ? fmtData((ped as { previsao_producao: string }).previsao_producao) : '',
      valor_total: (ped as { valor_total: number | null }).valor_total != null ? `R$ ${fmtNum(Number((ped as { valor_total: number }).valor_total), 2)}` : '',
      // 🔴 VAZIO QUANDO NÃO HÁ CONTRATO, nunca `{link_assinatura}` cru.
      // `renderTemplate` só troca chaves que existem em `dados`; omitir a chave
      // faria a variável aparecer literal no WhatsApp do cliente. Presente e
      // vazia, a frase sai sem o link — o template pode ser escrito hoje e
      // ganha o link no dia em que a assinatura for ligada.
      link_assinatura: (ped as { contrato_url: string | null }).contrato_url ?? '',
      vendedor: vendedor?.nome ?? '',
      telefone: telefone ?? '',
    },
  }
}

/**
 * Dispara a notificação de `evento` para `pedidoId`. Se o template estiver inativo,
 * não faz nada. Eventos com offset (D+7) são AGENDADOS (o cron envia depois). O resto
 * é enviado na hora. Sempre grava uma linha em toledo_notif_envios. Nunca lança.
 */
export async function dispararNotificacao(
  evento: EventoNotif,
  pedidoId: string,
  opts?: { usuarioId?: string | null; baseEntregaISO?: string },
): Promise<void> {
  try {
    const { data: tpl } = await db().from('toledo_notif_templates').select('corpo, midia, ativo, offset_dias').eq('evento', evento).maybeSingle()
    if (!tpl || tpl.ativo === false) return

    const info = await montarDadosPedido(pedidoId)
    if (!info) return
    const corpo = renderTemplate(tpl.corpo as string, info.dados)
    const midia = (Array.isArray(tpl.midia) ? tpl.midia : []) as MidiaAnexo[]

    if ((tpl.offset_dias as number) > 0) {
      const base = opts?.baseEntregaISO ?? hojeSP()
      const dia = somarDias(base, tpl.offset_dias as number)
      await registrarEnvio({ pedidoId, clienteId: info.clienteId, evento, telefone: info.telefone, corpo, midia, status: 'AGENDADO', agendadoPara: `${dia}T12:00:00-03:00`, usuarioId: opts?.usuarioId })
      return
    }

    const r = await enviarPeloCanal(normalizarNumeroEnvio(info.telefone), corpo, midia)
    await registrarEnvio({ pedidoId, clienteId: info.clienteId, evento, telefone: info.telefone, corpo, midia, status: r.status, erro: r.erro, ref: r.ref, usuarioId: opts?.usuarioId })
  } catch (e) {
    console.error('[notif] dispararNotificacao falhou', e)
  }
}

/** Envio de TESTE (admin) — manda um texto pro número informado, sem depender de pedido. */
export async function enviarTeste(telefone: string, corpo: string, usuarioId: string): Promise<ResultadoCanal> {
  const numero = normalizarNumeroEnvio(telefone)
  const r = await enviarPeloCanal(numero, corpo, [])
  await registrarEnvio({ evento: 'TESTE', telefone, corpo, midia: [], status: r.status, erro: r.erro, ref: r.ref, teste: true, usuarioId })
  return r
}

/** Processa os AGENDADOS vencidos (chamado pelo cron do D+7). Retorna quantos enviou. */
export async function processarAgendados(agora: string, limite = 100): Promise<{ processados: number; enviados: number }> {
  const { data } = await db()
    .from('toledo_notif_envios')
    .select('id, telefone, corpo, midia')
    .eq('status', 'AGENDADO')
    .lte('agendado_para', agora)
    .order('agendado_para', { ascending: true })
    .limit(limite)
  const pendentes = (data ?? []) as { id: string; telefone: string | null; corpo: string; midia: MidiaAnexo[] }[]
  let enviados = 0
  for (const p of pendentes) {
    const r = await enviarPeloCanal(normalizarNumeroEnvio(p.telefone), p.corpo, Array.isArray(p.midia) ? p.midia : [])
    if (r.status === 'ENVIADO') enviados++
    await db().from('toledo_notif_envios').update({
      status: r.status,
      erro: r.erro ?? null,
      ref_externa: r.ref ?? null,
      enviado_em: r.status === 'ENVIADO' ? new Date().toISOString() : null,
    }).eq('id', p.id)
  }
  return { processados: pendentes.length, enviados }
}
