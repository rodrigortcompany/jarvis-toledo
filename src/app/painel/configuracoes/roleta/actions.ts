'use server'

// ROLETA DO WHATSAPP — configuração. SÓ ADMIN.
//
// Rodrigo, 14/09/2026: "Vamos precisar ter a MESMA ROLETA, porém, o CRM será
// dentro do sistema deles". O segredo do webhook e o token da uazapi nunca
// entram na auditoria — só o fato de terem mudado.

import { randomBytes } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { conectarWhatsapp, desconectarWhatsapp, situacaoWhatsapp, UazapiRoletaErro, type SituacaoWhatsapp } from '@/lib/uazapi-roleta'
import { auditar, db, exigirPapel } from '@/lib/data'
import { normalizarTelefone, telefoneValido } from '@/domain/contato-obrigatorio'
import type { ModoRoleta } from '@/domain/roleta-whatsapp'

const ROTA = '/painel/configuracoes/roleta'

function ir(tipo: 'ok' | 'erro', msg: string): never {
  redirect(`${ROTA}?${tipo}=${encodeURIComponent(msg)}`)
}

async function admin(): Promise<string> {
  try {
    return (await exigirPapel('admin')).perfil.user_id
  } catch {
    ir('erro', 'Só um administrador mexe na roleta.')
  }
}

async function gravar(userId: string, patch: Record<string, unknown>, acao: string, depois: unknown, msg: string): Promise<never> {
  const { error } = await db()
    .from('toledo_roleta_whatsapp')
    .update({ ...patch, atualizado_em: new Date().toISOString(), atualizado_por: userId })
    .eq('id', 1)
  if (error) ir('erro', `Erro ao salvar: ${error.message}`)
  await auditar({ usuario_id: userId, acao, entidade: 'roleta_whatsapp', entidade_id: null, depois })
  revalidatePath(ROTA)
  ir('ok', msg)
}

async function vendedorasAtivas(): Promise<{ user_id: string; nome: string }[]> {
  const { data, error } = await db().from('toledo_profiles').select('user_id, nome').eq('papel', 'vendedor').eq('ativo', true).order('nome')
  if (error) ir('erro', `Erro ao ler as vendedoras: ${error.message}`)
  return (data ?? []) as { user_id: string; nome: string }[]
}

export async function salvarNumerosIgnorados(formData: FormData): Promise<void> {
  const userId = await admin()
  const linhas = String(formData.get('numeros') ?? '')
    .split(/[\n,;]+/)
    .map((l) => l.trim())
    .filter(Boolean)
  const invalidos = linhas.filter((l) => !telefoneValido(l))
  if (invalidos.length > 0) ir('erro', `Número inválido: ${invalidos.slice(0, 3).join(', ')}. Use DDD + número.`)
  const numeros = [...new Set(linhas.map(normalizarTelefone))]
  await gravar(userId, { numeros_ignorados: numeros }, 'roleta.numeros_ignorados', { quantidade: numeros.length }, `${numeros.length} número(s) ignorado(s).`)
}

export async function salvarConexaoUazapi(formData: FormData): Promise<void> {
  const userId = await admin()
  const url = String(formData.get('uazapi_url') ?? '').trim().replace(/\/+$/, '')
  const token = String(formData.get('uazapi_token') ?? '').trim()
  const central = String(formData.get('numero_central') ?? '').replace(/\D/g, '')
  if (url && !/^https:\/\/[a-z0-9.-]+$/i.test(url)) ir('erro', 'O endereço da uazapi é só o domínio, com https:// — ex.: https://toledometais.uazapi.com')
  if (central && (central.length < 12 || central.length > 13)) ir('erro', 'Número central com 55 + DDD + número — ex.: 551938432616.')

  // ⚠️ Token em branco MANTÉM o salvo: a tela nunca devolve o valor inteiro.
  const patch: Record<string, unknown> = { uazapi_url: url || null, numero_central: central || null }
  if (token) patch.uazapi_token = token
  await gravar(userId, patch, 'roleta.conexao', { uazapi_url: url || null, numero_central: central || null, token_trocado: Boolean(token) }, 'Conexão salva.')
}

export async function gerarSegredoWebhook(): Promise<void> {
  const userId = await admin()
  // 32 bytes em base64url: vai na URL que se cola na uazapi (`?k=`).
  const segredo = randomBytes(32).toString('base64url')
  await gravar(
    userId,
    { webhook_segredo: segredo },
    'roleta.segredo',
    { segredo_trocado: true },
    'Endereço novo gerado. Cole na uazapi — o anterior parou de funcionar.',
  )
}

// ── Ações da tela visual (chamadas pelo navegador, devolvem resultado) ─────────
//
// As de cima redirecionam (formulário); estas respondem para o componente, que
// atualiza a tela sem recarregar — o Kaique mexe na roleta com um clique.

export type RespostaRoleta = { ok: true } | { ok: false; erro: string }

async function adminOuErro(): Promise<string | { ok: false; erro: string }> {
  try {
    return (await exigirPapel('admin')).perfil.user_id
  } catch {
    return { ok: false, erro: 'Só um administrador mexe na roleta.' }
  }
}

async function lerFila(): Promise<{ participantes: string[]; ultima: string | null }> {
  const { data, error } = await db().from('toledo_roleta_whatsapp').select('participantes, ultima_vendedora_id').eq('id', 1).maybeSingle()
  if (error) throw new Error(error.message)
  return { participantes: (data?.participantes as string[] | null) ?? [], ultima: (data?.ultima_vendedora_id as string | null) ?? null }
}

async function gravarRapido(userId: string, patch: Record<string, unknown>, acao: string, depois: unknown): Promise<RespostaRoleta> {
  const { error } = await db()
    .from('toledo_roleta_whatsapp')
    .update({ ...patch, atualizado_em: new Date().toISOString(), atualizado_por: userId })
    .eq('id', 1)
  if (error) return { ok: false, erro: `Erro ao salvar: ${error.message}` }
  await auditar({ usuario_id: userId, acao, entidade: 'roleta_whatsapp', entidade_id: null, depois })
  revalidatePath(ROTA)
  return { ok: true }
}

export async function definirModoRoleta(modo: ModoRoleta): Promise<RespostaRoleta> {
  const userId = await adminOuErro()
  if (typeof userId !== 'string') return userId
  if (!['DESLIGADA', 'TESTE', 'LIGADA'].includes(modo)) return { ok: false, erro: 'Modo inválido.' }
  const { data: cfg } = await db().from('toledo_roleta_whatsapp').select('webhook_segredo, uazapi_token, participantes').eq('id', 1).maybeSingle()
  if (modo !== 'DESLIGADA' && (!cfg?.webhook_segredo || !cfg?.uazapi_token)) {
    return { ok: false, erro: 'Conecte o WhatsApp antes de ligar a roleta.' }
  }
  if (modo === 'LIGADA') {
    const ativas = new Set((await vendedorasAtivas()).map((v) => v.user_id))
    if (((cfg?.participantes as string[] | null) ?? []).filter((id) => ativas.has(id)).length === 0) {
      return { ok: false, erro: 'Coloque ao menos uma vendedora na roleta antes de ligar.' }
    }
  }
  return gravarRapido(userId, { modo }, 'roleta.modo', { modo })
}

export async function alternarNaRoleta(vendedoraId: string, entrar: boolean): Promise<RespostaRoleta> {
  const userId = await adminOuErro()
  if (typeof userId !== 'string') return userId
  if (!(await vendedorasAtivas()).some((v) => v.user_id === vendedoraId)) return { ok: false, erro: 'Vendedora não encontrada ou inativa.' }
  const { participantes } = await lerFila()
  const semEla = participantes.filter((id) => id !== vendedoraId)
  // Quem entra vai para o fim da fila; a ordem de quem já está não muda.
  const nova = entrar ? [...semEla, vendedoraId] : semEla
  return gravarRapido(userId, { participantes: nova }, 'roleta.participantes', { vendedora: vendedoraId, entrar })
}

export async function moverNaRoleta(vendedoraId: string, direcao: -1 | 1): Promise<RespostaRoleta> {
  const userId = await adminOuErro()
  if (typeof userId !== 'string') return userId
  const { participantes } = await lerFila()
  const i = participantes.indexOf(vendedoraId)
  const j = i + direcao
  if (i < 0 || j < 0 || j >= participantes.length) return { ok: true }
  const nova = [...participantes]
  ;[nova[i], nova[j]] = [nova[j], nova[i]]
  return gravarRapido(userId, { participantes: nova }, 'roleta.ordem', { participantes: nova })
}

/** Faz esta vendedora ser a próxima: a "última" passa a ser quem vem antes dela na fila. */
export async function passarAVez(vendedoraId: string): Promise<RespostaRoleta> {
  const userId = await adminOuErro()
  if (typeof userId !== 'string') return userId
  const { participantes } = await lerFila()
  const i = participantes.indexOf(vendedoraId)
  if (i < 0) return { ok: false, erro: 'Ela não está na roleta.' }
  const anterior = participantes[(i - 1 + participantes.length) % participantes.length]
  return gravarRapido(userId, { ultima_vendedora_id: anterior }, 'roleta.passar_vez', { proxima: vendedoraId })
}

// ── Conexão do WhatsApp (instância da uazapi da RT) ───────────────────────────

export type RespostaConexao = ({ ok: true } & SituacaoWhatsapp) | { ok: false; erro: string }

async function origemPublica(): Promise<string> {
  const h = await headers()
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'toledo.rtcompany.com.br'
  // Local fala http; produção é sempre https (a uazapi precisa alcançar pela internet).
  return `${host.startsWith('localhost') ? 'http' : 'https'}://${host}`
}

function falha(e: unknown): { ok: false; erro: string } {
  return { ok: false, erro: e instanceof UazapiRoletaErro ? e.message : 'Não foi possível falar com o WhatsApp agora.' }
}

export async function conectarWhatsappRoleta(): Promise<RespostaConexao> {
  const userId = await adminOuErro()
  if (typeof userId !== 'string') return userId
  try {
    const s = await conectarWhatsapp(await origemPublica())
    await auditar({ usuario_id: userId, acao: 'roleta.conectar_whatsapp', entidade: 'roleta_whatsapp', entidade_id: null, depois: { estado: s.estado } })
    return { ok: true, ...s }
  } catch (e) {
    return falha(e)
  }
}

export async function situacaoWhatsappRoleta(): Promise<RespostaConexao> {
  const userId = await adminOuErro()
  if (typeof userId !== 'string') return userId
  try {
    return { ok: true, ...(await situacaoWhatsapp()) }
  } catch (e) {
    return falha(e)
  }
}

export async function desconectarWhatsappRoleta(): Promise<RespostaConexao> {
  const userId = await adminOuErro()
  if (typeof userId !== 'string') return userId
  try {
    await desconectarWhatsapp()
    await auditar({ usuario_id: userId, acao: 'roleta.desconectar_whatsapp', entidade: 'roleta_whatsapp', entidade_id: null, depois: {} })
    revalidatePath(ROTA)
    return { ok: true, estado: 'desconectado', numero: null, qr: null }
  } catch (e) {
    return falha(e)
  }
}
