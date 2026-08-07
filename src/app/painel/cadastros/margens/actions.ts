'use server'

// MARGENS — o markup que transforma custo em preço, e a chave que decide de onde
// o orçamento tira o preço.
//
// PEDIDO (Rodrigo, 07/08/2026): "outra aba para falar sobre as margens".

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { auditar, db, exigirPapel } from '@/lib/data'
import { num } from '@/app/painel/cadastros/shared'
import { origemDe, ROTULO_ORIGEM } from '@/domain/margem'
import type { Perfil } from '@/lib/supabase/server'

const ROTA = '/painel/cadastros/margens'

function ir(tipo: 'ok' | 'erro', msg: string): never {
  redirect(`${ROTA}?${tipo}=${encodeURIComponent(msg)}`)
}

async function guard(): Promise<Perfil> {
  try {
    // Margem é preço da empresa inteira. Fica com quem responde por ele.
    return (await exigirPapel('financeiro')).perfil
  } catch {
    ir('erro', 'Só o financeiro (ou o admin) mexe em margem.')
  }
}

function pct(nome: string, v: number | null): number {
  if (v == null || !Number.isFinite(v)) ir('erro', `${nome}: informe o percentual.`)
  // Markup negativo é vender abaixo do custo. Se um dia for de propósito, que
  // seja com alguém tomando a decisão, e não por um sinal de menos digitado sem
  // querer numa tela de seis campos.
  if (v < 0) ir('erro', `${nome}: markup negativo venderia abaixo do custo.`)
  if (v > 900) ir('erro', `${nome}: ${v}% está fora do razoável. Confira antes de salvar.`)
  return v
}

export async function salvarMargens(formData: FormData): Promise<void> {
  const perfil = await guard()

  const campos = {
    markup_com_papel_acima_100: pct('Com papel, acima de 100 m', num(formData.get('cp_100'))),
    markup_com_papel_acima_50: pct('Com papel, de 50 a 100 m', num(formData.get('cp_50'))),
    markup_com_papel_abaixo_50: pct('Com papel, abaixo de 50 m', num(formData.get('cp_0'))),
    markup_sem_papel_acima_100: pct('Sem papel, acima de 100 m', num(formData.get('sp_100'))),
    markup_sem_papel_acima_50: pct('Sem papel, de 50 a 100 m', num(formData.get('sp_50'))),
    markup_sem_papel_abaixo_50: pct('Sem papel, abaixo de 50 m', num(formData.get('sp_0'))),
    adicional_limpeza: num(formData.get('limpeza')) ?? 0,
  }

  if (campos.adicional_limpeza < 0) ir('erro', 'O adicional de limpeza não pode ser negativo.')

  // Quem compra MENOS tem que pagar MAIS por metro. Invertido, um pedido de 10 m
  // sairia mais barato que um de 200 m — e o time só descobriria isso depois de
  // fechar o primeiro pedido pequeno no preço de atacado.
  if (
    campos.markup_com_papel_abaixo_50 < campos.markup_com_papel_acima_50 ||
    campos.markup_com_papel_acima_50 < campos.markup_com_papel_acima_100
  ) {
    ir('erro', 'Com papel: o markup precisa CRESCER conforme o pedido diminui (abaixo de 50 ≥ 50 a 100 ≥ acima de 100).')
  }
  if (
    campos.markup_sem_papel_abaixo_50 < campos.markup_sem_papel_acima_50 ||
    campos.markup_sem_papel_acima_50 < campos.markup_sem_papel_acima_100
  ) {
    ir('erro', 'Sem papel: o markup precisa CRESCER conforme o pedido diminui (abaixo de 50 ≥ 50 a 100 ≥ acima de 100).')
  }

  const { data: antes } = await db().from('toledo_precificacao_config').select('*').eq('id', 1).maybeSingle()

  const { error } = await db()
    .from('toledo_precificacao_config')
    .update({ ...campos, atualizado_em: new Date().toISOString(), atualizado_por: perfil.user_id })
    .eq('id', 1)
  if (error) ir('erro', `Erro ao salvar: ${error.message}`)

  await auditar({
    usuario_id: perfil.user_id,
    acao: 'margem.alterar',
    entidade: 'toledo_precificacao_config',
    entidade_id: '1',
    antes: antes ?? undefined,
    depois: campos,
  })

  revalidatePath(ROTA)
  revalidatePath('/painel/crm')
  ir('ok', 'Margens salvas.')
}

/**
 * A CHAVE. Troca a origem do preço de todo o catálogo.
 *
 * Exige confirmação digitada porque não é um ajuste — é repreçar a empresa. Com
 * as margens que vieram da calculadora, a telha termo sai de R$ 142,82 para
 * R$ 108,09. Um clique errado aqui vira orçamento errado na mão de quatro
 * vendedoras antes de alguém perceber.
 *
 * Não mexe em NENHUM orçamento já feito: preço de item é congelado no momento em
 * que entra no negócio (`toledo_negocio_produtos.preco_cheio/preco_piso`).
 */
export async function trocarOrigemPreco(formData: FormData): Promise<void> {
  const perfil = await guard()
  const nova = origemDe(formData.get('origem'))
  const confirmacao = String(formData.get('confirmacao') ?? '').trim().toUpperCase()

  const { data: atual } = await db().from('toledo_precificacao_config').select('origem_preco').eq('id', 1).maybeSingle()
  const antes = origemDe(atual?.origem_preco)
  if (antes === nova) ir('erro', `A origem do preço já é "${ROTULO_ORIGEM[nova]}".`)

  if (confirmacao !== 'TROCAR') {
    ir('erro', 'Digite TROCAR para confirmar. Isso muda o preço de todo o catálogo.')
  }

  const { error } = await db()
    .from('toledo_precificacao_config')
    .update({ origem_preco: nova, atualizado_em: new Date().toISOString(), atualizado_por: perfil.user_id })
    .eq('id', 1)
  if (error) ir('erro', `Erro ao trocar: ${error.message}`)

  await auditar({
    usuario_id: perfil.user_id,
    acao: 'margem.origem_trocar',
    entidade: 'toledo_precificacao_config',
    entidade_id: '1',
    antes: { origem_preco: antes },
    depois: { origem_preco: nova },
  })

  revalidatePath(ROTA)
  revalidatePath('/painel/crm')
  revalidatePath('/painel/orcamentos')
  ir('ok', `Preço agora vem de: ${ROTULO_ORIGEM[nova]}. Orçamentos já feitos não mudaram.`)
}
