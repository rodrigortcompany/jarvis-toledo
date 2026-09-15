'use server'

// ROLETA DO WHATSAPP — configuração. SÓ ADMIN.
//
// Rodrigo, 14/09/2026: "Vamos precisar ter a MESMA ROLETA, porém, o CRM será
// dentro do sistema deles". O segredo do webhook e o token da uazapi nunca
// entram na auditoria — só o fato de terem mudado.

import { randomBytes } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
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

export async function salvarModoRoleta(formData: FormData): Promise<void> {
  const userId = await admin()
  const modo = String(formData.get('modo') ?? '') as ModoRoleta
  if (!['DESLIGADA', 'TESTE', 'LIGADA'].includes(modo)) ir('erro', 'Escolha um modo.')

  const { data: cfg } = await db().from('toledo_roleta_whatsapp').select('webhook_segredo, participantes').eq('id', 1).maybeSingle()
  if (modo !== 'DESLIGADA' && !cfg?.webhook_segredo) {
    ir('erro', 'Gere o endereço do webhook antes de ligar — sem ele a roleta não recebe nenhuma mensagem.')
  }
  if (modo === 'LIGADA') {
    const ativas = new Set((await vendedorasAtivas()).map((v) => v.user_id))
    const participantes = ((cfg?.participantes as string[] | null) ?? []).filter((id) => ativas.has(id))
    if (participantes.length === 0) ir('erro', 'Marque ao menos uma vendedora ativa na roleta antes de ligar.')
  }
  const rotulo = modo === 'LIGADA' ? 'Roleta ligada.' : modo === 'TESTE' ? 'Roleta em modo teste.' : 'Roleta desligada.'
  await gravar(userId, { modo }, 'roleta.modo', { modo }, rotulo)
}

export async function salvarParticipantesRoleta(formData: FormData): Promise<void> {
  const userId = await admin()
  const marcadas = new Set(formData.getAll('participante').map(String))
  // A ordem da roleta é a ordem alfabética das vendedoras — a mesma da tela.
  const participantes = (await vendedorasAtivas()).map((v) => v.user_id).filter((id) => marcadas.has(id))
  await gravar(
    userId,
    { participantes },
    'roleta.participantes',
    { participantes },
    participantes.length === 0 ? 'Ninguém na roleta: os leads ficam sem dona até alguém ser marcada.' : `${participantes.length} vendedora(s) na roleta.`,
  )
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
