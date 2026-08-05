/**
 * BARRA DE PÁGINAS — Server Component (só links, sem estado).
 *
 * Rodrigo (04/08/2026): "orçamento são mais de 2 mil por mês."
 *
 * Links de verdade, e não botões com JavaScript: cada página tem endereço
 * próprio, o botão voltar do navegador funciona, e dá para mandar o link da
 * página 7 para alguém.
 */

import Link from 'next/link'
import { hrefPagina, janelaDePaginas, type Paginacao } from '@/domain/paginacao'

export function BarraPaginacao({
  p,
  base,
  filtros,
  termo,
}: {
  p: Paginacao
  /** Rota da lista, ex.: `/painel/orcamentos`. */
  base: string
  /** Query string atual — vai inteira para cada link, senão o filtro se perde. */
  filtros: Record<string, string | undefined | null>
  /** Como se chama o que está sendo contado: "orçamentos", "pedidos". */
  termo: string
}) {
  if (p.total === 0) return null

  const paginas = janelaDePaginas(p.pagina, p.totalPaginas)
  const btn = 'inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-sm font-semibold transition'

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
      {/* O TOTAL fica à vista. Antes o rodapé dizia "200 orçamentos" e aquilo
          parecia o total do mês — com 2 mil por mês, era um décimo lido como
          tudo. */}
      <p className="text-xs text-gray-500">
        {p.primeiro}–{p.ultimo} de <strong className="text-gray-700">{p.total.toLocaleString('pt-BR')}</strong> {termo}
      </p>

      {p.totalPaginas > 1 && (
        <nav className="flex items-center gap-1" aria-label="Páginas">
          <Link
            href={hrefPagina(base, filtros, p.pagina - 1)}
            aria-disabled={!p.temAnterior}
            // `pointer-events-none` no desabilitado: sem isso o link continua
            // clicável e leva para uma página que não existe.
            className={`${btn} ${p.temAnterior ? 'text-gray-600 hover:bg-gray-100' : 'pointer-events-none text-gray-300'}`}
          >
            ‹
          </Link>

          {paginas.map((n, i) =>
            n === null ? (
              <span key={`gap-${i}`} className="px-1 text-sm text-gray-400" aria-hidden>
                …
              </span>
            ) : (
              <Link
                key={n}
                href={hrefPagina(base, filtros, n)}
                aria-current={n === p.pagina ? 'page' : undefined}
                className={`${btn} ${n === p.pagina ? 'bg-verde text-white' : 'text-gray-600 hover:bg-gray-100'}`}
              >
                {n}
              </Link>
            ),
          )}

          <Link
            href={hrefPagina(base, filtros, p.pagina + 1)}
            aria-disabled={!p.temProxima}
            className={`${btn} ${p.temProxima ? 'text-gray-600 hover:bg-gray-100' : 'pointer-events-none text-gray-300'}`}
          >
            ›
          </Link>
        </nav>
      )}
    </div>
  )
}
