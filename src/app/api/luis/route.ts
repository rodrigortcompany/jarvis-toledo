// Endpoint do Luís IA (ADENDO A5). Gate por papel (PCP/produção/logística/comercial/
// financeiro + admin). Recebe o histórico curto do chat e devolve a resposta do Luís.
import { NextResponse, type NextRequest } from 'next/server'
import { exigirPapel, AcessoNegado } from '@/lib/data'
import { perguntarLuis, type MsgEntrada } from '@/lib/luis/agente'
import { consumir, TETO_CHAT } from '@/lib/luis/limite'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  let perfil
  try {
    ;({ perfil } = await exigirPapel('pcp', 'producao', 'logistica', 'vendedor', 'financeiro'))
  } catch (e) {
    if (e instanceof AcessoNegado) {
      return NextResponse.json({ resposta: 'Seu perfil não tem acesso ao Luizinho.', ferramentas: [] }, { status: 403 })
    }
    throw e
  }

  // Teto por pessoa ANTES de ler o corpo: uma mensagem daqui pode virar até 6
  // chamadas pagas ao modelo, então o freio tem que vir antes do trabalho.
  const limite = consumir('chat', perfil.user_id, TETO_CHAT)
  if (!limite.liberado) {
    return NextResponse.json(
      { resposta: 'Calma que eu não fujo. 🤵 Muitas perguntas em pouco tempo — tenta de novo em instantes.', ferramentas: [] },
      { status: 429, headers: { 'Retry-After': String(limite.esperarSegundos) } },
    )
  }

  const body = await req.json().catch(() => null)
  const brutas = Array.isArray(body?.mensagens) ? body.mensagens : null
  if (!brutas || brutas.length === 0) {
    return NextResponse.json({ resposta: 'Manda a pergunta que eu respondo. 🤵', ferramentas: [] }, { status: 400 })
  }

  // Saneia: só role/content, texto limitado, mantém as últimas 12 trocas.
  const historico: MsgEntrada[] = brutas
    .slice(-12)
    .map((m: { role?: unknown; content?: unknown }) => ({
      role: m.role === 'assistant' ? ('assistant' as const) : ('user' as const),
      content: String(m.content ?? '').slice(0, 4000),
    }))
    .filter((m: MsgEntrada) => m.content.length > 0)

  if (historico.length === 0 || historico[historico.length - 1].role !== 'user') {
    return NextResponse.json({ resposta: 'Manda a pergunta que eu respondo. 🤵', ferramentas: [] }, { status: 400 })
  }

  const out = await perguntarLuis(historico, perfil)
  return NextResponse.json(out)
}
