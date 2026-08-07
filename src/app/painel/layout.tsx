import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { usuarioAtual, type Papel } from '@/lib/supabase/server'
import LuisWidget from '@/components/luis-widget'
import { Sidebar } from './sidebar'
import Avisos from './avisos'
import { SETORES, telaDaRota } from './nav'
import { Discador } from '@/components/discador'

// Quem enxerga o Luís (ADENDO A5): chão de fábrica + comercial + admin.
const LUIS_PAPEIS: Papel[] = ['admin', 'pcp', 'producao', 'logistica', 'vendedor', 'financeiro']

export default async function PainelLayout({ children }: { children: React.ReactNode }) {
  const usuario = await usuarioAtual()
  if (!usuario) redirect('/sem-acesso')
  const { perfil } = usuario

  // ── REDE GERAL DE PERMISSÃO ────────────────────────────────────────────
  // O layout roda em TODA página do /painel, então a checagem aqui cobre
  // inclusive tela que eu tenha esquecido de guardar individualmente. Cada
  // página mantém o guard próprio (defesa em profundidade): esta é a rede,
  // não a única barreira.
  //
  // A rota vem do header carimbado pelo middleware — Server Component não
  // enxerga o pathname sozinho.
  const rota = (await headers()).get('x-toledo-rota')
  if (rota) {
    const tela = telaDaRota(rota)
    // Rota fora do catálogo (nenhuma tela a governa) NÃO é bloqueada aqui: são
    // sub-rotas utilitárias que já têm guard próprio. Bloquear às cegas
    // derrubaria tela nova antes de alguém lembrar de cadastrá-la na nav.
    if (tela && perfil.papel !== 'admin' && !perfil.telas.includes(tela)) {
      redirect('/sem-acesso')
    }
  }

  // Menu montado a partir das TELAS RESOLVIDAS (usuário > cargo > papel),
  // não mais do papel cru. Setor sem item visível some.
  const setores = SETORES.map((s) => ({
    ...s,
    itens: s.itens.filter((i) => perfil.papel === 'admin' || perfil.telas.includes(i.href)),
  })).filter((s) => s.itens.length > 0)

  return (
    <div className="flex min-h-screen bg-gray-50/60">
      <Sidebar setores={setores} nome={perfil.nome} papel={perfil.cargo_nome ?? perfil.papel} />
      <Avisos perfil={perfil} />
      <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 pb-6 pt-16 lg:px-8 lg:pt-6">{children}</main>
      {/* DISCADOR — no layout, não na página do lead: navegar entre telas
          desmontaria o componente e derrubaria o registro SIP no meio da
          conversa (Rodrigo, 07/08/2026: "quero dentro da própria tela do
          Toledo OS"). Some sozinho para quem não tem ramal. */}
      <Discador />
      {LUIS_PAPEIS.includes(perfil.papel) && <LuisWidget nome={perfil.nome.split(' ')[0]} />}
    </div>
  )
}
