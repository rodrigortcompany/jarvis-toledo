'use server'

// Logística (Fase 3) — server actions da frota. Criar/editar veículo com capacidade
// por produto, excluir e ativar/desativar. CONVENTIONS #1/#2: guard + auditar.

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { AcessoNegado, auditar, db } from '@/lib/data'
import { guardLogistica } from '@/app/painel/logistica/shared'
import type { VeiculoPayload, ResultadoLog } from '@/app/painel/logistica/tipos'

const ROTA = '/painel/logistica/veiculos'
const limpo = (s: unknown): string | null => {
  const t = String(s ?? '').trim()
  return t || null
}
const num = (v: unknown): number | null => {
  if (v == null || v === '') return null
  const n = typeof v === 'number' ? v : Number(String(v).replace(/\./g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

export async function salvarVeiculo(payload: VeiculoPayload): Promise<ResultadoLog> {
  try {
    const { perfil } = await guardLogistica()
    const identificacao = limpo(payload.identificacao)
    if (!identificacao) return { ok: false, erro: 'Informe a identificação do veículo (nome ou placa).' }

    const base = {
      identificacao,
      placa: limpo(payload.placa),
      tipo: limpo(payload.tipo),
      capacidade_peso_kg: num(payload.capacidade_peso_kg),
      comprimento_util_m: num(payload.comprimento_util_m),
      motorista_id: limpo(payload.motorista_id),
      ativo: payload.ativo !== false,
      observacoes: limpo(payload.observacoes),
    }

    let veiculoId = payload.id
    if (veiculoId) {
      const { error } = await db().from('toledo_veiculos').update(base).eq('id', veiculoId)
      if (error) return { ok: false, erro: `Erro ao salvar: ${error.message}` }
    } else {
      const { data, error } = await db().from('toledo_veiculos').insert(base).select('id').single()
      if (error || !data) return { ok: false, erro: `Erro ao criar: ${error?.message ?? 'sem retorno'}` }
      veiculoId = data.id as string
    }

    // Substitui as capacidades (dedupe por produto — respeita o unique).
    await db().from('toledo_veiculo_capacidades').delete().eq('veiculo_id', veiculoId)
    const vistos = new Set<string>()
    const caps = (payload.capacidades ?? [])
      .filter((c) => c.produto_id && !vistos.has(c.produto_id) && vistos.add(c.produto_id))
      .map((c) => ({ veiculo_id: veiculoId, produto_id: c.produto_id, quantidade_max: Math.max(0, Math.trunc(Number(c.quantidade_max) || 0)) }))
    if (caps.length > 0) {
      const { error } = await db().from('toledo_veiculo_capacidades').insert(caps)
      if (error) return { ok: false, erro: `Veículo salvo, mas falhou a capacidade: ${error.message}` }
    }

    await auditar({ usuario_id: perfil.user_id, acao: 'veiculo.salvar', entidade: 'veiculo', entidade_id: veiculoId, depois: { ...base, capacidades: caps.length } })
    revalidatePath(ROTA)
    return { ok: true, id: veiculoId }
  } catch (e) {
    if (e instanceof AcessoNegado) return { ok: false, erro: e.message }
    return { ok: false, erro: `Falha ao salvar veículo: ${e instanceof Error ? e.message : 'erro'}` }
  }
}

export async function excluirVeiculo(fd: FormData): Promise<void> {
  const { perfil } = await guardLogistica()
  const id = String(fd.get('id') ?? '')
  if (!id) redirect(`${ROTA}?erro=${encodeURIComponent('Veículo não informado.')}`)
  const { error } = await db().from('toledo_veiculos').delete().eq('id', id)
  if (error) redirect(`${ROTA}?erro=${encodeURIComponent('Erro ao excluir: ' + error.message)}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'veiculo.excluir', entidade: 'veiculo', entidade_id: id })
  revalidatePath(ROTA)
  redirect(`${ROTA}?ok=${encodeURIComponent('Veículo excluído.')}`)
}

export async function alternarAtivoVeiculo(fd: FormData): Promise<void> {
  const { perfil } = await guardLogistica()
  const id = String(fd.get('id') ?? '')
  const ativar = String(fd.get('ativar') ?? '') === 'true'
  if (!id) redirect(`${ROTA}?erro=${encodeURIComponent('Veículo não informado.')}`)
  const { error } = await db().from('toledo_veiculos').update({ ativo: ativar }).eq('id', id)
  if (error) redirect(`${ROTA}?erro=${encodeURIComponent('Erro: ' + error.message)}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'veiculo.toggle', entidade: 'veiculo', entidade_id: id, depois: { ativo: ativar } })
  revalidatePath(ROTA)
  redirect(`${ROTA}?ok=${encodeURIComponent(ativar ? 'Veículo reativado.' : 'Veículo desativado.')}`)
}
