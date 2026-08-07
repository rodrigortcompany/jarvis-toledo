// Ligações de um negócio + o ramal de quem está olhando (API4COM).
//
// Fica no shared porque DUAS telas mostram o bloco: a do negócio (lead sem
// documento) e a do documento (orçamento/pedido) — a mesma tela, servida de
// dois lugares.

import { db } from '@/lib/data'
import type { LigacaoView } from '@/app/painel/crm/[id]/bloco-ligacoes'

/** Ramal de quem está olhando — a central toca nele antes de discar ao lead. */
export async function ramalDoUsuario(userId: string): Promise<string | null> {
  const { data } = await db().from('toledo_vendedores').select('ramal_api4com').eq('user_id', userId).maybeSingle()
  const r = String(data?.ramal_api4com ?? '').trim()
  return r || null
}

export async function ligacoesDoNegocio(negocioId: string | null): Promise<LigacaoView[]> {
  if (!negocioId) return []
  const { data } = await db()
    .from('toledo_ligacoes')
    .select('id, telefone, status, iniciada_em, atendida_em, encerrada_em, duracao_seg, hangup_causa, gravacao_url, usuario_id')
    .eq('negocio_id', negocioId)
    .order('iniciada_em', { ascending: false })
    .limit(30)

  const linhas = (data ?? []) as unknown as (LigacaoView & { usuario_id: string })[]
  if (linhas.length === 0) return []

  // Nome de quem ligou. Query separada: `usuario_id` não tem FK para
  // toledo_profiles, e sem FK o embed do PostgREST ERRA a query inteira —
  // a tela viraria 404 (mesma pegadinha do liberado_por).
  const ids = [...new Set(linhas.map((l) => l.usuario_id).filter(Boolean))]
  const { data: perfis } = await db().from('toledo_profiles').select('user_id, nome').in('user_id', ids)
  const nome = new Map(((perfis ?? []) as { user_id: string; nome: string | null }[]).map((p) => [p.user_id, p.nome]))

  return linhas.map((l) => ({ ...l, quem: nome.get(l.usuario_id) ?? null }))
}
