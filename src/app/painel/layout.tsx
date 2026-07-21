import { redirect } from 'next/navigation'
import Link from 'next/link'
import { usuarioAtual, type Papel } from '@/lib/supabase/server'
import LuisWidget from '@/components/luis-widget'

// Quem enxerga o Luís (ADENDO A5): chão de fábrica + comercial + admin.
const LUIS_PAPEIS: Papel[] = ['admin', 'pcp', 'producao', 'logistica', 'vendedor', 'financeiro']

// papeis:[] = todos; papeis:['admin'] = só admin (via a cláusula de admin no filtro).
const NAV: { href: string; titulo: string; papeis: (Papel | 'admin')[] }[] = [
  { href: '/painel', titulo: 'Visão geral', papeis: [] },
  { href: '/painel/crm', titulo: 'CRM · Comercial', papeis: ['vendedor', 'pcp', 'financeiro'] },
  { href: '/painel/comercial', titulo: 'Comercial', papeis: ['pcp'] },
  { href: '/painel/pcp', titulo: 'PCP · Produção', papeis: ['pcp', 'producao'] },
  { href: '/painel/logistica/romaneios', titulo: 'Logística', papeis: ['logistica', 'pcp'] },
  { href: '/painel/pedidos', titulo: 'Pedidos', papeis: ['pcp', 'vendedor', 'financeiro'] },
  { href: '/painel/estoque', titulo: 'Estoque MP', papeis: ['pcp'] },
  { href: '/painel/cadastros', titulo: 'Cadastros', papeis: ['pcp'] },
  { href: '/painel/relatorios', titulo: 'Relatórios', papeis: ['financeiro', 'pcp'] },
  { href: '/painel/notificacoes', titulo: 'Notificações', papeis: ['admin'] },
  { href: '/painel/equipe', titulo: 'Equipe', papeis: ['admin'] },
]

export default async function PainelLayout({ children }: { children: React.ReactNode }) {
  const usuario = await usuarioAtual()
  if (!usuario) redirect('/sem-acesso')
  const { perfil } = usuario

  const nav = NAV.filter((n) => n.papeis.length === 0 || perfil.papel === 'admin' || n.papeis.includes(perfil.papel))

  return (
    <div className="min-h-screen flex flex-col">
      <header className="header-toledo text-white sticky top-0 z-40 shadow-lg">
        <div className="brand-rule" />
        <div className="px-4 lg:px-6 py-2.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6 min-w-0">
            <Link href="/painel" className="flex items-center gap-2 whitespace-nowrap shrink-0" aria-label="Toledo OS">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/toledo-logo-branca.png" alt="Toledo Metais" className="h-7 w-auto" />
              <span className="rounded bg-ouro px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-grafite">OS</span>
            </Link>
            <nav className="flex items-center gap-1 overflow-x-auto">
              {nav.map((n) => (
                <Link
                  key={n.href}
                  href={n.href}
                  className="px-3 py-1.5 rounded-md text-sm text-gray-300 hover:text-white hover:bg-white/10 whitespace-nowrap transition"
                >
                  {n.titulo}
                </Link>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-3 text-sm shrink-0">
            <span className="text-gray-300 hidden sm:inline">
              {perfil.nome.split(' ')[0]} · <span className="uppercase text-ouro/80 text-xs font-semibold">{perfil.papel}</span>
            </span>
            <form action="/api/auth/sair" method="post">
              <button className="rounded-md border border-white/20 px-3 py-1 text-gray-200 hover:bg-white/10 transition">
                Sair
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="flex-1 px-4 lg:px-6 py-6 max-w-[1600px] w-full mx-auto">{children}</main>
      {LUIS_PAPEIS.includes(perfil.papel) && <LuisWidget nome={perfil.nome.split(' ')[0]} />}
    </div>
  )
}
