// Cron das notificações AGENDADAS (D+7 pós-entrega). Chamado por um agendador
// (Vercel Cron ou cron do VPS) 1x/dia. Protegido por segredo NOTIF_CRON_SECRET.
// Vercel Cron manda Authorization: Bearer <secret>; VPS pode usar ?token=<secret>.
import { NextResponse, type NextRequest } from 'next/server'
import { processarAgendados } from '@/app/painel/notificacoes/enviar'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const secret = process.env.NOTIF_CRON_SECRET
  if (!secret) return NextResponse.json({ ok: false, erro: 'cron não configurado' }, { status: 503 })

  const token = req.nextUrl.searchParams.get('token')
  const auth = req.headers.get('authorization')
  if (token !== secret && auth !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, erro: 'não autorizado' }, { status: 401 })
  }

  const r = await processarAgendados(new Date().toISOString())
  return NextResponse.json({ ok: true, ...r, ts: new Date().toISOString() })
}
