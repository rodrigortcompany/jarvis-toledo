// Cron das notificações AGENDADAS (D+7 pós-entrega). Chamado por um agendador
// (Vercel Cron ou cron do VPS) 1x/dia. Protegido por segredo NOTIF_CRON_SECRET.
//
// AUTENTICAÇÃO SÓ POR HEADER `Authorization: Bearer <secret>`. O `?token=` que
// existia aqui foi removido: segredo em query string vaza pro log de acesso da
// Vercel, pro header Referer e pro histórico de qualquer proxy no caminho.
// No cron do VPS use: curl -H "Authorization: Bearer $NOTIF_CRON_SECRET" ...
import { timingSafeEqual } from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { processarAgendados } from '@/app/painel/notificacoes/enviar'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Comparação de tempo constante: `===` em string sai no primeiro byte
// diferente, o que em tese deixa o segredo ser descoberto byte a byte pelo
// tempo de resposta. Comparar o tamanho antes é seguro (o tamanho não é o
// segredo) e é obrigatório — timingSafeEqual joga erro com buffers desiguais.
function segredoConfere(recebido: string | null, esperado: string): boolean {
  if (!recebido) return false
  const a = Buffer.from(recebido)
  const b = Buffer.from(esperado)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

export async function GET(req: NextRequest) {
  const secret = process.env.NOTIF_CRON_SECRET
  // Sem env configurada o endpoint fica FECHADO, nunca aberto.
  if (!secret) return NextResponse.json({ ok: false, erro: 'cron não configurado' }, { status: 503 })

  const auth = req.headers.get('authorization')
  const enviado = auth?.startsWith('Bearer ') ? auth.slice(7) : null
  if (!segredoConfere(enviado, secret)) {
    return NextResponse.json({ ok: false, erro: 'não autorizado' }, { status: 401 })
  }

  const r = await processarAgendados(new Date().toISOString())
  return NextResponse.json({ ok: true, ...r, ts: new Date().toISOString() })
}
