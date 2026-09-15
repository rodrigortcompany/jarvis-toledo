// WEBHOOK DO WHATSAPP CENTRAL — a roleta dos leads (Rodrigo, 14/09/2026).
//
// A uazapi chama esta rota a cada mensagem do número central da Toledo. Aqui se
// decide se é lead, de quem é a vez e — com a roleta LIGADA — nasce o negócio no
// funil. As regras estão em `domain/roleta-whatsapp`; o banco e a uazapi, em
// `lib/roleta-whatsapp`.
//
// ⚠️ ROTA PÚBLICA — a uazapi precisa alcançá-la sem login. Autoprotegida por
// segredo em `?k=` (é o que a uazapi sabe mandar: ela chama a URL cadastrada,
// como a API4COM) ou `Authorization: Bearer`, comparado em tempo constante. Sem
// segredo configurado, RECUSA tudo (fail-closed).
//
// ⚠️ RESPONDER 200 PARA O QUE SE IGNORA. Erro faz a uazapi reenviar; só devolve
// 500 quando nada foi criado e a reserva da mensagem foi desfeita — aí o reenvio
// é a nova tentativa, e não um lead em dobro.

import { NextResponse } from 'next/server'
import { timingSafeEqual } from 'node:crypto'
import { decidirRoleta, esperarAVezDoTelefone, lerMensagemUazapi, precisaDaConversa, type Decisao } from '@/domain/roleta-whatsapp'
import {
  aberturaSimuladaNoTeste,
  concluirEvento,
  contatoNoCrm,
  criarLeadDaRoleta,
  girarRoleta,
  lerConfigRoleta,
  lerConversaUazapi,
  liberarMensagem,
  reservarMensagem,
} from '@/lib/roleta-whatsapp'

export const dynamic = 'force-dynamic'

function segredoConfere(recebido: string, esperado: string): boolean {
  const a = Buffer.from(recebido)
  const b = Buffer.from(esperado)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

const ok = (corpo: Record<string, unknown>) => NextResponse.json({ ok: true, ...corpo })

export async function POST(req: Request) {
  const cfg = await lerConfigRoleta().catch(() => null)
  if (!cfg?.webhookSegredo) return NextResponse.json({ erro: 'webhook não configurado' }, { status: 503 })

  const auth = req.headers.get('authorization') ?? ''
  const token = (auth.startsWith('Bearer ') ? auth.slice(7) : '') || (new URL(req.url).searchParams.get('k') ?? '')
  if (!token || !segredoConfere(token, cfg.webhookSegredo)) {
    return NextResponse.json({ erro: 'não autorizado' }, { status: 401 })
  }

  if (cfg.modo === 'DESLIGADA') return ok({ ignorado: 'roleta desligada' })

  let corpo: unknown
  try {
    corpo = await req.json()
  } catch {
    return NextResponse.json({ erro: 'corpo inválido' }, { status: 400 })
  }

  const m = lerMensagemUazapi(corpo)
  if (!m) return ok({ ignorado: 'não é mensagem' })
  // Outra instância cadastrada com a mesma URL não pode distribuir lead da Toledo.
  if (cfg.numeroCentral && m.dono && m.dono !== cfg.numeroCentral) return ok({ ignorado: 'outro número' })
  // Mensagem da própria Toledo e de grupo nem entram no registro: são a maioria do
  // tráfego e não dizem nada sobre lead.
  if (m.deMim || m.grupo) return ok({ ignorado: m.deMim ? 'mensagem da Toledo' : 'grupo' })

  const modo = cfg.modo
  // Uma mensagem por vez por telefone: a segunda do mesmo lead espera a primeira
  // terminar e, quando decide, já encontra o negócio aberto.
  const reserva = await esperarAVezDoTelefone(() => reservarMensagem(m, modo)).catch(() => 'falhou' as const)
  if (reserva === 'repetida') return ok({ ignorado: 'mensagem repetida' })
  if (reserva === 'ocupado') return NextResponse.json({ erro: 'outra mensagem deste contato em andamento' }, { status: 503 })
  if (reserva === 'falhou') return NextResponse.json({ erro: 'falha ao registrar' }, { status: 500 })

  let negocioId: string | null = null
  try {
    const contato = await contatoNoCrm(m.telefone)
    if (modo === 'TESTE' && !contato.negocioAberto) {
      const simulado = await aberturaSimuladaNoTeste(m.telefone, m.mensagemId)
      if (simulado) {
        contato.negocioAberto = simulado
        contato.existe = true
        contato.vendedoraDona = contato.vendedoraDona ?? simulado.vendedorId
      }
    }
    const conversa = precisaDaConversa(m, contato) ? await lerConversaUazapi(cfg, m.chatId) : null
    const r = decidirRoleta({ mensagem: m, numerosIgnorados: cfg.numerosIgnorados, contato, conversa })

    let decisao: Decisao = r.decisao
    let motivo = r.motivo
    let vendedoraId: string | null = null
    if (r.decisao === 'ROLETA') {
      vendedoraId = await girarRoleta(cfg.participantes)
      if (!vendedoraId) {
        decisao = 'SEM_DONA'
        motivo = `${r.motivo} Nenhuma vendedora ativa na roleta.`
      }
    } else if (r.decisao === 'MESMA_VENDEDORA') {
      vendedoraId = r.vendedoraId ?? null
    }

    if (modo === 'LIGADA' && vendedoraId && (decisao === 'ROLETA' || decisao === 'MESMA_VENDEDORA')) {
      negocioId = await criarLeadDaRoleta({ mensagem: m, contato, vendedoraId, decisao })
    }

    await concluirEvento(m.mensagemId, { decisao, motivo, vendedorId: vendedoraId, negocioId })
    return ok({ decisao, modo, negocio: negocioId })
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'erro'
    if (negocioId) {
      // O lead nasceu: reenvio criaria outro. Registra o erro e responde 200.
      await concluirEvento(m.mensagemId, { decisao: 'ERRO', motivo: `Lead criado, mas: ${msg}`, negocioId }).catch(() => undefined)
      return ok({ decisao: 'ERRO', negocio: negocioId })
    }
    await liberarMensagem(m.mensagemId).catch(() => undefined)
    return NextResponse.json({ erro: 'falha ao processar' }, { status: 500 })
  }
}
