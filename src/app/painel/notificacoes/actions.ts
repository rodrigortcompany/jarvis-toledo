'use server'

// Notificações — server actions (admin-only). Config do canal, edição de templates
// com upload de mídia (Supabase Storage bucket 'toledo-notif'), ativar/desativar
// avisos e enviar teste. CONVENTIONS #1/#2: guard no topo, auditar em toda mutação.

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { auditar, db } from '@/lib/data'
import { guardNotif } from '@/app/painel/notificacoes/shared'
import { enviarTeste } from '@/app/painel/notificacoes/enviar'
import { validarTemplate, type MidiaAnexo, type TipoMidia } from '@/domain/notificacao'

const ROTA = '/painel/notificacoes'
const limpo = (s: FormDataEntryValue | null): string | null => {
  const t = String(s ?? '').trim()
  return t || null
}
const tipoDaMime = (mime: string): TipoMidia => (mime.startsWith('image/') ? 'imagem' : mime.startsWith('video/') ? 'video' : 'documento')

// ── Config do canal (uazapi) ─────────────────────────────────────────────────
export async function salvarConfig(fd: FormData): Promise<void> {
  const { perfil } = await guardNotif()
  const patch = {
    id: 1,
    base_url: limpo(fd.get('base_url')),
    instancia: limpo(fd.get('instancia')),
    token: limpo(fd.get('token')),
    numero_remetente: limpo(fd.get('numero_remetente')),
    ativo: fd.get('ativo') === 'on',
    atualizado_em: new Date().toISOString(),
  }
  const { error } = await db().from('toledo_notif_config').upsert(patch, { onConflict: 'id' })
  if (error) redirect(`${ROTA}/canal?erro=${encodeURIComponent('Erro ao salvar: ' + error.message)}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'notif.config', entidade: 'notif_config', entidade_id: '1', depois: { ...patch, token: patch.token ? '***' : null } })
  revalidatePath(`${ROTA}/canal`)
  revalidatePath(ROTA)
  redirect(`${ROTA}/canal?ok=${encodeURIComponent('Canal salvo.')}`)
}

// ── Editar template (corpo + ativo + novos anexos) ───────────────────────────
export async function salvarTemplate(fd: FormData): Promise<void> {
  const { perfil } = await guardNotif()
  const evento = String(fd.get('evento') ?? '')
  const corpo = String(fd.get('corpo') ?? '')
  const ativo = fd.get('ativo') === 'on'
  const back = `${ROTA}/templates/${evento}`

  const invalido = validarTemplate(corpo)
  if (invalido) redirect(`${back}?erro=${encodeURIComponent(invalido)}`)

  const { data: atual } = await db().from('toledo_notif_templates').select('midia').eq('evento', evento).maybeSingle()
  if (!atual) redirect(`${back}?erro=${encodeURIComponent('Template não encontrado.')}`)
  const midia: MidiaAnexo[] = Array.isArray(atual.midia) ? (atual.midia as MidiaAnexo[]) : []

  // Novos anexos → Supabase Storage (bucket público 'toledo-notif').
  const arquivos = fd.getAll('arquivos').filter((a): a is File => a instanceof File && a.size > 0)
  for (const file of arquivos) {
    const nome = file.name.replace(/[^\w.\-]+/g, '_').slice(-80)
    const path = `${evento}/${globalThis.crypto.randomUUID()}-${nome}`
    const { error: upErr } = await db().storage.from('toledo-notif').upload(path, file, { contentType: file.type || undefined, upsert: false })
    if (upErr) redirect(`${back}?erro=${encodeURIComponent('Falha no upload: ' + upErr.message)}`)
    const { data: pub } = db().storage.from('toledo-notif').getPublicUrl(path)
    midia.push({ tipo: tipoDaMime(file.type || ''), url: pub.publicUrl, nome: file.name })
  }

  const { error } = await db().from('toledo_notif_templates').update({ corpo, ativo, midia }).eq('evento', evento)
  if (error) redirect(`${back}?erro=${encodeURIComponent('Erro ao salvar: ' + error.message)}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'notif.template', entidade: 'notif_template', entidade_id: evento, depois: { ativo, tamanho: corpo.length, anexos: midia.length } })
  revalidatePath(back)
  revalidatePath(ROTA)
  redirect(`${back}?ok=${encodeURIComponent('Mensagem salva.')}`)
}

// ── Remover um anexo ─────────────────────────────────────────────────────────
export async function removerMidia(fd: FormData): Promise<void> {
  const { perfil } = await guardNotif()
  const evento = String(fd.get('evento') ?? '')
  const url = String(fd.get('url') ?? '')
  const back = `${ROTA}/templates/${evento}`
  const { data: atual } = await db().from('toledo_notif_templates').select('midia').eq('evento', evento).maybeSingle()
  if (!atual) redirect(`${back}?erro=${encodeURIComponent('Template não encontrado.')}`)
  const midia = (Array.isArray(atual.midia) ? (atual.midia as MidiaAnexo[]) : []).filter((m) => m.url !== url)
  await db().from('toledo_notif_templates').update({ midia }).eq('evento', evento)
  await auditar({ usuario_id: perfil.user_id, acao: 'notif.midia_remover', entidade: 'notif_template', entidade_id: evento })
  revalidatePath(back)
  redirect(`${back}?ok=${encodeURIComponent('Anexo removido.')}`)
}

// ── Ligar/desligar um aviso ──────────────────────────────────────────────────
export async function alternarTemplateAtivo(fd: FormData): Promise<void> {
  const { perfil } = await guardNotif()
  const evento = String(fd.get('evento') ?? '')
  const ativar = String(fd.get('ativar') ?? '') === 'true'
  await db().from('toledo_notif_templates').update({ ativo: ativar }).eq('evento', evento)
  await auditar({ usuario_id: perfil.user_id, acao: 'notif.template_toggle', entidade: 'notif_template', entidade_id: evento, depois: { ativo: ativar } })
  revalidatePath(ROTA)
  redirect(`${ROTA}?ok=${encodeURIComponent(ativar ? 'Aviso ativado.' : 'Aviso desativado.')}`)
}

// ── Enviar teste ─────────────────────────────────────────────────────────────
export async function enviarTesteAction(fd: FormData): Promise<void> {
  const { perfil } = await guardNotif()
  const telefone = String(fd.get('telefone') ?? '').trim()
  const corpo = String(fd.get('corpo') ?? '').trim() || 'Teste de notificação do Toledo OS ✅'
  const back = `${ROTA}/canal`
  if (!telefone) redirect(`${back}?erro=${encodeURIComponent('Informe um telefone para o teste.')}`)
  const r = await enviarTeste(telefone, corpo, perfil.user_id)
  if (r.status === 'ENVIADO') redirect(`${back}?ok=${encodeURIComponent('Teste enviado!')}`)
  if (r.status === 'SEM_CANAL') redirect(`${back}?erro=${encodeURIComponent('Configure e ative o canal antes de testar.')}`)
  redirect(`${back}?erro=${encodeURIComponent('Falhou: ' + (r.erro ?? 'erro'))}`)
}
