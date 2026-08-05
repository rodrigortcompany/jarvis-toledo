'use server'

// CONDIÇÕES PADRÃO DO ORÇAMENTO — o texto que sai em toda proposta.
//
// Rodrigo (05/08/2026): "essas condições podem ficar padrão pra todas, porém
// com possibilidade de alteração pela vendedora."
//
// ⚠️ Só GESTÃO edita. É a palavra da empresa sobre prazo, pagamento e frete —
// deixar cada vendedora mudar o padrão faria a promessa da casa virar opinião
// de quem atendeu. O que a vendedora pode é abrir exceção NA VENDA dela, e isso
// fica registrado como exceção (domain/condicoes-orcamento).

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { auditar, db, exigirPapel } from '@/lib/data'

const ROTA = '/painel/cadastros/condicoes'

function ir(tipo: 'ok' | 'erro', msg: string): never {
  redirect(`${ROTA}?${tipo}=${encodeURIComponent(msg)}`)
}

export async function salvarCondicoesPadrao(formData: FormData): Promise<void> {
  let userId: string
  try {
    userId = (await exigirPapel('pcp', 'financeiro')).perfil.user_id
  } catch {
    ir('erro', 'Sem permissão para mudar as condições da empresa.')
  }

  const txt = (n: string) => String(formData.get(n) ?? '').trim()
  const forma = txt('forma_pagamento')
  const prazo = txt('prazo_entrega')
  const frete = txt('frete')
  const dias = Number(txt('dias_validade'))

  // ⚠️ Condição VAZIA não passa: ela sumiria de toda proposta em silêncio, e
  // proposta sem prazo de entrega é discussão garantida depois.
  if (!forma || !prazo || !frete) ir('erro', 'As três condições precisam de texto — elas saem em toda proposta.')
  if (!Number.isFinite(dias) || dias < 1 || dias > 365) ir('erro', 'Validade deve ser de 1 a 365 dias.')

  const { data: antes } = await db()
    .from('toledo_config_orcamento')
    .select('forma_pagamento, prazo_entrega, frete, dias_validade, observacao_padrao')
    .eq('id', 1)
    .maybeSingle()

  const patch = {
    id: 1,
    forma_pagamento: forma,
    prazo_entrega: prazo,
    frete,
    dias_validade: Math.floor(dias),
    observacao_padrao: txt('observacao_padrao') || null,
    atualizado_em: new Date().toISOString(),
    atualizado_por: userId,
  }
  const { error } = await db().from('toledo_config_orcamento').upsert(patch, { onConflict: 'id' })
  if (error) ir('erro', `Erro ao salvar: ${error.message}`)

  await auditar({
    usuario_id: userId,
    acao: 'config.condicoes_orcamento',
    entidade: 'toledo_config_orcamento',
    entidade_id: '1',
    antes: antes ?? undefined,
    depois: patch,
  })
  revalidatePath(ROTA)
  // Toda proposta muda junto — inclusive as já abertas em outra aba.
  revalidatePath('/orcamento', 'layout')
  ir('ok', 'Condições padrão atualizadas. Valem para todo orçamento novo e para os já emitidos.')
}
