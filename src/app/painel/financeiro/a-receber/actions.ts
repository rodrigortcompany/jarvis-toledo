'use server'

// Financeiro → Contas a Receber. O RECEBIMENTO em si é registrado no pedido
// (registrarPagamento, ledger toledo_pedido_pagamentos); aqui geramos as PARCELAS
// PREVISTAS (vencimentos) que dão o aging preciso. guardFinanceiro + auditar().

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { db, auditar } from '@/lib/data'
import { texto } from '@/app/painel/cadastros/shared'
import { diaSP } from '@/app/painel/estoque/apoio'
import { guardFinanceiro } from '@/app/painel/financeiro/shared'
import { planoParcelas } from '@/domain/recebivel'
import { saldoAReceber } from '@/domain/pagamento'

const RAIZ = '/painel/financeiro/a-receber'
const CONDICOES_VALIDAS = ['AVISTA', 'D30', 'ENTRADA_30', 'D30_60_90', 'D28_28_28']

function falhar(msg: string): never {
  redirect(`${RAIZ}?erro=${encodeURIComponent(msg)}`)
}
function concluir(msg: string): never {
  redirect(`${RAIZ}?ok=${encodeURIComponent(msg)}`)
}

export async function gerarCobranca(fd: FormData): Promise<void> {
  const { perfil } = await guardFinanceiro()
  const pedido_id = texto(fd.get('pedido_id'))
  const condicao = texto(fd.get('condicao')) ?? 'AVISTA'
  if (!pedido_id) falhar('Pedido não informado.')
  if (!CONDICOES_VALIDAS.includes(condicao)) falhar('Condição de pagamento inválida.')

  const { data: ped } = await db()
    .from('toledo_pedidos')
    .select('id, numero, valor_total')
    .eq('id', pedido_id)
    .maybeSingle()
  if (!ped) falhar('Pedido não encontrado.')
  const total = Number(ped.valor_total)
  if (!(total > 0)) falhar('Pedido sem valor para gerar cobrança.')

  // Parcela o SALDO, não o valor cheio. Com entrada de R$ 1.000 num pedido de
  // R$ 3.000, o 30/60/90 gerava 3 × R$ 1.000 — cobrando de novo o que já
  // entrou, ao lado de um saldo de R$ 2.000 na mesma tela.
  const { data: pagos } = await db().from('toledo_pedido_pagamentos').select('valor').eq('pedido_id', pedido_id)
  const jaPago = (pagos ?? []).reduce((a, p) => a + Number(p.valor ?? 0), 0)
  const aCobrar = saldoAReceber(jaPago, total)
  if (!(aCobrar > 0)) falhar('Pedido já quitado — não há saldo para cobrar.')

  const parcelas = planoParcelas(aCobrar, condicao, diaSP())
  // Regenera: remove as previstas anteriores e cria as novas.
  await db().from('toledo_fin_recebiveis').delete().eq('pedido_id', pedido_id)
  const rows = parcelas.map((p) => ({
    pedido_id,
    parcela: p.parcela,
    vencimento_previsto: p.vencimento,
    valor_previsto: p.valor,
    status: 'A_VENCER',
  }))
  const { error } = await db().from('toledo_fin_recebiveis').insert(rows)
  if (error) falhar(`Erro ao gerar cobrança: ${error.message}`)

  await auditar({ usuario_id: perfil.user_id, acao: 'gerar_cobranca', entidade: 'toledo_pedidos', entidade_id: pedido_id, depois: { condicao, parcelas: parcelas.length } })
  revalidatePath(RAIZ)
  concluir(`Cobrança do Pedido Nº ${ped.numero} gerada em ${parcelas.length}x.`)
}
