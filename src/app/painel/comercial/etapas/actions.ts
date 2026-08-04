'use server'

// Gestão das etapas do funil — reordenar, renomear, criar e desativar.
// Regra pura em domain/etapas-funil.ts; aqui é orquestração + auditoria.

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { auditar, db, exigirPapel } from '@/lib/data'
import { podeAprovarDesconto } from '@/domain/aprovacao-desconto'
import { moverEtapa, podeDesativar, validarNovaEtapa, type EtapaConfig } from '@/domain/etapas-funil'
import type { Perfil } from '@/lib/supabase/server'

const ROTA = '/painel/comercial/etapas'

function ir(tipo: 'ok' | 'erro', msg: string): never {
  redirect(`${ROTA}?${tipo}=${encodeURIComponent(msg)}`)
}

/**
 * Quem mexe na estrutura do funil: Kaique e Jefferson (Rodrigo, 04/08/2026 —
 * "nessa tela, que só Kaique e Jefferson têm acesso").
 *
 * Mesma alçada da aprovação de desconto, de propósito: é o mesmo par de pessoas,
 * e ter duas listas de "quem manda no comercial" para manter é como elas
 * divergem.
 */
async function guardEtapas(): Promise<Perfil> {
  let perfil: Perfil
  try {
    perfil = (await exigirPapel('pcp', 'financeiro')).perfil
  } catch {
    ir('erro', 'Sem permissão.')
  }
  if (!podeAprovarDesconto(perfil)) ir('erro', 'Só o Kaique ou o Jefferson mexem nas etapas do funil.')
  return perfil
}

async function carregar(): Promise<EtapaConfig[]> {
  const { data } = await db().from('toledo_etapas_funil').select('*').order('ordem')
  return (data ?? []) as EtapaConfig[]
}

export async function reordenarEtapa(formData: FormData): Promise<void> {
  const perfil = await guardEtapas()
  const chave = String(formData.get('chave') ?? '')
  const direcao = String(formData.get('direcao') ?? '') === 'cima' ? 'cima' : 'baixo'

  const todas = await carregar()
  const r = moverEtapa(todas, chave, direcao)
  if (!r.ok) ir('erro', r.erro)

  // Grava a ordem inteira: renumerar tudo é o que conserta empates herdados
  // (ver domain/etapas-funil).
  for (const o of r.ordens) {
    await db().from('toledo_etapas_funil').update({ ordem: o.ordem }).eq('chave', o.chave)
  }
  await auditar({
    usuario_id: perfil.user_id,
    acao: 'funil.etapa_reordenar',
    entidade: 'toledo_etapas_funil',
    entidade_id: chave,
    depois: { direcao, ordens: r.ordens },
  })
  revalidatePath(ROTA)
  revalidatePath('/painel/crm')
  ir('ok', 'Ordem das etapas atualizada.')
}

export async function renomearEtapa(formData: FormData): Promise<void> {
  const perfil = await guardEtapas()
  const chave = String(formData.get('chave') ?? '')
  const rotulo = String(formData.get('rotulo') ?? '').trim()
  if (rotulo.length < 2) ir('erro', 'Dê um nome à etapa.')

  const { data: antes } = await db().from('toledo_etapas_funil').select('rotulo').eq('chave', chave).maybeSingle()
  // Só o RÓTULO muda. A chave é o que está gravado em milhares de negócios e no
  // histórico de eventos — trocá-la reescreveria o passado.
  const { error } = await db().from('toledo_etapas_funil').update({ rotulo }).eq('chave', chave)
  if (error) ir('erro', `Erro ao renomear: ${error.message}`)

  await auditar({
    usuario_id: perfil.user_id,
    acao: 'funil.etapa_renomear',
    entidade: 'toledo_etapas_funil',
    entidade_id: chave,
    antes: { rotulo: antes?.rotulo },
    depois: { rotulo },
  })
  revalidatePath(ROTA)
  revalidatePath('/painel/crm')
  ir('ok', `Etapa renomeada para "${rotulo}".`)
}

export async function criarEtapa(formData: FormData): Promise<void> {
  const perfil = await guardEtapas()
  const rotulo = String(formData.get('rotulo') ?? '').trim()

  const todas = await carregar()
  const v = validarNovaEtapa(todas, rotulo)
  if (!v.ok) ir('erro', v.erro)

  // Entra ANTES das etapas de sistema (Ganho/Perdido ficam sempre no fim, que é
  // onde o funil termina).
  const ultimaComum = todas.filter((e) => !e.sistema).reduce((m, e) => Math.max(m, e.ordem), 0)
  const { error } = await db()
    .from('toledo_etapas_funil')
    .insert({ chave: v.chave, rotulo, cor: 'cinza', ordem: ultimaComum + 5, ativo: true, sistema: false, no_board: true })
  if (error) ir('erro', `Erro ao criar: ${error.message}`)

  await auditar({
    usuario_id: perfil.user_id,
    acao: 'funil.etapa_criar',
    entidade: 'toledo_etapas_funil',
    entidade_id: v.chave,
    depois: { rotulo },
  })
  revalidatePath(ROTA)
  revalidatePath('/painel/crm')
  ir('ok', `Etapa "${rotulo}" criada.`)
}

/**
 * Desativa uma etapa, movendo os negócios dela para outra ATIVA.
 *
 * REGRA (Rodrigo): "se for deletar alguma etapa, dar a opção de mover os leads
 * dessa etapa para OUTRA etapa que está ativa. Pra não dar merda."
 *
 * ⚠️ MOVE PRIMEIRO, DESATIVA DEPOIS. Na ordem inversa existiria um instante com
 * negócios apontando para etapa inativa — e se a segunda operação falhasse, eles
 * ficariam órfãos: invisíveis no board e vivos no banco.
 */
export async function desativarEtapa(formData: FormData): Promise<void> {
  const perfil = await guardEtapas()
  const chave = String(formData.get('chave') ?? '')
  const destino = String(formData.get('destino') ?? '').trim() || null

  const todas = await carregar()
  const { count } = await db()
    .from('toledo_negocios')
    .select('id', { count: 'exact', head: true })
    .eq('etapa', chave)
  const leads = count ?? 0

  const r = podeDesativar(todas, chave, leads, destino)
  if (!r.ok) ir('erro', r.erro)

  if (r.precisaMover && destino) {
    const { error: eMov } = await db()
      .from('toledo_negocios')
      .update({ etapa: destino, atualizado_em: new Date().toISOString() })
      .eq('etapa', chave)
    if (eMov) ir('erro', `Erro ao mover os negócios: ${eMov.message}`)
  }

  const { error } = await db().from('toledo_etapas_funil').update({ ativo: false }).eq('chave', chave)
  if (error) ir('erro', `Os negócios foram movidos, mas a etapa não desativou: ${error.message}`)

  await auditar({
    usuario_id: perfil.user_id,
    acao: 'funil.etapa_desativar',
    entidade: 'toledo_etapas_funil',
    entidade_id: chave,
    depois: { leads_movidos: r.precisaMover ? leads : 0, destino },
  })
  revalidatePath(ROTA)
  revalidatePath('/painel/crm')
  ir('ok', r.precisaMover ? `Etapa desativada e ${leads} negócio(s) movido(s).` : 'Etapa desativada.')
}

export async function reativarEtapa(formData: FormData): Promise<void> {
  const perfil = await guardEtapas()
  const chave = String(formData.get('chave') ?? '')
  const { error } = await db().from('toledo_etapas_funil').update({ ativo: true }).eq('chave', chave)
  if (error) ir('erro', `Erro ao reativar: ${error.message}`)
  await auditar({
    usuario_id: perfil.user_id,
    acao: 'funil.etapa_reativar',
    entidade: 'toledo_etapas_funil',
    entidade_id: chave,
  })
  revalidatePath(ROTA)
  revalidatePath('/painel/crm')
  ir('ok', 'Etapa reativada.')
}
