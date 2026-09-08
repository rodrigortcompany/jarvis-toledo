'use server'

// JORNADAS — server actions. Cadastra o horário que `previstoDoDia`
// (domain/rh/espelho-ponto.ts) usa para apurar cada dia do espelho de ponto.
//
// PEDIDO (Rodrigo, 08/09/2026): "criar um SETOR DE RH completo" já tinha a
// leitura (o Espelho de Ponto lê `toledo_rh_jornadas` há um dia) mas nenhuma
// tela gravava nela — a tabela ficava vazia e todo funcionário aparecia sem
// jornada. Isto é a porta que faltava.
//
// PADRÃO DA CASA (equipe/actions.ts, cadastros/margens/actions.ts): guardaRh() no
// topo de toda action; auditar() em toda mutação; quem valida de verdade é o
// SERVIDOR (validarHorarios), a tela só usa o mesmo domínio para o preview.

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { db, auditar } from '@/lib/data'
import { guardaRh } from '@/app/painel/rh/shared'
import { validarHorarios, type HorarioDoFormulario } from '@/domain/rh/horarios-jornada'

const ROTA = '/painel/rh/jornadas'

interface PayloadJornada {
  nome: string
  horarios: Record<string, HorarioDoFormulario>
}

type ResultadoJornada = { ok: true; id: string } | { ok: false; erro: string }

/** A primeira mensagem de validação, com o dia na frente quando ela tiver um. */
function mensagemDoProblema(problemas: { dia: string; erro: string }[]): string {
  const p = problemas[0]
  return p.dia ? `${p.dia}: ${p.erro}` : p.erro
}

export async function criarJornada(payload: PayloadJornada): Promise<ResultadoJornada> {
  try {
    const { perfil } = await guardaRh()
    const nome = String(payload.nome ?? '').trim()
    if (!nome) return { ok: false, erro: 'Informe o nome da jornada.' }

    const v = validarHorarios(payload.horarios ?? {})
    if (!v.ok) return { ok: false, erro: mensagemDoProblema(v.problemas) }

    const { data, error } = await db()
      .from('toledo_rh_jornadas')
      .insert({ nome, horarios: v.horarios, carga_semanal_min: v.cargaSemanalMin })
      .select('id')
      .single()
    if (error) return { ok: false, erro: `Erro ao salvar: ${error.message}` }

    await auditar({
      usuario_id: perfil.user_id,
      acao: 'rh.jornada.criar',
      entidade: 'toledo_rh_jornadas',
      entidade_id: data.id,
      depois: { nome, horarios: v.horarios, carga_semanal_min: v.cargaSemanalMin },
    })
    revalidatePath(ROTA)
    return { ok: true, id: data.id }
  } catch (e) {
    return { ok: false, erro: `Falha ao criar jornada: ${e instanceof Error ? e.message : 'erro'}` }
  }
}

export async function atualizarJornada(id: string, payload: PayloadJornada): Promise<ResultadoJornada> {
  try {
    const { perfil } = await guardaRh()
    if (!id) return { ok: false, erro: 'Jornada não informada.' }
    const nome = String(payload.nome ?? '').trim()
    if (!nome) return { ok: false, erro: 'Informe o nome da jornada.' }

    const v = validarHorarios(payload.horarios ?? {})
    if (!v.ok) return { ok: false, erro: mensagemDoProblema(v.problemas) }

    const svc = db()
    const { data: antes } = await svc
      .from('toledo_rh_jornadas')
      .select('nome, horarios, carga_semanal_min')
      .eq('id', id)
      .maybeSingle()
    if (!antes) return { ok: false, erro: 'Jornada não encontrada.' }

    const { error } = await svc
      .from('toledo_rh_jornadas')
      .update({ nome, horarios: v.horarios, carga_semanal_min: v.cargaSemanalMin })
      .eq('id', id)
    if (error) return { ok: false, erro: `Erro ao salvar: ${error.message}` }

    await auditar({
      usuario_id: perfil.user_id,
      acao: 'rh.jornada.atualizar',
      entidade: 'toledo_rh_jornadas',
      entidade_id: id,
      antes,
      depois: { nome, horarios: v.horarios, carga_semanal_min: v.cargaSemanalMin },
    })
    revalidatePath(ROTA)
    revalidatePath(`${ROTA}/${id}`)
    return { ok: true, id }
  } catch (e) {
    return { ok: false, erro: `Falha ao salvar jornada: ${e instanceof Error ? e.message : 'erro'}` }
  }
}

/**
 * Desativa (ou reativa) — NUNCA apaga. A FK de `toledo_rh_funcionarios.jornada_id`
 * é `on delete set null`, então apagar não quebraria o banco, mas tiraria a
 * jornada de quem já a usa sem ninguém decidir isso — e um funcionário
 * apontando para uma jornada que sumiu é pior que uma jornada inativa.
 *
 * Quem já usa continua usando mesmo desativada; desativar só tira a jornada
 * das opções para cadastro NOVO. Se estiver em uso, a tela avisa quantos
 * funcionários dependem dela — mas não bloqueia (pedido explícito da task: é
 * decisão de quem cadastra, não do sistema).
 */
export async function alternarAtivoJornada(fd: FormData): Promise<void> {
  const { perfil } = await guardaRh()
  const id = String(fd.get('id') ?? '')
  const ativo = String(fd.get('ativo') ?? '') === '1'
  if (!id) redirect(`${ROTA}?erro=${encodeURIComponent('Jornada não informada.')}`)

  const svc = db()
  const { data: antes } = await svc.from('toledo_rh_jornadas').select('id, nome, ativo').eq('id', id).maybeSingle()
  if (!antes) redirect(`${ROTA}?erro=${encodeURIComponent('Jornada não encontrada.')}`)
  if (antes!.ativo === ativo) redirect(ROTA) // nada a fazer

  const { error } = await svc.from('toledo_rh_jornadas').update({ ativo }).eq('id', id)
  if (error) redirect(`${ROTA}?erro=${encodeURIComponent(`Erro: ${error.message}`)}`)

  await auditar({
    usuario_id: perfil.user_id,
    acao: ativo ? 'rh.jornada.reativar' : 'rh.jornada.desativar',
    entidade: 'toledo_rh_jornadas',
    entidade_id: id,
    antes,
    depois: { ativo },
  })
  revalidatePath(ROTA)
  redirect(`${ROTA}?ok=${encodeURIComponent(`Jornada "${antes!.nome}" ${ativo ? 'reativada' : 'desativada'}.`)}`)
}
