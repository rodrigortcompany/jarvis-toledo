import { redirect } from 'next/navigation'
import { usuarioAtual, type Papel } from '@/lib/supabase/server'
import LuisWidget from '@/components/luis-widget'
import { Sidebar } from './sidebar'
import AvisoLiberacao from './aviso-liberacao'
import { SETORES, type PapelNav } from './nav'

// Quem enxerga o Luís (ADENDO A5): chão de fábrica + comercial + admin.
const LUIS_PAPEIS: Papel[] = ['admin', 'pcp', 'producao', 'logistica', 'vendedor', 'financeiro']

/** Item visível pro papel? [] = todos; admin sempre passa. (Permissões por usuário plugam aqui.) */
function visivel(papeis: PapelNav[], papel: string): boolean {
  return papeis.length === 0 || papel === 'admin' || papeis.includes(papel as PapelNav)
}

export default async function PainelLayout({ children }: { children: React.ReactNode }) {
  const usuario = await usuarioAtual()
  if (!usuario) redirect('/sem-acesso')
  const { perfil } = usuario

  // Setores com os itens filtrados pelo papel; some setor sem nenhum item visível.
  const setores = SETORES.map((s) => ({ ...s, itens: s.itens.filter((i) => visivel(i.papeis, perfil.papel)) })).filter(
    (s) => s.itens.length > 0,
  )

  return (
    <div className="flex min-h-screen bg-gray-50/60">
      <Sidebar setores={setores} nome={perfil.nome} papel={perfil.papel} />
      <AvisoLiberacao perfil={perfil} />
      <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 pb-6 pt-16 lg:px-8 lg:pt-6">{children}</main>
      {LUIS_PAPEIS.includes(perfil.papel) && <LuisWidget nome={perfil.nome.split(' ')[0]} />}
    </div>
  )
}
