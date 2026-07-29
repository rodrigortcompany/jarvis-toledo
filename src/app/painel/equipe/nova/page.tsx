// Equipe → Nova pessoa. Server Component só pra GUARDAR a tela.
//
// Antes esta era a única página do /painel sem checagem nenhuma: um vendedor
// que digitasse a URL via o formulário "Nova pessoa" inteiro e só descobria que
// não podia ao enviar. Não vazava dado (a action `criarPessoa` sempre exigiu
// admin), mas mostrar a alguém a tela de criar login é uma péssima dica do que
// tentar em seguida.

import { redirect } from 'next/navigation'
import { AcessoNegado, exigirPapel } from '@/lib/data'
import { FormNovaPessoa } from './form'

export default async function NovaPessoaPage() {
  try {
    await exigirPapel('admin')
  } catch (e) {
    if (e instanceof AcessoNegado) redirect('/sem-acesso')
    throw e
  }
  return <FormNovaPessoa />
}
