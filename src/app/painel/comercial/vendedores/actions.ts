'use server'

// Comercial → Vendedoras — server action da CONFIG comercial (1:1 com o profile
// papel='vendedor'). O LOGIN vive em /painel/equipe; aqui é só metas, alçada de
// desconto, contato, apelido e cadência padrão. CONVENTIONS #1/#2: guardComercial
// no topo, auditar() na mutação. Reaproveita os parsers pt-BR de cadastros/shared.

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { db, auditar } from '@/lib/data'
import { num, texto } from '@/app/painel/cadastros/shared'
import { guardComercial } from '@/app/painel/comercial/shared'

const RAIZ = '/painel/comercial/vendedores'

function falhar(caminho: string, msg: string): never {
  redirect(`${caminho}?erro=${encodeURIComponent(msg)}`)
}

function concluir(caminho: string, ok: string): never {
  redirect(`${caminho}?ok=${encodeURIComponent(ok)}`)
}

function str(fd: FormData, campo: string): string {
  return String(fd.get(campo) ?? '').trim()
}

/** Alçada de desconto: número em %, default 0, preso na faixa 0..100. */
function alcada(fd: FormData): number {
  const n = num(fd.get('alcada_desconto_pct'))
  if (n == null) return 0
  return Math.min(100, Math.max(0, n))
}

export async function salvarConfigVendedor(fd: FormData): Promise<void> {
  const { perfil } = await guardComercial()

  const userId = str(fd, 'user_id')
  if (!userId) falhar(RAIZ, 'Vendedora não informada.')
  const volta = `${RAIZ}/${userId}`

  // A config só existe para quem tem login de vendedora (papel='vendedor').
  const { data: pessoa } = await db()
    .from('toledo_profiles')
    .select('user_id, nome, papel')
    .eq('user_id', userId)
    .maybeSingle()
  if (!pessoa) falhar(RAIZ, 'Vendedora não encontrada.')
  if (pessoa.papel !== 'vendedor') {
    falhar(RAIZ, 'Só é possível configurar quem tem papel Vendedor — ajuste o papel em Equipe primeiro.')
  }

  const dados = {
    user_id: userId,
    apelido: texto(fd.get('apelido')),
    telefone: texto(fd.get('telefone')),
    whatsapp: texto(fd.get('whatsapp')),
    email_comercial: texto(fd.get('email_comercial')),
    meta_mensal_valor: num(fd.get('meta_mensal_valor')),
    meta_mensal_m2: num(fd.get('meta_mensal_m2')),
    alcada_desconto_pct: alcada(fd),
    // Ramal da central API4COM — sem ele a vendedora não liga pelo sistema.
    ramal_api4com: texto(fd.get('ramal_api4com')),
    cadencia_id: texto(fd.get('cadencia_id')), // "" = usar a cadência padrão global
    ativo: fd.get('ativo') === 'on',
    atualizado_em: new Date().toISOString(),
  }

  const { error } = await db().from('toledo_vendedores').upsert(dados, { onConflict: 'user_id' })
  if (error) falhar(volta, `Erro ao salvar configuração: ${error.message}`)

  await auditar({
    usuario_id: perfil.user_id,
    acao: 'atualizar',
    entidade: 'toledo_vendedores',
    entidade_id: userId,
    depois: dados,
  })
  revalidatePath(RAIZ)
  revalidatePath(volta)
  concluir(RAIZ, `Configuração de ${pessoa.nome} salva.`)
}
