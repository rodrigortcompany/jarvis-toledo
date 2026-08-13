'use server'

// LIGAR PARA O LEAD — click-to-call via API4COM.
//
// Rodrigo (05/08/2026): "precisamos integrar API4COM para ligações dentro do
// sistema, e ainda ficar registrado (ligações, quem ligou, quem desligou)".
//
// FLUXO: `POST /api/v1/dialer` com o RAMAL de quem está ligando e o telefone
// do lead. A central toca primeiro no ramal dela; quando atende, disca para o
// cliente. O `id` devolvido é a costura com os webhooks que chegam depois.

import { revalidatePath } from 'next/cache'
import { AcessoNegado, auditar, db, exigirPapel } from '@/lib/data'
import { podeLigar, telefoneParaDiscagem, traduzirErroCentral, traduzirFalhaDeRede } from '@/domain/ligacao'
import { credenciaisApi4com } from '@/lib/integracoes'
import type { Perfil } from '@/lib/supabase/server'

const API = 'https://api.api4com.com/api/v1'
/** Casa com o `webhookConstraint` da integração: só volta o que é nosso. */
const GATEWAY = 'toledo-os'

export type ResultadoLigacao = { ok: true; id: string } | { ok: false; erro: string }

export async function ligarParaLead(payload: {
  negocio_id?: string | null
  cliente_id?: string | null
  telefone: string
}): Promise<ResultadoLigacao> {
  let perfil: Perfil
  try {
    perfil = (await exigirPapel('vendedor', 'pcp', 'financeiro')).perfil
  } catch (e) {
    return { ok: false, erro: e instanceof AcessoNegado ? e.message : 'Sem permissão.' }
  }

  // Credenciais: o que o admin salvou em Configurações › Integrações manda;
  // a variável de ambiente é fallback (Rodrigo, 06/08/2026).
  const cred = await credenciaisApi4com()
  if (!cred.ativo || !cred.token) {
    return {
      ok: false,
      erro: cred.token
        ? 'Telefonia desligada em Configurações › Integrações.'
        : 'Telefonia não configurada: falta o token da API4COM (Configurações › Integrações).',
    }
  }
  const token = cred.token

  // O RAMAL É DE QUEM LIGA, não da empresa: a central toca nele primeiro.
  const { data: vend } = await db()
    .from('toledo_vendedores')
    .select('ramal_api4com')
    .eq('user_id', perfil.user_id)
    .maybeSingle()
  const ramal = String(vend?.ramal_api4com ?? '').trim()

  const numero = telefoneParaDiscagem(payload.telefone)
  if (!podeLigar(payload.telefone, ramal)) {
    return {
      ok: false,
      erro: !ramal
        ? 'Seu ramal ainda não foi cadastrado. Peça ao Kaique em Cadências & Vendedoras.'
        : 'Telefone do contato não serve para discagem — confira o DDD.',
    }
  }

  // Registra ANTES de discar: se a API falhar, fica o rastro da tentativa. Sem
  // isso, ligação que não completa some — e é justamente a que precisa ser
  // vista (número errado, ramal fora do ar).
  const { data: lig, error: erroInsert } = await db()
    .from('toledo_ligacoes')
    .insert({
      negocio_id: payload.negocio_id ?? null,
      cliente_id: payload.cliente_id ?? null,
      usuario_id: perfil.user_id,
      ramal,
      telefone: numero!,
      status: 'DISCANDO',
    })
    .select('id')
    .single()
  if (erroInsert || !lig) return { ok: false, erro: 'Não consegui registrar a ligação.' }

  try {
    const r = await fetch(`${API}/dialer`, {
      method: 'POST',
      headers: { Authorization: token, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        extension: ramal,
        phone: numero,
        // O metadata volta inteiro no webhook — é como a central devolve o
        // contexto que ela não conhece.
        metadata: { gateway: GATEWAY, negocioId: payload.negocio_id ?? null, usuarioId: perfil.user_id, ligacaoId: lig.id },
      }),
      // A vendedora está olhando a tela: melhor falhar rápido e explicar que
      // deixar o botão girando.
      signal: AbortSignal.timeout(15_000),
    })

    const corpo = (await r.json().catch(() => null)) as
      | { id?: string; message?: string; error?: { message?: string; statusCode?: number } }
      | null
    if (!r.ok || !corpo?.id) {
      // ⚠️ A MENSAGEM DE VERDADE VEM EM `error.message`, não em `message`.
      // Antes só se lia `message` e o erro virava "HTTP 422" — sem dizer que o
      // webphone estava fechado, que é o caso comum (Rodrigo, 07/08/2026).
      const bruto = corpo?.error?.message ?? corpo?.message ?? null
      await db()
        .from('toledo_ligacoes')
        .update({ status: 'FALHOU', erro: bruto ?? `HTTP ${r.status}` })
        .eq('id', lig.id)
      return { ok: false, erro: traduzirErroCentral(bruto, r.status) }
    }

    await db().from('toledo_ligacoes').update({ chamada_id: corpo.id }).eq('id', lig.id)
    await auditar({
      usuario_id: perfil.user_id,
      acao: 'ligacao.iniciar',
      entidade: 'toledo_ligacoes',
      entidade_id: lig.id,
      depois: { telefone: numero, ramal, negocio_id: payload.negocio_id ?? null },
    })
    if (payload.negocio_id) revalidatePath(`/painel/crm/${payload.negocio_id}`)
    return { ok: true, id: lig.id }
  } catch (e) {
    // O texto cru vai para o BANCO (é o que permite diagnosticar depois), mas
    // não para a tela: "The operation was aborted due to timeout" manda a
    // vendedora procurar defeito no sistema no meio do atendimento.
    const motivo = e instanceof Error ? e.message : 'falha de rede'
    await db().from('toledo_ligacoes').update({ status: 'FALHOU', erro: motivo }).eq('id', lig.id)
    return { ok: false, erro: traduzirFalhaDeRede(motivo) }
  }
}
