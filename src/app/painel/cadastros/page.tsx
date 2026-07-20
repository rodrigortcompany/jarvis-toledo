// Cadastros — índice (Fase 1, Parte 1.3): Produtos, Materiais, Receitas,
// Máquinas, Clientes. Guard: pcp (admin sempre passa).

import Link from 'next/link'
import { db } from '@/lib/data'
import { Card, PageHeader } from '@/components/ui'
import { guardCadastros } from './shared'

export default async function CadastrosPage() {
  await guardCadastros()
  const svc = db()

  const [produtos, materiais, receitas, maquinas, clientes] = await Promise.all([
    svc.from('toledo_produtos').select('id', { count: 'exact', head: true }),
    svc.from('toledo_materiais').select('id', { count: 'exact', head: true }),
    svc.from('toledo_receitas').select('id', { count: 'exact', head: true }),
    svc.from('toledo_maquinas').select('id', { count: 'exact', head: true }),
    svc.from('toledo_clientes').select('id', { count: 'exact', head: true }),
  ])

  const secoes = [
    {
      href: '/painel/cadastros/produtos',
      titulo: 'Produtos',
      desc: 'Perfis de telha: largura útil, comprimento máximo, cores e isolantes válidos',
      total: produtos.count ?? 0,
    },
    {
      href: '/painel/cadastros/materiais',
      titulo: 'Materiais',
      desc: 'Bobinas, isolantes, cola e filme: peso por unidade, custos e mínimos de estoque',
      total: materiais.count ?? 0,
    },
    {
      href: '/painel/cadastros/receitas',
      titulo: 'Receitas',
      desc: 'Composição por tipo (base + variantes de isolante) e mapa cor → bobina',
      total: receitas.count ?? 0,
    },
    {
      href: '/painel/cadastros/maquinas',
      titulo: 'Máquinas',
      desc: 'Perfiladeiras e linhas: tipos de telha, largura de bobina, capacidade m²/dia',
      total: maquinas.count ?? 0,
    },
    {
      href: '/painel/cadastros/clientes',
      titulo: 'Clientes',
      desc: 'Clientes com telefones e endereços de entrega (janela e condições de descarga)',
      total: clientes.count ?? 0,
    },
  ]

  return (
    <div>
      <PageHeader titulo="Cadastros" sub="A fundação do sistema: sem produto e receita não existe pedido, consumo nem peso de carga" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {secoes.map((s) => (
          <Link key={s.href} href={s.href}>
            <Card className="p-5 hover:border-verde/40 hover:shadow transition h-full">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="font-semibold">{s.titulo}</h2>
                <span className="text-2xl font-extrabold text-gray-900">{s.total}</span>
              </div>
              <p className="text-sm text-gray-500 mt-1">{s.desc}</p>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  )
}
