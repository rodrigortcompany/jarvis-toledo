'use server'

// METAS — da empresa (por mês) e de cada vendedora.
// Rodrigo (04/08/2026): "metas poderiam ficar um card separado METAS. E daí
// dentro, meta de cada vendedora e meta geral da empresa."

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { auditar, db, exigirPapel } from '@/lib/data'
import { num } from '@/app/painel/cadastros/shared'
import type { Perfil } from '@/lib/supabase/server'

const ROTA = '/painel/comercial/metas'

function ir(tipo: 'ok' | 'erro', msg: string): never {
  redirect(`${ROTA}?${tipo}=${encodeURIComponent(msg)}`)
}

async function guard(): Promise<Perfil> {
  try {
    return (await exigirPapel('pcp', 'financeiro')).perfil
  } catch {
    ir('erro', 'Sem permissão para definir metas.')
  }
}

/** Meta da EMPRESA para um mês ('YYYY-MM'). */
export async function salvarMetaEmpresa(formData: FormData): Promise<void> {
  const perfil = await guard()
  const mes = String(formData.get('mes') ?? '').trim()
  const valor = num(formData.get('valor'))
  const obs = String(formData.get('observacao') ?? '').trim()

  if (!/^\d{4}-\d{2}$/.test(mes)) ir('erro', 'Mês inválido.')
  if (valor == null || !Number.isFinite(valor) || valor <= 0) ir('erro', 'Informe a meta da empresa em R$.')

  const { error } = await db()
    .from('toledo_metas_empresa')
    .upsert(
      { mes, valor, observacao: obs || null, definido_em: new Date().toISOString(), definido_por: perfil.user_id },
      { onConflict: 'mes' },
    )
  if (error) ir('erro', `Erro ao salvar: ${error.message}`)

  await auditar({
    usuario_id: perfil.user_id,
    acao: 'meta.empresa_definir',
    entidade: 'toledo_metas_empresa',
    entidade_id: mes,
    depois: { valor, observacao: obs || null },
  })
  revalidatePath(ROTA)
  revalidatePath('/painel/crm')
  ir('ok', `Meta da empresa para ${mes}: R$ ${valor.toFixed(2)}.`)
}

/**
 * Meta mensal de UMA vendedora.
 *
 * Grava em toledo_vendedores, que é a mesma linha usada pela alçada de desconto
 * — por isso o upsert e não o update: quem nunca teve configuração ainda não
 * tem linha, e um update silencioso não gravaria nada.
 */
export async function salvarMetaVendedora(formData: FormData): Promise<void> {
  const perfil = await guard()
  const userId = String(formData.get('user_id') ?? '').trim()
  const valor = num(formData.get('meta'))
  if (!userId) ir('erro', 'Vendedora não informada.')
  if (valor != null && (!Number.isFinite(valor) || valor < 0)) ir('erro', 'Meta inválida.')

  const { data: antes } = await db()
    .from('toledo_vendedores')
    .select('meta_mensal_valor')
    .eq('user_id', userId)
    .maybeSingle()

  const { error } = await db()
    .from('toledo_vendedores')
    .upsert(
      { user_id: userId, meta_mensal_valor: valor && valor > 0 ? valor : null, atualizado_em: new Date().toISOString() },
      { onConflict: 'user_id' },
    )
  if (error) ir('erro', `Erro ao salvar: ${error.message}`)

  await auditar({
    usuario_id: perfil.user_id,
    acao: 'meta.vendedora_definir',
    entidade: 'toledo_vendedores',
    entidade_id: userId,
    antes: { meta_mensal_valor: antes?.meta_mensal_valor ?? null },
    depois: { meta_mensal_valor: valor },
  })
  revalidatePath(ROTA)
  revalidatePath('/painel/crm')
  ir('ok', 'Meta atualizada.')
}
