/**
 * O WHATSAPP DA ROLETA — uma instância na uazapi da RT Company (Rodrigo,
 * 14/09/2026: "Pega uma vaga do UAZAPI da RT Company. 1 instância só pra isso").
 *
 * O Kaique conecta o número central pela tela (QR code) e o resto se arruma
 * sozinho: a instância nasce, o webhook é apontado para o Toledo OS com o segredo
 * da roleta, e o número conectado vira o `numero_central` que a rota confere.
 *
 * Fatos da uazapi herdados da RastreIA, que os validou contra esta mesma conta
 * (rtcompany.uazapi.com) em 05/07/2026 — `apps/rastreia/src/server/uazapi.ts`:
 *   • admintoken cria/lista instâncias; o token DA INSTÂNCIA opera (QR, status, webhook).
 *   • 🔴 instância criada e nunca conectada é APAGADA em 1h — por isso ela nasce no
 *     clique de "Conectar", nunca antes, e some-e-recria sem drama.
 *   • connect devolve `qrcode` já com `data:image/png;base64,`.
 *   • status: connected | connecting | hibernated | disconnected; `owner` = número.
 *   • `systemName` é o nome em "Aparelhos conectados" (sem ele aparece "uazapiGO").
 *
 * ⚠️ SERVER-ONLY. O admintoken é da conta da RT inteira: mora só na env
 * (UAZAPI_ADMIN_TOKEN) e só é usado para achar/criar ESTA instância.
 */

import { randomBytes } from 'node:crypto'
import { db } from '@/lib/data'

const BASE_URL = (process.env.UAZAPI_BASE_URL || 'https://rtcompany.uazapi.com').replace(/\/+$/, '')
const ADMIN_TOKEN = process.env.UAZAPI_ADMIN_TOKEN || ''
/** Nome e adminField01 da instância — a chave para achar a mesma vaga de novo. */
export const NOME_INSTANCIA = 'toledo-roleta'
const NOME_APARELHO = 'Toledo OS'

export type EstadoWhatsapp = 'conectado' | 'conectando' | 'desconectado' | 'sem_instancia'

export interface SituacaoWhatsapp {
  estado: EstadoWhatsapp
  numero: string | null
  qr: string | null
}

export class UazapiRoletaErro extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message)
    this.name = 'UazapiRoletaErro'
  }
}

/** Dá para criar a instância sozinho? (sem admintoken, só com token de instância colado à mão). */
export function contaDaRtConfigurada(): boolean {
  return ADMIN_TOKEN.length > 0
}

type Auth = { admin: true } | { token: string }

async function uaz(path: string, auth: Auth, init?: { method?: string; body?: unknown }, timeoutMs = 12_000): Promise<Record<string, unknown>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' }
  if ('admin' in auth) {
    if (!ADMIN_TOKEN) throw new UazapiRoletaErro('A conta da uazapi da RT não está configurada neste servidor.')
    headers.admintoken = ADMIN_TOKEN
  } else headers.token = auth.token
  let r: Response
  try {
    r = await fetch(`${BASE_URL}${path}`, {
      method: init?.method ?? 'GET',
      headers,
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    })
  } catch {
    throw new UazapiRoletaErro('O servidor do WhatsApp não respondeu. Tente de novo em instantes.')
  }
  const texto = await r.text()
  if (!r.ok) throw new UazapiRoletaErro(`WhatsApp respondeu ${r.status}.`, r.status)
  try {
    const d = texto ? JSON.parse(texto) : {}
    return Array.isArray(d) ? { lista: d } : (d as Record<string, unknown>)
  } catch {
    return {}
  }
}

const instanciaDe = (d: Record<string, unknown>) => ((d.instance as Record<string, unknown> | undefined) ?? d) as Record<string, unknown>

function estadoDe(s: unknown): EstadoWhatsapp {
  switch (String(s ?? '').toLowerCase()) {
    case 'connected':
      return 'conectado'
    case 'connecting':
    case 'hibernated':
      return 'conectando'
    default:
      return 'desconectado'
  }
}

async function tokenSalvo(): Promise<string | null> {
  const { data, error } = await db().from('toledo_roleta_whatsapp').select('uazapi_token').eq('id', 1).maybeSingle()
  if (error) throw new UazapiRoletaErro(`Falha ao ler a configuração: ${error.message}`)
  return (data?.uazapi_token as string | null)?.trim() || null
}

async function salvar(patch: Record<string, unknown>) {
  const { error } = await db()
    .from('toledo_roleta_whatsapp')
    .update({ ...patch, atualizado_em: new Date().toISOString() })
    .eq('id', 1)
  if (error) throw new UazapiRoletaErro(`Falha ao salvar a conexão: ${error.message}`)
}

/**
 * A instância da roleta, criando se preciso. Idempotente: acha pela
 * `adminField01` antes de criar — retry depois de timeout não paga 2 vagas.
 */
async function garantirInstancia(): Promise<string> {
  const salvo = await tokenSalvo()
  if (salvo) {
    try {
      await uaz('/instance/status', { token: salvo }, undefined, 8_000)
      return salvo
    } catch (e) {
      // 401/404: a instância foi apagada (nunca conectou em 1h). Qualquer outra
      // falha é do servidor — não recria no escuro.
      if (!(e instanceof UazapiRoletaErro) || ![401, 404].includes(e.status)) throw e
      if (!contaDaRtConfigurada()) throw new UazapiRoletaErro('A instância do WhatsApp não existe mais e este servidor não pode criar outra.')
    }
  }
  if (!contaDaRtConfigurada()) throw new UazapiRoletaErro('A conta da uazapi da RT não está configurada neste servidor.')

  const todas = await uaz('/instance/all', { admin: true })
  const lista = (Array.isArray(todas.lista) ? todas.lista : []) as Record<string, unknown>[]
  const achada = lista.find((i) => i.adminField01 === NOME_INSTANCIA || i.name === NOME_INSTANCIA)
  let token = (achada?.token as string | undefined) ?? null
  if (!token) {
    const criada = await uaz('/instance/create', { admin: true }, { method: 'POST', body: { name: NOME_INSTANCIA, adminField01: NOME_INSTANCIA } }, 15_000)
    token = (criada.token as string | undefined) ?? (instanciaDe(criada).token as string | undefined) ?? null
    if (!token) throw new UazapiRoletaErro('O WhatsApp criou a instância mas não devolveu o acesso.')
  }
  await salvar({ uazapi_token: token, uazapi_url: BASE_URL })
  return token
}

/**
 * Aponta o webhook da instância para a roleta. Gera o segredo quando ainda não
 * existe — o Kaique nunca vê nem cola endereço nenhum.
 */
async function apontarWebhook(token: string, origem: string): Promise<void> {
  const { data } = await db().from('toledo_roleta_whatsapp').select('webhook_segredo').eq('id', 1).maybeSingle()
  let segredo = (data?.webhook_segredo as string | null) ?? null
  if (!segredo) {
    segredo = randomBytes(32).toString('base64url')
    await salvar({ webhook_segredo: segredo })
  }
  await uaz(
    '/webhook',
    { token },
    {
      method: 'POST',
      body: {
        enabled: true,
        url: `${origem.replace(/\/+$/, '')}/api/whatsapp/webhook?k=${segredo}`,
        events: ['messages'],
        // Validado na RastreIA: corta o eco do que a própria API enviar (a roleta não envia nada).
        excludeMessages: ['wasSentByApi'],
      },
    },
    10_000,
  )
}

/** Gera o QR para parear o número central. */
export async function conectarWhatsapp(origem: string): Promise<SituacaoWhatsapp> {
  const token = await garantirInstancia()
  await apontarWebhook(token, origem)
  const d = await uaz('/instance/connect', { token }, { method: 'POST', body: { systemName: NOME_APARELHO, browser: 'auto' } }, 15_000)
  const inst = instanciaDe(d)
  const qr = (inst.qrcode as string | undefined) || null
  return {
    estado: estadoDe(inst.status),
    numero: String(inst.owner ?? '').replace(/\D/g, '') || null,
    qr: qr ? (qr.startsWith('data:image') ? qr : `data:image/png;base64,${qr}`) : null,
  }
}

/**
 * Situação ao vivo. Quando conectado, grava o número pareado como central: é ele
 * que a rota compara com o `owner` de cada mensagem.
 */
export async function situacaoWhatsapp(): Promise<SituacaoWhatsapp> {
  const token = await tokenSalvo()
  if (!token) return { estado: 'sem_instancia', numero: null, qr: null }
  let d: Record<string, unknown>
  try {
    d = await uaz('/instance/status', { token }, undefined, 8_000)
  } catch (e) {
    if (e instanceof UazapiRoletaErro && [401, 404].includes(e.status)) return { estado: 'sem_instancia', numero: null, qr: null }
    throw e
  }
  const inst = instanciaDe(d)
  const estado = estadoDe(inst.status)
  const numero = String(inst.owner ?? '').replace(/\D/g, '') || null
  if (estado === 'conectado' && numero) {
    const { data } = await db().from('toledo_roleta_whatsapp').select('numero_central').eq('id', 1).maybeSingle()
    if ((data?.numero_central as string | null) !== numero) await salvar({ numero_central: numero })
  }
  const qr = (inst.qrcode as string | undefined) || null
  return { estado, numero, qr: estado === 'conectado' ? null : qr ? (qr.startsWith('data:image') ? qr : `data:image/png;base64,${qr}`) : null }
}

/** Desconecta o número (a instância continua, pronta para reconectar). */
export async function desconectarWhatsapp(): Promise<void> {
  const token = await tokenSalvo()
  if (!token) return
  await uaz('/instance/disconnect', { token }, { method: 'POST', body: {} }, 10_000)
}
