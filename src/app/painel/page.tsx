import Link from 'next/link'
import { usuarioAtual, type Papel } from '@/lib/supabase/server'
import { Card } from '@/components/ui'

const MODULOS: { href: string; titulo: string; desc: string; papeis: Papel[] }[] = [
  { href: '/painel/pcp', titulo: 'PCP · Produção', desc: 'Kanban por data e tipo de telha, ordens por máquina', papeis: ['pcp', 'producao'] },
  { href: '/painel/pedidos', titulo: 'Pedidos', desc: 'Pedidos, importador de PDF, PDF de produção', papeis: ['pcp', 'vendedor', 'financeiro'] },
  { href: '/painel/estoque', titulo: 'Estoque MP', desc: 'Materiais, mínimos, movimentações', papeis: ['pcp'] },
  { href: '/painel/cadastros', titulo: 'Cadastros', desc: 'Produtos, receitas, materiais, máquinas, clientes', papeis: ['pcp'] },
  { href: '/painel/relatorios', titulo: 'Relatórios', desc: 'Produção, consumo, KPIs', papeis: ['financeiro', 'pcp'] },
]

export default async function PainelPage() {
  const usuario = await usuarioAtual()
  const perfil = usuario!.perfil
  const modulos = MODULOS.filter((m) => perfil.papel === 'admin' || m.papeis.includes(perfil.papel))

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Bem-vindo, {perfil.nome.split(' ')[0]}</h1>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {modulos.map((m) => (
          <Link key={m.href} href={m.href}>
            <Card className="p-5 hover:border-verde/40 hover:shadow-md transition h-full">
              <h2 className="font-semibold text-grafite">{m.titulo}</h2>
              <p className="text-sm text-gray-500 mt-1">{m.desc}</p>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  )
}
