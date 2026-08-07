// WEBHOOK DA API4COM — a central conta o que aconteceu na ligação.
//
// Recebe `channel-answer` (atendeu) e `channel-hangup` (terminou), com duração,
// motivo do fim e a URL da gravação. É o que responde "quem ligou, quem
// atendeu, quem desligou" (Rodrigo, 05/08/2026).
//
// ⚠️ ROTA PÚBLICA — a central precisa alcançá-la sem login. Por isso ela se
// autoprotege: exige `Authorization: Bearer <API4COM_WEBHOOK_SECRET>` e compara
// em tempo constante. Sem o segredo configurado, RECUSA tudo (fail-closed) em
// vez de aceitar qualquer POST da internet gravando ligação no CRM.
//
// ⚠️ IDEMPOTENTE. A operadora reenvia o webhook quando não recebe 200 — e um
// segundo evento não pode virar uma ligação fantasma no histórico do lead. A
// costura é o `chamada_id` (UNIQUE), que veio do POST /dialer.

import { NextResponse } from 'next/server'
import { timingSafeEqual } from 'node:crypto'
import { db } from '@/lib/data'
import { aplicarWebhook, type WebhookApi4com } from '@/domain/ligacao'
import { credenciaisApi4com } from '@/lib/integracoes'

export const dynamic = 'force-dynamic'

/** Comparação sem vazar tamanho nem posição do primeiro byte diferente. */
function segredoConfere(recebido: string, esperado: string): boolean {
  const a = Buffer.from(recebido)
  const b = Buffer.from(esperado)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

export async function POST(req: Request) {
  // Segredo do banco (Configurações › Integrações) com o env como fallback.
  const esperado = (await credenciaisApi4com()).webhookSecret
  if (!esperado) {
    // Fail-closed: sem segredo, ninguém grava nada.
    return NextResponse.json({ erro: 'webhook não configurado' }, { status: 503 })
  }

  // ⚠️ O SEGREDO PODE VIR POR HEADER **OU** POR QUERY (`?k=`).
  //
  // 🔴 Em 07/08/2026 as ligações do Kaique aconteceram de verdade — 25s,
  // gravadas, com o nosso `ligacaoId` no metadata — e mesmo assim ficaram
  // eternamente "Chamando…" na tela. O webhook nunca chegou.
  //
  // Causa: eu tinha registrado o segredo em `webhookHeaders`, campo que NÃO
  // está na documentação da API4COM. A central aceitou e devolveu o campo no
  // PATCH (o que me deu falsa confiança), mas não envia o cabeçalho. Sem ele,
  // esta rota respondia 401 e a central desistia.
  //
  // A query string é o que a central sabe mandar: ela chama exatamente a URL
  // cadastrada. Menos elegante que header — o valor aparece em log de acesso —
  // mas é um segredo de webhook, rotacionável em Configurações › Integrações,
  // e que só permite ESCREVER status de ligação que já existe.
  const auth = req.headers.get('authorization') ?? ''
  const doHeader = auth.startsWith('Bearer ') ? auth.slice(7) : auth
  const daUrl = new URL(req.url).searchParams.get('k') ?? ''
  const token = doHeader || daUrl
  if (!token || !segredoConfere(token, esperado)) {
    return NextResponse.json({ erro: 'não autorizado' }, { status: 401 })
  }

  let corpo: WebhookApi4com
  try {
    corpo = (await req.json()) as WebhookApi4com
  } catch {
    return NextResponse.json({ erro: 'corpo inválido' }, { status: 400 })
  }

  const patch = aplicarWebhook(corpo)
  // Evento que não interessa (channel-start etc): 200 de propósito — devolver
  // erro faria a central reenviar para sempre um evento que se ignora.
  if (!patch) return NextResponse.json({ ok: true, ignorado: true })

  const chamadaId = String(corpo.id ?? '').trim()
  const ligacaoId = String(corpo.metadata?.ligacaoId ?? '').trim()
  if (!chamadaId && !ligacaoId) {
    return NextResponse.json({ erro: 'sem identificação da chamada' }, { status: 400 })
  }

  // 🔴 O `metadata.ligacaoId` MANDA — e não o id da central.
  //
  // A documentação da API4COM avisa, em uma linha fácil de perder: "este ID
  // retornado [pelo POST /dialer] funciona apenas para cancelar a chamada —
  // para obter o ID correto da chamada, utilize webhooks". Ou seja, o id que
  // gravamos ao discar NÃO é o id que chega aqui.
  //
  // Casar por ele primeiro, como estava, faria NENHUM webhook encontrar a
  // ligação: toda chamada ficaria eternamente "Discando" no histórico, sem
  // duração e sem gravação — e o registro que o Rodrigo pediu não existiria.
  //
  // O `ligacaoId` é o NOSSO id, mandado no metadata e devolvido inteiro pela
  // central. É a única costura confiável entre o clique e o que aconteceu.
  const q = db().from('toledo_ligacoes').update(patch)
  const { data, error } = ligacaoId
    ? await q.eq('id', ligacaoId).select('id, negocio_id')
    : await q.eq('chamada_id', chamadaId).select('id, negocio_id')

  if (error) return NextResponse.json({ erro: 'falha ao gravar' }, { status: 500 })

  // Nenhuma linha: a ligação não nasceu aqui (ligação entrante, ou de outro
  // sistema no mesmo domínio). 200 para a central parar de reenviar.
  if (!data || data.length === 0) return NextResponse.json({ ok: true, desconhecida: true })

  // Toca o negócio: a ligação é atividade de venda, e o card não pode esfriar
  // enquanto a vendedora está no telefone com o cliente.
  const negocioId = (data[0] as { negocio_id: string | null }).negocio_id
  if (negocioId) {
    await db().from('toledo_negocios').update({ atualizado_em: new Date().toISOString() }).eq('id', negocioId)
  }

  return NextResponse.json({ ok: true })
}
