'use server'

// Notificações — server actions (admin-only). Config do canal, edição de templates
// com upload de mídia (Supabase Storage bucket 'toledo-notif'), ativar/desativar
// avisos e enviar teste. CONVENTIONS #1/#2: guard no topo, auditar em toda mutação.

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { auditar, db } from '@/lib/data'
import { guardNotif } from '@/app/painel/notificacoes/shared'
import { enviarTeste } from '@/app/painel/notificacoes/enviar'
import { caminhoNoBucket, validarTemplate, type MidiaAnexo, type TipoMidia } from '@/domain/notificacao'

const ROTA = '/painel/notificacoes'
const BUCKET = 'toledo-notif'
const limpo = (s: FormDataEntryValue | null): string | null => {
  const t = String(s ?? '').trim()
  return t || null
}
const tipoDaMime = (mime: string): TipoMidia => (mime.startsWith('image/') ? 'imagem' : mime.startsWith('video/') ? 'video' : 'documento')

// ── Allowlist de anexo ───────────────────────────────────────────────────────
// O que a Toledo manda pro cliente no WhatsApp: foto do produto, PDF e vídeo
// curto. Nada além disso precisa entrar. Casar EXTENSÃO e MIME (os dois) evita
// tanto o .html disfarçado de imagem quanto a imagem com Content-Type mentido.
// Não exportar: arquivo 'use server' só pode exportar função async.
const MAX_ANEXO_MB = 16 // teto do WhatsApp pra mídia; acima disso não envia mesmo
const MAX_ANEXO_BYTES = MAX_ANEXO_MB * 1024 * 1024

const ANEXOS_ACEITOS: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
  '.mp4': 'video/mp4',
}

function tipoPermitido(nome: string, mimeDoCliente: string): { mime: string } | null {
  const ponto = nome.lastIndexOf('.')
  if (ponto < 0) return null
  const mime = ANEXOS_ACEITOS[nome.slice(ponto).toLowerCase()]
  if (!mime) return null
  // O MIME do navegador só precisa NÃO contradizer a extensão (alguns
  // navegadores mandam vazio, e isso é aceitável).
  if (mimeDoCliente && mimeDoCliente !== mime) return null
  return { mime }
}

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
  //
  // ⚠️ O bucket é PÚBLICO: tudo que sobe vira URL aberta na internet, servida
  // pelo domínio do nosso projeto Supabase. Por isso o tipo é decidido AQUI, a
  // partir de uma allowlist, e nunca a partir do `file.type` que o navegador
  // mandou — sem isso alguém sobe um .html/.svg com Content-Type text/html e
  // ganha hospedagem de phishing na nossa origem. O `accept` do input é dica
  // de UI e some com um curl; a regra de verdade é esta.
  const arquivos = fd.getAll('arquivos').filter((a): a is File => a instanceof File && a.size > 0)
  for (const file of arquivos) {
    const permitido = tipoPermitido(file.name, file.type)
    if (!permitido) {
      redirect(`${back}?erro=${encodeURIComponent(`Arquivo "${file.name}" não permitido. Aceitos: JPG, PNG, WEBP, PDF, MP4.`)}`)
    }
    if (file.size > MAX_ANEXO_BYTES) {
      redirect(`${back}?erro=${encodeURIComponent(`"${file.name}" tem mais de ${MAX_ANEXO_MB} MB.`)}`)
    }
    const nome = file.name.replace(/[^\w.\-]+/g, '_').slice(-80)
    const path = `${evento}/${globalThis.crypto.randomUUID()}-${nome}`
    const { error: upErr } = await db().storage.from(BUCKET).upload(path, file, { contentType: permitido.mime, upsert: false })
    if (upErr) {
      console.error('[notif] falha no upload:', upErr.message)
      redirect(`${back}?erro=${encodeURIComponent('Falha no upload do anexo.')}`)
    }
    const { data: pub } = db().storage.from(BUCKET).getPublicUrl(path)
    midia.push({ tipo: tipoDaMime(permitido.mime), url: pub.publicUrl, nome: file.name, path })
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
  const todas = Array.isArray(atual.midia) ? (atual.midia as MidiaAnexo[]) : []
  const midia = todas.filter((m) => m.url !== url)

  // APAGAR DO BUCKET, não só do JSON. Antes a tela dizia "Anexo removido" e o
  // arquivo continuava no bucket PÚBLICO respondendo 200 pra sempre — mensagem
  // falsa, e o pior tipo: quem confiou nela achou que tinha despublicado.
  const alvo = todas.find((m) => m.url === url)
  const caminho = alvo?.path ?? caminhoNoBucket(url, BUCKET)
  if (caminho) {
    const { error: delErr } = await db().storage.from(BUCKET).remove([caminho])
    if (delErr) console.error('[notif] falha ao apagar anexo do bucket:', delErr.message)
  }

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
