'use server'

// Cargos & Acessos — server actions (admin-only).
//
// PEDIDO (Rodrigo, 29/07/2026): "deveríamos poder escolher CADA tela que os
// funcionários terão acesso, e criar cargos para esses templates."
//
// CONVENTIONS #1: guard no topo de TODA action. #2: auditar em toda mutação.
// ⚠️ O guard aqui é `exigirPapel('admin')` e NÃO o gate por tela: ação não é
// tela, e ação que reescreve permissão é justamente a que não pode ser
// autorizada por um caminho que o chamador escolhe.
import 'server-only'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { auditar, db, exigirPapel } from '@/lib/data'
import { TODAS_AS_TELAS } from '@/app/painel/nav'
import { normalizarTelas } from '@/domain/permissoes'

const ROTA = '/painel/equipe/cargos'

/** Telas marcadas no formulário, já validadas contra o catálogo. */
function telasDoForm(fd: FormData): string[] {
  return normalizarTelas(fd.getAll('telas').map(String), TODAS_AS_TELAS) ?? []
}

function voltar(msg: string, erro = false): never {
  redirect(`${ROTA}?${erro ? 'erro' : 'ok'}=${encodeURIComponent(msg)}`)
}

export async function criarCargo(fd: FormData): Promise<void> {
  const { perfil } = await exigirPapel('admin')
  const nome = String(fd.get('nome') ?? '').trim()
  if (!nome) voltar('Dê um nome ao cargo.', true)

  const telas = telasDoForm(fd)
  const { data, error } = await db()
    .from('toledo_cargos')
    .insert({ nome, descricao: String(fd.get('descricao') ?? '').trim() || null, telas })
    .select('id')
    .single()
  if (error) {
    console.error('[cargos] falha ao criar:', error.message)
    // 23505 = unique violation no índice de nome.
    voltar(error.code === '23505' ? `Já existe um cargo chamado "${nome}".` : 'Não consegui criar o cargo.', true)
  }

  await auditar({
    usuario_id: perfil.user_id,
    acao: 'cargo.criar',
    entidade: 'cargo',
    entidade_id: data!.id,
    depois: { nome, telas: telas.length },
  })
  revalidatePath(ROTA)
  voltar(`Cargo "${nome}" criado com ${telas.length} tela(s).`)
}

export async function salvarCargo(fd: FormData): Promise<void> {
  const { perfil } = await exigirPapel('admin')
  const id = String(fd.get('id') ?? '')
  const nome = String(fd.get('nome') ?? '').trim()
  if (!id || !nome) voltar('Cargo inválido.', true)

  const telas = telasDoForm(fd)
  const { data: antes } = await db().from('toledo_cargos').select('nome, telas').eq('id', id).maybeSingle()

  const { error } = await db()
    .from('toledo_cargos')
    .update({
      nome,
      descricao: String(fd.get('descricao') ?? '').trim() || null,
      telas,
      atualizado_em: new Date().toISOString(),
    })
    .eq('id', id)
  if (error) {
    console.error('[cargos] falha ao salvar:', error.message)
    voltar(error.code === '23505' ? `Já existe um cargo chamado "${nome}".` : 'Não consegui salvar o cargo.', true)
  }

  await auditar({
    usuario_id: perfil.user_id,
    acao: 'cargo.editar',
    entidade: 'cargo',
    entidade_id: id,
    antes: antes ?? undefined,
    depois: { nome, telas },
  })
  revalidatePath(ROTA)
  revalidatePath('/painel/equipe')
  voltar(`Cargo "${nome}" salvo — ${telas.length} tela(s).`)
}

export async function alternarCargoAtivo(fd: FormData): Promise<void> {
  const { perfil } = await exigirPapel('admin')
  const id = String(fd.get('id') ?? '')
  const ativar = String(fd.get('ativar') ?? '') === 'true'
  if (!id) voltar('Cargo inválido.', true)

  const { error } = await db().from('toledo_cargos').update({ ativo: ativar }).eq('id', id)
  if (error) {
    console.error('[cargos] falha ao alternar:', error.message)
    voltar('Não consegui alterar o cargo.', true)
  }

  await auditar({ usuario_id: perfil.user_id, acao: 'cargo.ativo', entidade: 'cargo', entidade_id: id, depois: { ativo: ativar } })
  revalidatePath(ROTA)
  // Cargo desativado deixa de valer na hora: quem estava nele volta pro padrão
  // do papel na requisição seguinte (ver usuarioAtual).
  voltar(ativar ? 'Cargo reativado.' : 'Cargo desativado — quem estava nele volta ao padrão do papel.')
}

/** Atribui (ou tira) o cargo de uma pessoa. */
export async function definirCargoDaPessoa(fd: FormData): Promise<void> {
  const { perfil } = await exigirPapel('admin')
  const userId = String(fd.get('user_id') ?? '')
  const cargoId = String(fd.get('cargo_id') ?? '')
  if (!userId) voltar('Pessoa inválida.', true)

  const { error } = await db()
    .from('toledo_profiles')
    .update({ cargo_id: cargoId || null })
    .eq('user_id', userId)
  if (error) {
    console.error('[cargos] falha ao atribuir:', error.message)
    redirect(`/painel/equipe?erro=${encodeURIComponent('Não consegui mudar o cargo.')}`)
  }

  await auditar({
    usuario_id: perfil.user_id,
    acao: 'pessoa.cargo',
    entidade: 'profile',
    entidade_id: userId,
    depois: { cargo_id: cargoId || null },
  })
  revalidatePath('/painel/equipe')
  redirect(`/painel/equipe?ok=${encodeURIComponent(cargoId ? 'Cargo atribuído.' : 'Cargo removido — volta ao padrão do papel.')}`)
}

/**
 * Ajuste fino de UMA pessoa. Marcar "seguir o cargo" grava NULL (não `[]`) —
 * é a diferença entre "não configurado" e "configurado pra não ver nada".
 */
export async function definirTelasDaPessoa(fd: FormData): Promise<void> {
  const { perfil } = await exigirPapel('admin')
  const userId = String(fd.get('user_id') ?? '')
  if (!userId) voltar('Pessoa inválida.', true)

  const seguirCargo = fd.get('seguir_cargo') === 'on'
  const telas = seguirCargo ? null : telasDoForm(fd)

  const { error } = await db().from('toledo_profiles').update({ telas }).eq('user_id', userId)
  if (error) {
    console.error('[cargos] falha no ajuste fino:', error.message)
    redirect(`/painel/equipe/${userId}?erro=${encodeURIComponent('Não consegui salvar os acessos.')}`)
  }

  await auditar({
    usuario_id: perfil.user_id,
    acao: 'pessoa.telas',
    entidade: 'profile',
    entidade_id: userId,
    depois: { telas },
  })
  revalidatePath('/painel/equipe')
  revalidatePath(`/painel/equipe/${userId}`)
  redirect(
    `/painel/equipe/${userId}?ok=${encodeURIComponent(
      seguirCargo ? 'Voltou a seguir o cargo.' : `Acessos salvos — ${telas!.length} tela(s).`,
    )}`,
  )
}
