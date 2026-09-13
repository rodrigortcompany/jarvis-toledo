// ROTA DE DADOS DA PAREDE — pública, sem sessão (ver `ehRotaDaParedeTv` no
// middleware). É a que a TV bate sozinha a cada 3 minutos e, por isso mesmo, a
// que qualquer um na internet pode bater.
import { NextResponse } from 'next/server'
import { podePassarTv, resolverCodigoTv } from '@/app/painel/painel-tv/shared'
import { montarDadosTv } from '@/app/api/tv/[codigo]/payload'

export const dynamic = 'force-dynamic'

export async function GET(req: Request, { params }: { params: Promise<{ codigo: string }> }) {
  // 🔴 O RATE LIMIT VEM ANTES DE OLHAR O CÓDIGO. Se resolvesse primeiro, cada
  // tentativa errada custaria uma consulta e a resposta (404 × 200) já teria
  // saído antes do limite contar — varrer códigos seria de graça.
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'sem-ip'
  if (!(await podePassarTv(ip))) return new Response(null, { status: 429 })

  const { codigo } = await params
  const config = await resolverCodigoTv(codigo)
  // 🔴 O MESMO 404, SEM CORPO, para código torto, inexistente ou parede
  // desligada — qualquer diferença entre os três vira oráculo de código real
  // (ver `resolverCodigoTv`).
  if (!config) return new Response(null, { status: 404 })

  const dados = await montarDadosTv(config)
  return NextResponse.json(dados, { headers: { 'Cache-Control': 'no-store' } })
}
