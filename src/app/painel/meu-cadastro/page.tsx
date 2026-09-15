// MEU CADASTRO — a pessoa logada edita o próprio nome, e-mail e senha.
//
// Rodrigo, 14/09/2026: "cada usuário edita o seu próprio cadastro". Aberta a
// TODOS os papéis de propósito: fica fora do catálogo de telas da nav, então o
// controle de acesso por tela não a bloqueia — o guard é estar logado.

import { redirect } from 'next/navigation'
import { Card, PageHeader } from '@/components/ui'
import { AvisoDeRota } from '@/components/aviso'
import { usuarioAtual } from '@/lib/supabase/server'
import { rotuloPapel } from '@/app/painel/equipe/papeis'
import { FormCadastro } from '@/app/painel/equipe/form-cadastro'
import { salvarMeuCadastro } from './actions'

export const dynamic = 'force-dynamic'

export default async function MeuCadastroPage({ searchParams }: { searchParams: Promise<{ ok?: string; erro?: string }> }) {
  const eu = await usuarioAtual()
  if (!eu) redirect('/sem-acesso')
  const sp = await searchParams

  return (
    <div>
      <PageHeader titulo="Meu cadastro" sub="Seu nome, o e-mail de login e a senha" />
      <AvisoDeRota ok={sp.ok} erro={sp.erro} />
      <Card className="max-w-3xl p-5">
        <FormCadastro acao={salvarMeuCadastro} nome={eu.perfil.nome} email={eu.email} pedirSenhaAtual />
      </Card>
      <p className="mt-3 max-w-3xl text-[11px] text-gray-500">
        Papel: <strong className="text-grafite">{eu.perfil.cargo_nome ?? rotuloPapel(eu.perfil.papel)}</strong>. Papel e acessos às telas são
        definidos pelo administrador.
      </p>
    </div>
  )
}
