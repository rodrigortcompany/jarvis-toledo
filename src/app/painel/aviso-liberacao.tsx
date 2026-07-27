// AVISO DE PEDIDOS PENDENTES DE LIBERAÇÃO — mapa mental 1.2, literal:
//   "* AVISO NO CANTO SUPERIOR DIREITO: PEDIDO XXXX PENDENTE DE LIBERAÇÃO"
//
// Kaique, na call: "eu acho legal porque daí pelo menos ninguém esqueceu ali,
// ninguém viu, e aí não dá pro cliente ficar nessa."
//
// Só aparece para quem PODE liberar: financeiro e admin (o Kaique e o Jefferson
// são admin). Server Component — a consulta roda no servidor e o papel é lido do
// perfil, não do cliente; nada de esconder no CSS.

import Link from 'next/link'
import { db } from '@/lib/data'
import type { Perfil } from '@/lib/supabase/server'

/** Papéis que liberam pedido (mapa mental: "financeiro, Kaique ou Jefferson"). */
function podeLiberar(papel: string): boolean {
  return papel === 'financeiro' || papel === 'admin'
}

export default async function AvisoLiberacao({ perfil }: { perfil: Perfil }) {
  if (!podeLiberar(perfil.papel)) return null

  // Pendentes = venda fechada (tem pedido) e ainda sem liberação do financeiro.
  const { data } = await db()
    .from('toledo_pedidos')
    .select('id, numero, valor_total, status_pagamento')
    .is('liberado_em', null)
    .order('criado_em', { ascending: true })
    .limit(20)

  const pendentes = (data ?? []) as { id: string; numero: number; valor_total: number | string; status_pagamento: string }[]
  if (pendentes.length === 0) return null

  const primeiro = pendentes[0]
  const resto = pendentes.length - 1

  return (
    <div className="pointer-events-none fixed right-3 top-3 z-50 flex justify-end lg:right-6 lg:top-4">
      <Link
        href="/painel/pedidos?liberacao=pendente"
        className="pointer-events-auto flex max-w-[min(92vw,26rem)] items-center gap-2.5 rounded-xl border border-amber-400 bg-amber-50 px-3.5 py-2 text-left shadow-lg ring-1 ring-amber-200 transition hover:bg-amber-100"
      >
        <span className="text-lg leading-none" aria-hidden>
          ⏳
        </span>
        <span className="min-w-0">
          <span className="block text-[11px] font-bold uppercase tracking-wide text-amber-700">
            {pendentes.length === 1 ? 'Pendente de liberação' : `${pendentes.length} pendentes de liberação`}
          </span>
          <span className="block truncate text-sm font-bold text-amber-900">
            PEDIDO {primeiro.numero}
            {resto > 0 && <span className="font-semibold"> e mais {resto}</span>}
          </span>
        </span>
      </Link>
    </div>
  )
}
