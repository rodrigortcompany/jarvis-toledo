// Módulo CADASTROS — componentes visuais compartilhados (Server Components).

import Link from 'next/link'
import type { ReactNode } from 'react'
import { cls } from '@/components/ui'
import { AvisoDeRota } from '@/components/aviso'

const ABAS = [
  { slug: 'produtos', href: '/painel/cadastros/produtos', titulo: 'Produtos' },
  { slug: 'materiais', href: '/painel/cadastros/materiais', titulo: 'Materiais' },
  { slug: 'receitas', href: '/painel/cadastros/receitas', titulo: 'Receitas' },
  { slug: 'maquinas', href: '/painel/cadastros/maquinas', titulo: 'Máquinas' },
  // O preço deixou de ser tabela e virou conta: custo do insumo × margem
  // (Rodrigo, 07/08/2026 — "esqueça a planilha"). Estas duas abas vêm antes da
  // tabela de preços de propósito: é aqui que se mexe agora.
  { slug: 'insumos', href: '/painel/cadastros/insumos', titulo: 'Insumos & custos' },
  { slug: 'margens', href: '/painel/cadastros/margens', titulo: 'Margens' },
  { slug: 'precos', href: '/painel/cadastros/precos', titulo: 'Tabela de preços' },
  // Pintura eletrostática tem preço PRÓPRIO, por metro e por face — não cabia
  // na tabela de preços do produto (Rodrigo, 04/08/2026).
  { slug: 'pinturas', href: '/painel/cadastros/pinturas', titulo: 'Pintura eletrostática' },
  { slug: 'clientes', href: '/painel/cadastros/clientes', titulo: 'Clientes' },
  // O texto de forma de pagamento, prazo e frete que sai em TODA proposta.
  // Era literal no código do impresso — mudar exigia deploy (Rodrigo, 05/08/2026).
  { slug: 'condicoes', href: '/painel/cadastros/condicoes', titulo: 'Condições do orçamento' },
] as const

export type AbaCadastros = (typeof ABAS)[number]['slug']

export function CadastrosTabs({ ativa }: { ativa: AbaCadastros }) {
  return (
    <div className="flex items-center gap-1 mb-6 border-b border-gray-200 overflow-x-auto">
      {ABAS.map((a) => (
        <Link
          key={a.slug}
          href={a.href}
          className={cls(
            'px-3.5 py-2 text-sm font-semibold whitespace-nowrap border-b-2 -mb-px transition',
            a.slug === ativa ? 'border-verde text-verde' : 'border-transparent text-gray-500 hover:text-gray-800',
          )}
        >
          {a.titulo}
        </Link>
      ))}
    </div>
  )
}

/**
 * Mensagens de erro/sucesso vindas por query string (?erro= / ?ok=).
 *
 * Pop-up flutuante (Rodrigo, 04/08: "esses erros tem que vir em pop-up leve").
 * O componente interno é client, mas a assinatura não mudou — as ~15 páginas de
 * cadastro que chamam `<Banner>` continuam sendo Server Components.
 */
export function Banner({ erro, ok }: { erro?: string; ok?: string }) {
  return <AvisoDeRota erro={erro} ok={ok} />
}

/** Alerta amarelo (validação não bloqueante). */
export function Alerta({ children }: { children: ReactNode }) {
  return <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-sm px-4 py-3">{children}</div>
}

/** Box de ajuda azul — texto que o cliente já conhece do sistema original. */
export function BoxAjuda({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-blue-200 bg-blue-50 text-blue-900 text-sm px-4 py-3 leading-relaxed">{children}</div>
}

/** Link com cara de botão (para "+ Novo" etc. sem virar Client Component). */
export function LinkBtn({
  href,
  children,
  variante = 'primario',
  className,
}: {
  href: string
  children: ReactNode
  variante?: 'primario' | 'fantasma'
  className?: string
}) {
  const v = {
    primario: 'bg-verde text-white hover:bg-verde-escuro',
    fantasma: 'bg-white text-gray-700 border border-gray-300 hover:bg-gray-50',
  }[variante]
  return (
    <Link href={href} className={cls('inline-block rounded-lg px-3.5 py-2 text-sm font-semibold transition', v, className)}>
      {children}
    </Link>
  )
}
