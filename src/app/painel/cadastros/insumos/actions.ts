'use server'

// INSUMOS — onde o Kaique mexe no custo e o catálogo inteiro se reprecifica.
//
// PEDIDO (Rodrigo, 07/08/2026): "o Kaique consiga atualizar apenas o custo dos
// insumos, e o orçamento será mais fácil".
//
// Antes disso, mudar o preço de uma bobina significava regerar as 455 linhas de
// `toledo_precos_matriz` — na prática, ninguém mudava, e o preço envelhecia.

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { auditar, db, exigirPapel } from '@/lib/data'
import { num } from '@/app/painel/cadastros/shared'
import type { Perfil } from '@/lib/supabase/server'

const ROTA = '/painel/cadastros/insumos'

function ir(tipo: 'ok' | 'erro', msg: string): never {
  redirect(`${ROTA}?${tipo}=${encodeURIComponent(msg)}`)
}

async function guard(): Promise<Perfil> {
  try {
    return (await exigirPapel('pcp', 'financeiro')).perfil
  } catch {
    ir('erro', 'Sem permissão para mexer em custo de insumo.')
  }
}

/**
 * Faixas de sanidade. Não são regra fiscal — são cerca contra dedo escorregado.
 *
 * Um ICMS digitado como 180 em vez de 18 derrubaria o custo líquido para
 * NEGATIVO, e um custo negativo vira preço negativo sem nada reclamar. Barrar na
 * entrada é mais barato do que descobrir no orçamento.
 */
function validarPercentual(nome: string, v: number | null, rotulo: string): number {
  if (v == null || !Number.isFinite(v)) ir('erro', `${nome}: informe ${rotulo}.`)
  if (v < 0 || v > 99) ir('erro', `${nome}: ${rotulo} fora do razoável (0 a 99%). Digitou ${v}?`)
  return v
}

export async function salvarInsumo(formData: FormData): Promise<void> {
  const perfil = await guard()

  const origem = String(formData.get('origem') ?? '')
  const chave = String(formData.get('chave') ?? '').trim()
  const rotulo = String(formData.get('rotulo') ?? chave).trim()
  if (!chave) ir('erro', 'Insumo não identificado.')

  const custo = num(formData.get('custo_bruto'))
  if (custo == null || !Number.isFinite(custo) || custo <= 0) {
    // Custo zero não dá erro em lugar nenhum — ele simplesmente some da soma e a
    // telha fica mais barata. É o modo de falha mais caro deste sistema.
    ir('erro', `${rotulo}: o custo de compra precisa ser maior que zero.`)
  }

  const icms = validarPercentual(rotulo, num(formData.get('icms_pct')), 'o ICMS')
  const ipi = validarPercentual(rotulo, num(formData.get('ipi_pct')), 'o IPI')
  const pis = validarPercentual(rotulo, num(formData.get('pis_cofins_pct')), 'o PIS/COFINS')

  const frete = num(formData.get('frete')) ?? 0
  if (frete < 0) ir('erro', `${rotulo}: frete não pode ser negativo.`)

  const patch: Record<string, number> = {
    icms_pct: icms,
    ipi_pct: ipi,
    pis_cofins_pct: pis,
    frete,
  }

  // Peso só existe em insumo comprado por quilo. Em peça o campo nem aparece na
  // tela — e se vier, é ignorado em vez de gravar um número sem significado.
  const temPeso = formData.get('peso_kg_por_metro') != null
  if (temPeso) {
    const peso = num(formData.get('peso_kg_por_metro'))
    if (peso == null || !Number.isFinite(peso) || peso <= 0) {
      ir('erro', `${rotulo}: o peso por metro precisa ser maior que zero — sem ele o insumo entra valendo R$ 0.`)
    }
    patch.peso_kg_por_metro = peso
  }

  if (origem === 'COR') {
    const { data: antes } = await db()
      .from('toledo_cores')
      .select('custo_bruto, icms_pct, ipi_pct, pis_cofins_pct, frete, peso_kg_por_metro')
      .eq('nome', chave)
      .in('tipo', ['NATURAL', 'PP'])
      .maybeSingle()

    const { error } = await db()
      .from('toledo_cores')
      .update({ ...patch, custo_bruto: custo })
      .eq('nome', chave)
      .in('tipo', ['NATURAL', 'PP'])
    if (error) ir('erro', `Erro ao salvar: ${error.message}`)

    await auditar({
      usuario_id: perfil.user_id,
      acao: 'insumo.custo_alterar',
      entidade: 'toledo_cores',
      entidade_id: chave,
      antes: antes ?? undefined,
      depois: { ...patch, custo_bruto: custo },
    })
  } else {
    const { data: antes } = await db()
      .from('toledo_materiais')
      .select('custo_referencia, icms_pct, ipi_pct, pis_cofins_pct, frete, peso_kg_por_metro')
      .eq('nome', chave)
      .maybeSingle()

    // Em material o custo de compra mora em `custo_referencia` — o mesmo campo
    // que alimenta CMV e DRE. Atualizar aqui deixa o custo do produto e o custo
    // do estoque em dia de uma vez, em vez de manter dois números divergindo.
    const { error } = await db()
      .from('toledo_materiais')
      .update({ ...patch, custo_referencia: custo })
      .eq('nome', chave)
    if (error) ir('erro', `Erro ao salvar: ${error.message}`)

    await auditar({
      usuario_id: perfil.user_id,
      acao: 'insumo.custo_alterar',
      entidade: 'toledo_materiais',
      entidade_id: chave,
      antes: antes ?? undefined,
      depois: { ...patch, custo_referencia: custo },
    })
  }

  revalidatePath(ROTA)
  revalidatePath('/painel/cadastros/margens')
  revalidatePath('/painel/crm')
  ir('ok', `${rotulo} atualizado.`)
}
