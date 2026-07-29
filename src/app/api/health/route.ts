// Health check — a ÚNICA rota que responde sem sessão.
//
// Por isso ela não conta nada sobre o erro: antes devolvia `error.message` cru
// do Postgres/PostgREST pra quem chamasse, o que entrega nome de tabela, de
// coluna, de constraint e detalhe de conexão de graça. O detalhe agora vai pro
// log da Vercel, que é onde a gente lê; pra fora sai só ok/erro.
import { NextResponse } from 'next/server'
import { supabaseService } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

export async function GET() {
  let db = 'ok'
  try {
    const svc = supabaseService()
    const { error } = await svc.from('toledo_profiles').select('user_id', { count: 'exact', head: true })
    if (error) {
      console.error('[health] falha ao consultar o banco:', error.message)
      db = 'erro'
    }
  } catch (e) {
    console.error('[health] exceção ao consultar o banco:', e)
    db = 'erro'
  }
  return NextResponse.json({ ok: db === 'ok', app: 'toledo-os', db, ts: new Date().toISOString() })
}
