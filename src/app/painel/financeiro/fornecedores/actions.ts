'use server'

// Financeiro → Fornecedores. CRUD do lado credor (quem a fábrica paga).
// CONVENTIONS #1/#2: guardFinanceiro no topo + auditar() na mutação. CNPJ é
// validado (domain/fornecedor) e gravado só com dígitos.

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { db, auditar } from '@/lib/data'
import { num, texto } from '@/app/painel/cadastros/shared'
import { guardFinanceiro } from '@/app/painel/financeiro/shared'
import { validarCNPJ, soDigitos } from '@/domain/fornecedor'

const RAIZ = '/painel/financeiro/fornecedores'

function falhar(caminho: string, msg: string): never {
  redirect(`${caminho}?erro=${encodeURIComponent(msg)}`)
}
function concluir(msg: string): never {
  redirect(`${RAIZ}?ok=${encodeURIComponent(msg)}`)
}

export async function salvarFornecedor(fd: FormData): Promise<void> {
  const { perfil } = await guardFinanceiro()
  const id = texto(fd.get('id'))
  const volta = id ? `${RAIZ}/${id}` : RAIZ

  const razao = texto(fd.get('razao_social'))
  if (!razao) falhar(volta, 'Informe a razão social do fornecedor.')
  const cnpj = texto(fd.get('cnpj'))
  if (cnpj && !validarCNPJ(cnpj)) falhar(volta, 'CNPJ inválido — confira os dígitos.')

  const dados = {
    razao_social: razao,
    nome_fantasia: texto(fd.get('nome_fantasia')),
    cnpj: cnpj ? soDigitos(cnpj) : null,
    categoria_compra: texto(fd.get('categoria_compra')),
    prazo_medio_dias: num(fd.get('prazo_medio_dias')),
    contato: {
      responsavel: texto(fd.get('responsavel')),
      telefone: texto(fd.get('telefone')),
      email: texto(fd.get('email')),
    },
    dados_bancarios: {
      banco: texto(fd.get('banco')),
      agencia: texto(fd.get('agencia')),
      conta: texto(fd.get('conta')),
      pix: texto(fd.get('pix')),
    },
    observacoes: texto(fd.get('observacoes')),
  }

  if (id) {
    const { error } = await db().from('toledo_fin_fornecedores').update(dados).eq('id', id)
    if (error) falhar(volta, `Erro ao salvar: ${error.message}`)
    await auditar({ usuario_id: perfil.user_id, acao: 'atualizar', entidade: 'toledo_fin_fornecedores', entidade_id: id, depois: dados })
  } else {
    const { data, error } = await db().from('toledo_fin_fornecedores').insert(dados).select('id').maybeSingle()
    if (error || !data) falhar(RAIZ, `Erro ao cadastrar: ${error?.message ?? 'sem retorno'}`)
    await auditar({ usuario_id: perfil.user_id, acao: 'criar', entidade: 'toledo_fin_fornecedores', entidade_id: data.id as string, depois: dados })
  }
  revalidatePath(RAIZ)
  concluir(`Fornecedor ${razao} ${id ? 'atualizado' : 'cadastrado'}.`)
}

export async function toggleFornecedorAtivo(fd: FormData): Promise<void> {
  const { perfil } = await guardFinanceiro()
  const id = texto(fd.get('id'))
  const ativar = fd.get('ativar') === '1'
  if (!id) falhar(RAIZ, 'Fornecedor não informado.')

  const { error } = await db().from('toledo_fin_fornecedores').update({ ativo: ativar }).eq('id', id)
  if (error) falhar(RAIZ, `Erro: ${error.message}`)
  await auditar({ usuario_id: perfil.user_id, acao: ativar ? 'ativar' : 'desativar', entidade: 'toledo_fin_fornecedores', entidade_id: id })
  revalidatePath(RAIZ)
  concluir(ativar ? 'Fornecedor reativado.' : 'Fornecedor desativado.')
}
