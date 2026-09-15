// UI kit do Toledo OS — Tailwind puro, identidade verde/grafite/dourado.
// Componentes SEM handlers próprios (funcionam em Server Components e <form action>).
// Vermelho é reservado a semântica (perigo/erro/SEM PINGADEIRA), nunca à marca.

import type { ReactNode } from 'react'

export function cls(...xs: (string | false | null | undefined)[]) {
  return xs.filter(Boolean).join(' ')
}

export function PageHeader({ titulo, sub, acoes }: { titulo: string; sub?: string; acoes?: ReactNode }) {
  return (
    // No celular empilha (título em cima, ações embaixo): lado a lado, a coluna
    // das ações espremia o título até "ORC-" / "10021". Do sm para cima, igual.
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-grafite">{titulo}</h1>
        <div className="mt-1 h-0.5 w-9 rounded-full bg-verde" />
        {sub && <p className="text-sm text-gray-500 mt-2">{sub}</p>}
      </div>
      {/* flex-wrap: com Voltar, Ligar, os dois impressos e o PDF, a fileira não
          cabe em tela estreita — quebra à direita em vez de empurrar a página. */}
      {acoes && <div className="flex flex-wrap items-center gap-2 sm:justify-end">{acoes}</div>}
    </div>
  )
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cls('bg-white rounded-xl border border-gray-200/80 shadow-sm', className)}>{children}</div>
}

const BADGE_VARIANTES = {
  cinza: 'bg-gray-100 text-gray-600',
  verde: 'bg-verde-claro text-verde-escuro',
  vermelho: 'bg-red-100 text-red-700',
  laranja: 'bg-orange-100 text-orange-700',
  amarelo: 'bg-amber-100 text-amber-700',
  azul: 'bg-blue-100 text-blue-700',
  roxo: 'bg-purple-100 text-purple-700',
  ouro: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-300',
} as const

export type BadgeVariante = keyof typeof BADGE_VARIANTES

export function Badge({ children, v = 'cinza', className }: { children: ReactNode; v?: BadgeVariante; className?: string }) {
  return (
    <span className={cls('inline-flex items-center rounded px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide', BADGE_VARIANTES[v], className)}>
      {children}
    </span>
  )
}

export function Btn({
  children,
  variante = 'primario',
  type = 'submit',
  className,
  ...rest
}: {
  children: ReactNode
  variante?: 'primario' | 'secundario' | 'perigo' | 'fantasma'
  type?: 'submit' | 'button' | 'reset'
  className?: string
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const v = {
    primario: 'bg-verde text-white hover:bg-verde-escuro shadow-sm',
    secundario: 'bg-grafite text-white hover:bg-grafite-800',
    perigo: 'bg-white text-red-700 border border-red-300 hover:bg-red-50',
    fantasma: 'bg-white text-gray-700 border border-gray-300 hover:bg-gray-50',
  }[variante]
  return (
    <button type={type} {...rest} className={cls('rounded-lg px-3.5 py-2 text-sm font-semibold transition disabled:opacity-50', v, className)}>
      {children}
    </button>
  )
}

/**
 * O `*` de campo obrigatório (Rodrigo, 15/09/2026: "colocar um * em campos
 * obrigatórios"). Grafite, não vermelho: vermelho é erro, e campo vazio ainda não
 * é erro. `aria-hidden` porque quem lê a tela ouve o `aria-required` do campo.
 */
export function Obrigatorio() {
  return (
    <span aria-hidden="true" className="ml-0.5 font-bold text-grafite">
      *
    </span>
  )
}

export function Label({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cls('block text-sm font-medium text-gray-700 mb-1', className)}>{children}</span>
}

const INPUT_CLS =
  'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-verde focus:border-verde bg-white disabled:bg-gray-50'

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cls(INPUT_CLS, props.className)} />
}

export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cls(INPUT_CLS, props.className)} />
}

export function Textarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cls(INPUT_CLS, 'min-h-24', props.className)} />
}

export function Tabela({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cls('overflow-x-auto rounded-xl border border-gray-200/80 bg-white', className)}>
      <table className="w-full text-sm">{children}</table>
    </div>
  )
}

export function Th({ children, className }: { children?: ReactNode; className?: string }) {
  return <th className={cls('text-left font-semibold text-gray-500 text-xs uppercase tracking-wide px-3 py-2.5 bg-gray-50/80 border-b border-gray-200', className)}>{children}</th>
}

export function Td({ children, className, colSpan }: { children?: ReactNode; className?: string; colSpan?: number }) {
  return (
    <td colSpan={colSpan} className={cls('px-3 py-2.5 border-b border-gray-100 align-top', className)}>
      {children}
    </td>
  )
}

export function Vazio({ msg }: { msg: string }) {
  return <div className="text-center text-sm text-gray-400 py-12">{msg}</div>
}

/** KPI do topo (Kanban/Dashboard) — barra de acento à esquerda + número tabular. */
export function Kpi({ titulo, valor, sub, v = 'cinza' }: { titulo: string; valor: string; sub?: string; v?: BadgeVariante }) {
  const acento = { cinza: 'bg-gray-300', verde: 'bg-verde', vermelho: 'bg-red-500', laranja: 'bg-orange-500', amarelo: 'bg-amber-400', azul: 'bg-blue-500', roxo: 'bg-purple-500', ouro: 'bg-ouro-escuro' }[v]
  const cor = { cinza: 'text-grafite', verde: 'text-verde-escuro', vermelho: 'text-red-700', laranja: 'text-orange-600', amarelo: 'text-amber-600', azul: 'text-blue-700', roxo: 'text-purple-700', ouro: 'text-amber-700' }[v]
  return (
    <Card className="relative overflow-hidden p-4 pl-5">
      <span className={cls('absolute left-0 top-0 h-full w-1', acento)} />
      <p className="text-[11px] font-bold uppercase leading-tight tracking-wide text-gray-500">{titulo}</p>
      {/* O valor ENCOLHE com a tela. Fixo em text-2xl, "R$ 5.832.863,75" não
          cabe num card de meia largura no celular — e como o Card é
          `overflow-hidden`, o número aparecia CORTADO, que é pior que pequeno:
          um valor truncado se lê como outro valor. */}
      <p className={cls('mt-1 break-words text-lg font-extrabold tnum sm:text-xl lg:text-2xl', cor)}>{valor}</p>
      {sub && <p className="mt-0.5 text-xs leading-tight text-gray-400 tnum">{sub}</p>}
    </Card>
  )
}
