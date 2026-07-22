'use server'

// Financeiro → Tesouraria. Contas bancárias/caixa + ajustes manuais de saldo.
// As baixas de Contas a Pagar já movimentam a conta (origem AP); aqui é o
// cadastro + o razão manual. guardFinanceiro + auditar().

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { db, auditar } from '@/lib/data'
import { num, texto } from '@/app/painel/cadastros/shared'
import { diaSP } from '@/app/painel/estoque/apoio'
import { guardFinanceiro } from '@/app/painel/financeiro/shared'

const RAIZ = '/painel/financeiro/contas'
const TIPOS = ['CORRENTE', 'POUPANCA', 'CAIXA']
const ehData = (s: string | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s)

function falhar(caminho: string, msg: string): never {
  redirect(`${caminho}?erro=${encodeURIComponent(msg)}`)
}
function concluir(caminho: string, msg: string): never {
  redirect(`${caminho}?ok=${encodeURIComponent(msg)}`)
}

export async function criarConta(fd: FormData): Promise<void> {
  const { perfil } = await guardFinanceiro()
  const nome = texto(fd.get('nome'))
  if (!nome) falhar(RAIZ, 'Informe o nome da conta.')
  const tipo = texto(fd.get('tipo')) ?? 'CORRENTE'
  const dataSaldo = texto(fd.get('data_saldo_inicial'))
  const dados = {
    nome,
    banco: texto(fd.get('banco')),
    tipo: TIPOS.includes(tipo) ? tipo : 'CORRENTE',
    saldo_inicial: num(fd.get('saldo_inicial')) ?? 0,
    data_saldo_inicial: ehData(dataSaldo) ? dataSaldo : diaSP(),
  }
  const { data, error } = await db().from('toledo_fin_contas_bancarias').insert(dados).select('id').maybeSingle()
  if (error || !data) falhar(RAIZ, `Erro ao cadastrar a conta: ${error?.message ?? 'sem retorno'}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'criar', entidade: 'toledo_fin_contas_bancarias', entidade_id: data.id as string, depois: dados })
  revalidatePath(RAIZ)
  concluir(RAIZ, `Conta "${nome}" cadastrada.`)
}

export async function toggleConta(fd: FormData): Promise<void> {
  const { perfil } = await guardFinanceiro()
  const id = texto(fd.get('id'))
  const ativar = fd.get('ativar') === '1'
  if (!id) falhar(RAIZ, 'Conta não informada.')
  const { error } = await db().from('toledo_fin_contas_bancarias').update({ ativo: ativar }).eq('id', id)
  if (error) falhar(RAIZ, `Erro: ${error.message}`)
  await auditar({ usuario_id: perfil.user_id, acao: ativar ? 'ativar' : 'desativar', entidade: 'toledo_fin_contas_bancarias', entidade_id: id })
  revalidatePath(RAIZ)
  concluir(RAIZ, ativar ? 'Conta reativada.' : 'Conta desativada.')
}

export async function lancarAjuste(fd: FormData): Promise<void> {
  const { perfil } = await guardFinanceiro()
  const conta_bancaria_id = texto(fd.get('conta_bancaria_id'))
  if (!conta_bancaria_id) falhar(RAIZ, 'Conta não informada.')
  const volta = `${RAIZ}/${conta_bancaria_id}`

  const tipo = texto(fd.get('tipo'))
  if (tipo !== 'ENTRADA' && tipo !== 'SAIDA') falhar(volta, 'Escolha entrada ou saída.')
  const valor = num(fd.get('valor'))
  if (valor == null || valor <= 0) falhar(volta, 'Informe um valor maior que zero.')
  const dataInf = texto(fd.get('data'))
  const data = ehData(dataInf) ? dataInf : diaSP()

  const { error } = await db().from('toledo_fin_movimentos_caixa').insert({
    conta_bancaria_id,
    tipo,
    valor,
    data,
    origem_tipo: 'AJUSTE',
    descricao: texto(fd.get('descricao')),
    usuario_id: perfil.user_id,
  })
  if (error) falhar(volta, `Erro ao lançar: ${error.message}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'ajuste_caixa', entidade: 'toledo_fin_contas_bancarias', entidade_id: conta_bancaria_id, depois: { tipo, valor, data } })
  revalidatePath(RAIZ)
  revalidatePath(volta)
  concluir(volta, `Ajuste de ${tipo === 'ENTRADA' ? 'entrada' : 'saída'} de R$ ${valor.toFixed(2)} lançado.`)
}
