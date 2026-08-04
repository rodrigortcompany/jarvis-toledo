'use server'

// Preço da PINTURA ELETROSTÁTICA — o reajuste que o Kaique faz quando a tinta
// sobe. Rodrigo (04/08/2026): "está faltando cadastro das Pinturas
// Eletrostáticas (pra ele conseguir alterar valor quando tiver aumento)".

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { auditar, db, exigirPapel } from '@/lib/data'
import { num } from '@/app/painel/cadastros/shared'
import type { Perfil } from '@/lib/supabase/server'

const ROTA = '/painel/cadastros/pinturas'

function ir(tipo: 'ok' | 'erro', msg: string): never {
  redirect(`${ROTA}?${tipo}=${encodeURIComponent(msg)}`)
}

async function guard(): Promise<Perfil> {
  try {
    return (await exigirPapel('pcp', 'financeiro')).perfil
  } catch {
    ir('erro', 'Sem permissão para mexer em preço de pintura.')
  }
}

/** Reajusta o preço por metro de UMA cor. */
export async function salvarPrecoPintura(formData: FormData): Promise<void> {
  const perfil = await guard()
  const nome = String(formData.get('nome') ?? '').trim()
  const preco = num(formData.get('preco'))
  if (!nome) ir('erro', 'Cor não informada.')
  if (preco == null || !Number.isFinite(preco) || preco <= 0) {
    // Preço zero deixaria a cor "vendável de graça": a cascata do orçamento
    // filtra quem não tem preço > 0, então zerar aqui a tiraria da venda sem
    // ninguém entender por quê. Para tirar da venda existe o botão Desativar.
    ir('erro', `Informe um preço maior que zero para ${nome}. Para tirar da venda, use Desativar.`)
  }

  const { data: antes } = await db()
    .from('toledo_cores')
    .select('preco_adicional_m2')
    .eq('nome', nome)
    .eq('tipo', 'ELETROSTATICA')
    .maybeSingle()

  const { error } = await db()
    .from('toledo_cores')
    .update({ preco_adicional_m2: preco })
    .eq('nome', nome)
    .eq('tipo', 'ELETROSTATICA')
  if (error) ir('erro', `Erro ao salvar: ${error.message}`)

  await auditar({
    usuario_id: perfil.user_id,
    acao: 'pintura.preco_alterar',
    entidade: 'toledo_cores',
    entidade_id: nome,
    antes: { preco_adicional_m2: antes?.preco_adicional_m2 ?? null },
    depois: { preco_adicional_m2: preco },
  })

  revalidatePath(ROTA)
  revalidatePath('/painel/crm')
  ir('ok', `${nome}: R$ ${preco.toFixed(2)} por metro.`)
}

/**
 * REAJUSTE EM LOTE — "quando tiver aumento" costuma ser em todas as cores de
 * uma vez. Sem isto o Kaique editaria 15 campos à mão, e a chance de esquecer
 * um é alta (e uma cor com preço velho vende no prejuízo em silêncio).
 */
export async function reajustarTodasPinturas(formData: FormData): Promise<void> {
  const perfil = await guard()
  const pct = num(formData.get('pct'))
  if (pct == null || !Number.isFinite(pct) || pct === 0) ir('erro', 'Informe o percentual do reajuste.')
  if (pct < -90 || pct > 200) ir('erro', 'Percentual fora do razoável (-90% a 200%). Confira antes de aplicar.')

  const { data: cores } = await db()
    .from('toledo_cores')
    .select('nome, preco_adicional_m2')
    .eq('tipo', 'ELETROSTATICA')
    .eq('ativo', true)

  let n = 0
  for (const c of cores ?? []) {
    const atual = Number(c.preco_adicional_m2)
    if (!Number.isFinite(atual) || atual <= 0) continue
    const novo = Math.round(atual * (1 + pct / 100) * 100) / 100
    if (novo <= 0) continue
    await db().from('toledo_cores').update({ preco_adicional_m2: novo }).eq('nome', c.nome).eq('tipo', 'ELETROSTATICA')
    n++
  }

  await auditar({
    usuario_id: perfil.user_id,
    acao: 'pintura.reajuste_lote',
    entidade: 'toledo_cores',
    entidade_id: 'ELETROSTATICA',
    depois: { percentual: pct, cores_afetadas: n },
  })

  revalidatePath(ROTA)
  revalidatePath('/painel/crm')
  ir('ok', `Reajuste de ${pct}% aplicado em ${n} cor(es).`)
}

/** Liga/desliga a cor na venda. */
export async function alternarPintura(formData: FormData): Promise<void> {
  const perfil = await guard()
  const nome = String(formData.get('nome') ?? '').trim()
  const ativar = String(formData.get('ativar') ?? '') === '1'
  const { error } = await db()
    .from('toledo_cores')
    .update({ ativo: ativar })
    .eq('nome', nome)
    .eq('tipo', 'ELETROSTATICA')
  if (error) ir('erro', `Erro: ${error.message}`)
  await auditar({
    usuario_id: perfil.user_id,
    acao: ativar ? 'pintura.ativar' : 'pintura.desativar',
    entidade: 'toledo_cores',
    entidade_id: nome,
  })
  revalidatePath(ROTA)
  revalidatePath('/painel/crm')
  ir('ok', `${nome} ${ativar ? 'voltou para a venda' : 'saiu da venda'}.`)
}
