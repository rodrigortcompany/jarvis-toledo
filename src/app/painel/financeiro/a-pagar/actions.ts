'use server'

// Financeiro → Contas a Pagar. Título + baixas (espelho invertido do ledger de
// pagamento do pedido). guardFinanceiro + auditar(). Guardas do dinheiro: baixa
// não pode passar do saldo; título quitado/cancelado não recebe baixa. Quando a
// baixa escolhe uma conta bancária, registra a SAÍDA na tesouraria.

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { db, auditar } from '@/lib/data'
import { num, texto } from '@/app/painel/cadastros/shared'
import { diaSP } from '@/app/painel/estoque/apoio'
import { guardFinanceiro } from '@/app/painel/financeiro/shared'
import { somaBaixas, saldoAPagar, statusPorPago } from '@/domain/conta-pagar'

const RAIZ = '/painel/financeiro/a-pagar'
const ORIGENS = ['NF', 'BOLETO', 'DESPESA', 'COMISSAO', 'IMPOSTO', 'OUTRO']

function falhar(caminho: string, msg: string): never {
  redirect(`${caminho}?erro=${encodeURIComponent(msg)}`)
}
function concluir(caminho: string, msg: string): never {
  redirect(`${caminho}?ok=${encodeURIComponent(msg)}`)
}
const ehData = (s: string | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s)

export async function criarTitulo(fd: FormData): Promise<void> {
  const { perfil } = await guardFinanceiro()
  const descricao = texto(fd.get('descricao'))
  if (!descricao) falhar(RAIZ, 'Informe a descrição do título.')
  const valor = num(fd.get('valor'))
  if (valor == null || valor <= 0) falhar(RAIZ, 'Informe um valor maior que zero.')
  const vencimento = texto(fd.get('vencimento'))
  if (!ehData(vencimento)) falhar(RAIZ, 'Informe a data de vencimento.')
  const competencia = texto(fd.get('competencia'))
  const origem = texto(fd.get('origem')) ?? 'DESPESA'

  const dados = {
    descricao,
    valor,
    vencimento,
    competencia: ehData(competencia) ? competencia : null,
    fornecedor_id: texto(fd.get('fornecedor_id')),
    conta_id: texto(fd.get('conta_id')),
    centro_custo_id: texto(fd.get('centro_custo_id')),
    origem: ORIGENS.includes(origem) ? origem : 'DESPESA',
    observacoes: texto(fd.get('observacoes')),
    criado_por: perfil.user_id,
  }
  const { data, error } = await db().from('toledo_fin_titulos_pagar').insert(dados).select('id').maybeSingle()
  if (error || !data) falhar(RAIZ, `Erro ao lançar o título: ${error?.message ?? 'sem retorno'}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'criar', entidade: 'toledo_fin_titulos_pagar', entidade_id: data.id as string, depois: dados })
  revalidatePath(RAIZ)
  concluir(RAIZ, `Título "${descricao}" lançado (R$ ${valor.toFixed(2)}).`)
}

export async function registrarBaixaTitulo(fd: FormData): Promise<void> {
  const { perfil } = await guardFinanceiro()
  const titulo_id = texto(fd.get('titulo_id'))
  if (!titulo_id) falhar(RAIZ, 'Título não informado.')
  const volta = `${RAIZ}/${titulo_id}`

  const valor = num(fd.get('valor'))
  if (valor == null || valor <= 0) falhar(volta, 'Informe um valor de baixa maior que zero.')
  const dataInf = texto(fd.get('data'))
  const data = ehData(dataInf) ? dataInf : diaSP()
  const conta_bancaria_id = texto(fd.get('conta_bancaria_id'))
  const forma = texto(fd.get('forma'))

  const { data: titulo } = await db()
    .from('toledo_fin_titulos_pagar')
    .select('id, descricao, valor, status')
    .eq('id', titulo_id)
    .maybeSingle()
  if (!titulo) falhar(RAIZ, 'Título não encontrado.')
  if (titulo.status === 'PAGO') falhar(volta, 'Título já está quitado.')
  if (titulo.status === 'CANCELADO') falhar(volta, 'Título cancelado não recebe baixa.')

  const { data: baixasAntes } = await db().from('toledo_fin_pagamentos').select('valor').eq('titulo_id', titulo_id)
  const total = Number(titulo.valor)
  const pagoAntes = somaBaixas((baixasAntes ?? []).map((b) => ({ valor: Number(b.valor) })))
  const saldo = saldoAPagar(pagoAntes, total)
  if (valor > saldo + 0.005) {
    falhar(volta, `Valor (R$ ${valor.toFixed(2)}) maior que o saldo a pagar (R$ ${saldo.toFixed(2)}). Confira.`)
  }

  const { data: baixa, error: eIns } = await db()
    .from('toledo_fin_pagamentos')
    .insert({ titulo_id, valor, data, conta_bancaria_id, forma, observacoes: texto(fd.get('observacoes')), usuario_id: perfil.user_id })
    .select('id')
    .maybeSingle()
  if (eIns || !baixa) falhar(volta, `Erro ao registrar a baixa: ${eIns?.message ?? 'sem retorno'}`)

  const pago = somaBaixas([...(baixasAntes ?? []), { valor }].map((b) => ({ valor: Number(b.valor) })))
  const novoStatus = statusPorPago(pago, total)
  await db().from('toledo_fin_titulos_pagar').update({ status: novoStatus }).eq('id', titulo_id)

  // Tesouraria: baixa com conta escolhida vira SAÍDA de caixa (checa o erro —
  // senão a despesa some do caixa em silêncio e o fluxo fica otimista).
  let avisoCaixa = ''
  if (conta_bancaria_id) {
    const { error: eMov } = await db().from('toledo_fin_movimentos_caixa').insert({
      conta_bancaria_id,
      tipo: 'SAIDA',
      valor,
      data,
      origem_tipo: 'AP',
      origem_id: baixa.id as string,
      descricao: `Pagamento: ${titulo.descricao}`,
      usuario_id: perfil.user_id,
    })
    if (eMov) avisoCaixa = ' ⚠️ Baixa OK, mas não lancei no caixa — ajuste manual na Tesouraria.'
  }

  await auditar({ usuario_id: perfil.user_id, acao: 'baixar', entidade: 'toledo_fin_titulos_pagar', entidade_id: titulo_id, depois: { valor, pago, status: novoStatus } })
  revalidatePath(RAIZ)
  revalidatePath(volta)
  const saldoDepois = saldoAPagar(pago, total)
  concluir(volta, `Baixa de R$ ${valor.toFixed(2)} registrada.${saldoDepois > 0 ? ` Saldo: R$ ${saldoDepois.toFixed(2)}.` : ' Título QUITADO.'}${avisoCaixa}`)
}

/** Estorna uma baixa: remove o movimento de caixa vinculado + a baixa e
 * recomputa o status do título (o caminho de correção que faltava). */
export async function estornarBaixa(fd: FormData): Promise<void> {
  const { perfil } = await guardFinanceiro()
  const baixa_id = texto(fd.get('baixa_id'))
  const titulo_id = texto(fd.get('titulo_id'))
  if (!baixa_id || !titulo_id) falhar(RAIZ, 'Baixa não informada.')
  const volta = `${RAIZ}/${titulo_id}`

  const { data: baixa } = await db().from('toledo_fin_pagamentos').select('id, valor').eq('id', baixa_id).maybeSingle()
  if (!baixa) falhar(volta, 'Baixa não encontrada.')

  // Reverte o caixa (se houve) e apaga a baixa.
  await db().from('toledo_fin_movimentos_caixa').delete().eq('origem_tipo', 'AP').eq('origem_id', baixa_id)
  const { error: eDel } = await db().from('toledo_fin_pagamentos').delete().eq('id', baixa_id)
  if (eDel) falhar(volta, `Erro ao estornar: ${eDel.message}`)

  // Recomputa o status pelo que sobrou (CANCELADO permanece).
  const { data: titulo } = await db().from('toledo_fin_titulos_pagar').select('valor, status').eq('id', titulo_id).maybeSingle()
  const { data: restantes } = await db().from('toledo_fin_pagamentos').select('valor').eq('titulo_id', titulo_id)
  const pago = somaBaixas((restantes ?? []).map((b) => ({ valor: Number(b.valor) })))
  const novoStatus = titulo?.status === 'CANCELADO' ? 'CANCELADO' : statusPorPago(pago, Number(titulo?.valor ?? 0))
  await db().from('toledo_fin_titulos_pagar').update({ status: novoStatus }).eq('id', titulo_id)

  await auditar({ usuario_id: perfil.user_id, acao: 'estornar_baixa', entidade: 'toledo_fin_titulos_pagar', entidade_id: titulo_id, depois: { baixa_id, valor: Number(baixa.valor), novoStatus } })
  revalidatePath(RAIZ)
  revalidatePath(volta)
  concluir(volta, `Baixa de R$ ${Number(baixa.valor).toFixed(2)} estornada.`)
}

export async function cancelarTitulo(fd: FormData): Promise<void> {
  const { perfil } = await guardFinanceiro()
  const titulo_id = texto(fd.get('titulo_id'))
  if (!titulo_id) falhar(RAIZ, 'Título não informado.')
  const volta = `${RAIZ}/${titulo_id}`

  const { data: baixas } = await db().from('toledo_fin_pagamentos').select('id').eq('titulo_id', titulo_id).limit(1)
  if ((baixas ?? []).length > 0) {
    falhar(volta, 'Título com baixa registrada não pode ser cancelado — estorne a baixa primeiro (em breve).')
  }
  const { error } = await db().from('toledo_fin_titulos_pagar').update({ status: 'CANCELADO' }).eq('id', titulo_id)
  if (error) falhar(volta, `Erro: ${error.message}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'cancelar', entidade: 'toledo_fin_titulos_pagar', entidade_id: titulo_id })
  revalidatePath(RAIZ)
  concluir(RAIZ, 'Título cancelado.')
}
