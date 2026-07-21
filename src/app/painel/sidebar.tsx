'use client'

// Sidebar premium do Toledo OS — menu lateral verde escuro em degradê, por SETOR,
// com cascata (accordion) e item ativo destacado (pílula). No mobile vira drawer.
// Recebe os setores JÁ filtrados por papel (o layout server faz o filtro). Só usa
// pathname (client) + estado local de aberto/fechado — nada de dado sensível aqui.

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cls } from '@/components/ui'
import { VERSAO } from '@/lib/versao'
import { type SetorNav } from './nav'

function Icone({ d, className }: { d: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cls('h-[18px] w-[18px] shrink-0', className)}
    >
      <path d={d} />
    </svg>
  )
}

/** href "mais específico" que casa com o pathname (evita 2 itens ativos). */
function acharAtivo(setores: SetorNav[], pathname: string): string {
  let melhor = ''
  for (const s of setores) {
    for (const i of s.itens) {
      const casa = i.href === '/painel' ? pathname === '/painel' : pathname === i.href || pathname.startsWith(i.href + '/')
      if (casa && i.href.length > melhor.length) melhor = i.href
    }
  }
  return melhor
}

function Conteudo({
  setores,
  ativo,
  nome,
  papel,
  aberto,
  toggle,
  onNavegar,
}: {
  setores: SetorNav[]
  ativo: string
  nome: string
  papel: string
  aberto: Record<string, boolean>
  toggle: (k: string) => void
  onNavegar: () => void
}) {
  return (
    <div className="flex h-full flex-col">
      {/* Marca */}
      <div className="flex items-center gap-2 px-4 py-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/toledo-logo-branca.png" alt="Toledo Metais" className="h-7 w-auto" />
        <span className="rounded bg-ouro px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-grafite">OS</span>
      </div>

      {/* Navegação */}
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-4">
        {setores.map((s) => {
          const temAtivo = s.itens.some((i) => i.href === ativo)
          const soItem = s.itens.length === 1
          const expandido = soItem ? true : aberto[s.key] ?? temAtivo

          // Setor com um item só (ex.: Início) = link direto, sem cascata.
          if (soItem) {
            const i = s.itens[0]
            const on = i.href === ativo
            return (
              <Link
                key={s.key}
                href={i.href}
                onClick={onNavegar}
                className={cls(
                  'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition',
                  on ? 'bg-white/12 font-semibold text-white' : 'text-white/70 hover:bg-white/5 hover:text-white',
                )}
              >
                <Icone d={s.icon} className={on ? 'text-verde-claro' : 'text-white/60'} />
                {s.label}
              </Link>
            )
          }

          return (
            <div key={s.key}>
              <button
                type="button"
                onClick={() => toggle(s.key)}
                aria-expanded={expandido}
                className={cls(
                  'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition',
                  temAtivo ? 'text-white' : 'text-white/75 hover:bg-white/5 hover:text-white',
                )}
              >
                <Icone d={s.icon} className={temAtivo ? 'text-verde-claro' : 'text-white/60'} />
                <span className="font-semibold">{s.label}</span>
                <Icone
                  d="M6 9l6 6 6-6"
                  className={cls('ml-auto h-4 w-4 text-white/50 transition-transform', expandido && 'rotate-180')}
                />
              </button>

              {expandido && (
                <div className="mt-0.5 ml-[22px] space-y-0.5 border-l border-white/10 pl-2.5">
                  {s.itens.map((i) => {
                    const on = i.href === ativo
                    return (
                      <Link
                        key={i.href}
                        href={i.href}
                        onClick={onNavegar}
                        aria-current={on ? 'page' : undefined}
                        className={cls(
                          'flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-[13px] transition',
                          on
                            ? 'bg-verde/90 font-semibold text-white shadow-sm ring-1 ring-inset ring-white/10'
                            : 'text-white/65 hover:bg-white/5 hover:text-white',
                        )}
                      >
                        <Icone d={i.icon} className={cls('h-4 w-4', on ? 'text-white' : 'text-white/50')} />
                        {i.label}
                      </Link>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </nav>

      {/* Rodapé: usuário + sair */}
      <div className="border-t border-white/10 p-3">
        <div className="mb-2 px-1 text-sm">
          <div className="truncate font-semibold text-white">{nome.split(' ')[0]}</div>
          <div className="text-[11px] font-semibold uppercase tracking-wide text-ouro/80">{papel}</div>
        </div>
        <form action="/api/auth/sair" method="post">
          <button className="w-full rounded-lg border border-white/15 px-3 py-1.5 text-sm text-white/80 transition hover:bg-white/10">
            Sair
          </button>
        </form>
        <p className="mt-2 text-center text-[10px] font-medium tracking-wide text-white/30">Toledo OS {VERSAO}</p>
      </div>
    </div>
  )
}

const GRAD = 'bg-gradient-to-b from-[#0e3a20] via-[#124a2a] to-[#0b2a18]'

export function Sidebar({ setores, nome, papel }: { setores: SetorNav[]; nome: string; papel: string }) {
  const pathname = usePathname()
  const ativo = useMemo(() => acharAtivo(setores, pathname), [setores, pathname])
  const [aberto, setAberto] = useState<Record<string, boolean>>({})
  const [mobile, setMobile] = useState(false)
  const toggle = (k: string) => setAberto((a) => ({ ...a, [k]: !(a[k] ?? false) }))

  return (
    <>
      {/* Desktop */}
      <aside className={cls('hidden w-64 shrink-0 border-r border-white/10 text-white lg:sticky lg:top-0 lg:flex lg:h-screen', GRAD)}>
        <Conteudo setores={setores} ativo={ativo} nome={nome} papel={papel} aberto={aberto} toggle={toggle} onNavegar={() => {}} />
      </aside>

      {/* Barra mobile (fixa no topo — some no desktop) */}
      <div className={cls('fixed inset-x-0 top-0 z-30 flex items-center gap-3 px-4 py-2.5 text-white shadow-md lg:hidden', GRAD)}>
        <button
          type="button"
          onClick={() => setMobile(true)}
          aria-label="Abrir menu"
          className="rounded-md p-1.5 hover:bg-white/10"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-6 w-6">
            <path d="M3 6h18M3 12h18M3 18h18" />
          </svg>
        </button>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/toledo-logo-branca.png" alt="Toledo Metais" className="h-6 w-auto" />
        <span className="rounded bg-ouro px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-grafite">OS</span>
      </div>

      {/* Drawer mobile */}
      {mobile && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMobile(false)} />
          <div className={cls('absolute inset-y-0 left-0 w-72 max-w-[85%] text-white shadow-xl', GRAD)}>
            <Conteudo
              setores={setores}
              ativo={ativo}
              nome={nome}
              papel={papel}
              aberto={aberto}
              toggle={toggle}
              onNavegar={() => setMobile(false)}
            />
          </div>
        </div>
      )}
    </>
  )
}
