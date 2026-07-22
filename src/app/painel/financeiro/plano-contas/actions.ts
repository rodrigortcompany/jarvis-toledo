'use server'

// Financeiro → Plano de contas + centros de custo. Backbone de classificação.
// guardFinanceiro + auditar(). Conta nova é ANALÍTICA e é auto-aninhada no nó
// sintético do grupo escolhido (o usuário só escolhe o grupo).

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { db, auditar } from '@/lib/data'
import { texto, num } from '@/app/painel/cadastros/shared'
import { guardFinanceiro } from '@/app/painel/financeiro/shared'

const RAIZ = '/painel/financeiro/plano-contas'
const GRUPOS_VALIDOS = ['RECEITA', 'DEDUCAO', 'CMV', 'DESP_OPERACIONAL', 'DESP_FINANCEIRA']
const TIPOS_CENTRO = ['PRODUCAO', 'COMERCIAL', 'ADMINISTRATIVO', 'LOGISTICA']

function falhar(msg: string): never {
  redirect(`${RAIZ}?erro=${encodeURIComponent(msg)}`)
}
function concluir(msg: string): never {
  redirect(`${RAIZ}?ok=${encodeURIComponent(msg)}`)
}

export async function adicionarConta(fd: FormData): Promise<void> {
  const { perfil } = await guardFinanceiro()
  const nome = texto(fd.get('nome'))
  const grupo = texto(fd.get('grupo'))
  if (!nome) falhar('Informe o nome da conta.')
  if (!grupo || !GRUPOS_VALIDOS.includes(grupo)) falhar('Escolha um grupo válido.')

  const { data: pai } = await db()
    .from('toledo_fin_plano_contas')
    .select('id')
    .eq('grupo', grupo)
    .is('parent_id', null)
    .eq('tipo', 'SINTETICA')
    .order('ordem')
    .limit(1)
    .maybeSingle()

  const dados = {
    nome,
    grupo,
    codigo: texto(fd.get('codigo')),
    parent_id: pai?.id ?? null,
    tipo: 'ANALITICA',
    ordem: num(fd.get('ordem')) ?? 50,
  }
  const { data, error } = await db().from('toledo_fin_plano_contas').insert(dados).select('id').maybeSingle()
  if (error || !data) falhar(`Erro ao adicionar a conta: ${error?.message ?? 'sem retorno'}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'criar', entidade: 'toledo_fin_plano_contas', entidade_id: data.id as string, depois: dados })
  revalidatePath(RAIZ)
  concluir(`Conta "${nome}" adicionada.`)
}

export async function toggleConta(fd: FormData): Promise<void> {
  const { perfil } = await guardFinanceiro()
  const id = texto(fd.get('id'))
  const ativar = fd.get('ativar') === '1'
  if (!id) falhar('Conta não informada.')
  const { error } = await db().from('toledo_fin_plano_contas').update({ ativo: ativar }).eq('id', id)
  if (error) falhar(`Erro: ${error.message}`)
  await auditar({ usuario_id: perfil.user_id, acao: ativar ? 'ativar' : 'desativar', entidade: 'toledo_fin_plano_contas', entidade_id: id })
  revalidatePath(RAIZ)
  concluir(ativar ? 'Conta reativada.' : 'Conta desativada.')
}

export async function marcarPlanoValidado(fd: FormData): Promise<void> {
  const { perfil } = await guardFinanceiro()
  const validado = fd.get('validado') === '1'
  const { error } = await db()
    .from('toledo_fin_config')
    .upsert({ chave: 'plano_contas_status', valor: { validado }, atualizado_em: new Date().toISOString() }, { onConflict: 'chave' })
  if (error) falhar(`Erro: ${error.message}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'atualizar', entidade: 'toledo_fin_config', entidade_id: 'plano_contas_status', depois: { validado } })
  revalidatePath(RAIZ)
  concluir(validado ? 'Plano de contas marcado como validado com o contador.' : 'Plano de contas voltou a rascunho.')
}

export async function adicionarCentro(fd: FormData): Promise<void> {
  const { perfil } = await guardFinanceiro()
  const nome = texto(fd.get('nome'))
  const tipo = texto(fd.get('tipo'))
  if (!nome) falhar('Informe o nome do centro de custo.')
  if (!tipo || !TIPOS_CENTRO.includes(tipo)) falhar('Escolha um tipo de centro válido.')
  const { data, error } = await db().from('toledo_fin_centro_custo').insert({ nome, tipo }).select('id').maybeSingle()
  if (error || !data) falhar(`Erro: ${error?.message ?? 'sem retorno'}`)
  await auditar({ usuario_id: perfil.user_id, acao: 'criar', entidade: 'toledo_fin_centro_custo', entidade_id: data.id as string, depois: { nome, tipo } })
  revalidatePath(RAIZ)
  concluir(`Centro de custo "${nome}" adicionado.`)
}
