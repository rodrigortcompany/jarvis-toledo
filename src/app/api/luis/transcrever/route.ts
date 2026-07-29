// Transcrição de áudio do Luís (Whisper).
//
// PEDIDO (Rodrigo, 28/07/2026): "pode usar o Whisper pra transcrever (pessoa
// confirmar o que ela falou) com um botão, ou poder editar depois o texto."
//
// Por isso este endpoint SÓ TRANSCREVE. Ele não conversa com o Luís nem executa
// nada: devolve o texto para a tela mostrar, a pessoa conferir/corrigir e só
// então enviar. Áudio mal entendido vira pedido errado — a confirmação humana
// fica no meio de propósito.

import { NextResponse } from 'next/server'
import { AcessoNegado, exigirPapel } from '@/lib/data'
import { consumir, TETO_AUDIO } from '@/lib/luis/limite'

/** Teto de tamanho: ~25 MB é o limite da API; cortamos antes para falhar claro. */
const MAX_BYTES = 24 * 1024 * 1024

/**
 * Formatos que o navegador realmente grava (MediaRecorder) mais os que a API
 * aceita. Serve pra não pagar uma chamada à OpenAI carregando 24 MB de um
 * binário qualquer que ela vai recusar do outro lado.
 */
const AUDIO_ACEITO = /^(audio|video)\/(webm|ogg|mp4|mpeg|mp3|wav|x-m4a|m4a|aac|flac)\b/

export async function POST(req: Request) {
  let usuarioId: string
  try {
    // Mesmo gate de papel do chat do Luís.
    const { perfil } = await exigirPapel('pcp', 'producao', 'logistica', 'vendedor', 'financeiro')
    usuarioId = perfil.user_id
  } catch (e) {
    if (e instanceof AcessoNegado) return NextResponse.json({ erro: 'Sem acesso.' }, { status: 403 })
    throw e
  }

  // Whisper cobra por minuto de áudio: 24 MB podem ser horas. Freio por pessoa.
  const limite = consumir('audio', usuarioId, TETO_AUDIO)
  if (!limite.liberado) {
    return NextResponse.json(
      { erro: 'Muitos áudios em pouco tempo. Espera um instante e tenta de novo.' },
      { status: 429, headers: { 'Retry-After': String(limite.esperarSegundos) } },
    )
  }

  const chave = process.env.OPENAI_API_KEY?.trim()
  if (!chave) {
    return NextResponse.json({ erro: 'Transcrição não configurada neste ambiente.' }, { status: 503 })
  }

  let arquivo: File | null = null
  try {
    const form = await req.formData()
    const f = form.get('audio')
    if (f instanceof File) arquivo = f
  } catch {
    return NextResponse.json({ erro: 'Não consegui ler o áudio enviado.' }, { status: 400 })
  }
  if (!arquivo || arquivo.size === 0) {
    return NextResponse.json({ erro: 'Nenhum áudio recebido.' }, { status: 400 })
  }
  if (arquivo.size > MAX_BYTES) {
    return NextResponse.json({ erro: 'Áudio muito longo. Grave um trecho mais curto.' }, { status: 413 })
  }
  if (arquivo.type && !AUDIO_ACEITO.test(arquivo.type)) {
    return NextResponse.json({ erro: 'Formato de áudio não suportado.' }, { status: 415 })
  }

  const envio = new FormData()
  envio.append('file', arquivo, arquivo.name || 'audio.webm')
  envio.append('model', 'whisper-1')
  // Fixa o português: sem isso o Whisper às vezes "adivinha" o idioma em áudio
  // curto e devolve tradução, o que aqui seria um desastre silencioso.
  envio.append('language', 'pt')
  envio.append('response_format', 'json')

  try {
    const r = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: { authorization: `Bearer ${chave}` },
      body: envio,
    })
    if (!r.ok) {
      const detalhe = (await r.text().catch(() => '')).slice(0, 300)
      console.error(`[luis/transcrever] ${r.status}: ${detalhe}`)
      return NextResponse.json({ erro: 'Não consegui transcrever o áudio. Tenta de novo.' }, { status: 502 })
    }
    const data = (await r.json()) as { text?: string }
    const texto = (data.text ?? '').trim()
    if (!texto) return NextResponse.json({ erro: 'Não entendi o áudio. Pode falar de novo?' }, { status: 422 })
    return NextResponse.json({ texto })
  } catch (e) {
    console.error('[luis/transcrever] falhou', e)
    return NextResponse.json({ erro: 'Falha ao transcrever. Tenta de novo.' }, { status: 502 })
  }
}
