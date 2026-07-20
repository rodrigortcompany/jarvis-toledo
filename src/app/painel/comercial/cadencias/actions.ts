'use server'

// CADÊNCIAS (playbooks de follow-up) — server actions. CRUD que alimenta o
// gatilho de entrada do lead (crm/actions.ts › aplicarCadenciaEntrada).
// CONVENTIONS #1/#2: guardComercial no topo, auditar() em toda mutação.
// Regra pura (validação/reindex) vive em src/domain/cadencia.ts.

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { db, auditar } from '@/lib/data'
import { validarPassos, reindexar, canalValido, type PassoCadencia } from '@/domain/cadencia'
import type { CadenciaPayload, ResultadoComercial } from '@/app/painel/comercial/tipos'
import { guardComercial } from '@/app/painel/comercial/shared'

const RAIZ = '/painel/comercial/cadencias'

/**
 * Cria (sem id) ou edita (com id) uma cadência e SUBSTITUI seus passos por completo
 * (delete + insert reindexado 1..N). Só uma cadência pode ser `padrao` no sistema —
 * marcar esta como padrão zera as outras. Recebe payload tipado do editor (Client
 * Component), não FormData.
 */
export async function salvarCadencia(payload: CadenciaPayload): Promise<ResultadoComercial> {
  const { perfil } = await guardComercial()

  const nome = String(payload.nome ?? '').trim()
  if (!nome) return { ok: false, erro: 'Informe o nome da cadência.' }

  // Valida os passos com a regra pura (mesma do editor). Passos ganham `ordem`
  // provisória pela posição — a ordem final vem do reindexar ao gravar.
  const passosComOrdem: PassoCadencia[] = (payload.passos ?? []).map((p, i) => ({
    ordem: i + 1,
    offset_dias: p.offset_dias,
    canal: p.canal,
    titulo: p.titulo,
  }))
  const erros = validarPassos(passosComOrdem)
  if (erros.length > 0) return { ok: false, erro: erros[0].msg }

  const svc = db()
  const dados = {
    nome,
    descricao: (payload.descricao ?? '')?.toString().trim() || null,
    tipo_funil: payload.tipo_funil,
    ativo: Boolean(payload.ativo),
    padrao: Boolean(payload.padrao),
  }

  // ── UPSERT da cadência ──
  let id: string
  let antes: Record<string, unknown> | null = null
  if (payload.id) {
    id = payload.id
    const { data: atual } = await svc.from('toledo_cadencias').select('*').eq('id', id).maybeSingle()
    if (!atual) return { ok: false, erro: 'Cadência não encontrada.' }
    antes = atual
    const { error } = await svc.from('toledo_cadencias').update(dados).eq('id', id)
    if (error) return { ok: false, erro: `Erro ao salvar a cadência: ${error.message}` }
  } else {
    const { data, error } = await svc.from('toledo_cadencias').insert(dados).select('id').single()
    if (error || !data) return { ok: false, erro: `Erro ao criar a cadência: ${error?.message ?? 'sem retorno'}` }
    id = data.id
  }

  // ── SUBSTITUI os passos (delete completo + insert reindexado) ──
  const { error: errDel } = await svc.from('toledo_cadencia_passos').delete().eq('cadencia_id', id)
  if (errDel) return { ok: false, erro: `Erro ao limpar os passos antigos: ${errDel.message}` }

  const linhas = reindexar(passosComOrdem).map((p) => ({
    cadencia_id: id,
    ordem: p.ordem,
    offset_dias: Math.max(0, Math.trunc(Number(p.offset_dias) || 0)),
    canal: canalValido(p.canal) ? p.canal : 'OUTRO',
    titulo: String(p.titulo).trim(),
  }))
  const { error: errIns } = await svc.from('toledo_cadencia_passos').insert(linhas)
  if (errIns) return { ok: false, erro: `Erro ao salvar os passos: ${errIns.message}` }

  // ── Garante 1 padrão global: se esta virou padrão, zera as demais ──
  if (dados.padrao) {
    const { error: errPad } = await svc.from('toledo_cadencias').update({ padrao: false }).neq('id', id)
    if (errPad) return { ok: false, erro: `Erro ao ajustar a cadência padrão: ${errPad.message}` }
  }

  await auditar({
    usuario_id: perfil.user_id,
    acao: payload.id ? 'atualizar' : 'criar',
    entidade: 'toledo_cadencias',
    entidade_id: id,
    antes,
    depois: { ...dados, passos: linhas },
  })
  revalidatePath(RAIZ)
  return { ok: true, id }
}

/** Exclui a cadência (passos caem por cascade). Volta à lista com ?ok= / ?erro=. */
export async function excluirCadencia(fd: FormData): Promise<void> {
  const { perfil } = await guardComercial()
  const id = String(fd.get('id') ?? '').trim()
  if (!id) redirect(`${RAIZ}?erro=${encodeURIComponent('Cadência não informada.')}`)

  const svc = db()
  const { data: antes } = await svc.from('toledo_cadencias').select('*').eq('id', id).maybeSingle()
  if (!antes) redirect(`${RAIZ}?erro=${encodeURIComponent('Cadência não encontrada.')}`)

  const { error } = await svc.from('toledo_cadencias').delete().eq('id', id)
  if (error) redirect(`${RAIZ}?erro=${encodeURIComponent(`Erro ao excluir: ${error.message}`)}`)

  await auditar({ usuario_id: perfil.user_id, acao: 'remover', entidade: 'toledo_cadencias', entidade_id: id, antes })
  revalidatePath(RAIZ)
  redirect(`${RAIZ}?ok=${encodeURIComponent(`Cadência "${antes.nome}" excluída.`)}`)
}
