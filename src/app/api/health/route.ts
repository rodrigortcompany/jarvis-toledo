import { NextResponse } from 'next/server'
import { supabaseService } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

export async function GET() {
  let db = 'ok'
  try {
    const svc = supabaseService()
    const { error } = await svc.from('toledo_profiles').select('user_id', { count: 'exact', head: true })
    if (error) db = `erro: ${error.message}`
  } catch (e) {
    db = `erro: ${e instanceof Error ? e.message : 'desconhecido'}`
  }
  return NextResponse.json({ ok: db === 'ok', app: 'toledo-os', db, ts: new Date().toISOString() })
}
