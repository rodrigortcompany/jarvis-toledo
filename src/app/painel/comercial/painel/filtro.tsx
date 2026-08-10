// Filtro de período do Painel Comercial. Server Component: os atalhos são
// LINKS, não estado de client — a URL vira o recorte, e o Kaique manda o link
// pronto para o Thiago.

import Link from 'next/link'
import { cls } from '@/components/ui'

const BASE = '/painel/comercial/painel'

export function FiltroPeriodo({ de, ate, hoje }: { de: string; ate: string; hoje: string }) {
  const dia = (iso: string, n: number) =>
    new Date(Date.parse(`${iso}T12:00:00-03:00`) + n * 86_400_000).toLocaleDateString('en-CA', {
      timeZone: 'America/Sao_Paulo',
    })
  const mes = (offset: number) => {
    const [a, m] = hoje.split('-').map(Number)
    const ini = new Date(Date.UTC(a, m - 1 + offset, 1))
    const fim = new Date(Date.UTC(a, m + offset, 0))
    return { de: ini.toISOString().slice(0, 10), ate: fim.toISOString().slice(0, 10) }
  }

  const atalhos = [
    { rotulo: '30 dias', de: dia(hoje, -30), ate: hoje },
    { rotulo: 'Mês atual', ...mes(0) },
    { rotulo: 'Mês passado', ...mes(-1) },
    { rotulo: '90 dias', de: dia(hoje, -90), ate: hoje },
  ]

  return (
    <div className="mb-5 flex flex-wrap items-center gap-2">
      {atalhos.map((a) => {
        const ativo = a.de === de && a.ate === ate
        return (
          <Link
            key={a.rotulo}
            href={`${BASE}?de=${a.de}&ate=${a.ate}`}
            className={cls(
              'rounded-lg border px-3 py-1.5 text-sm font-semibold transition',
              ativo ? 'border-verde bg-verde/10 text-verde-escuro' : 'border-gray-200 bg-white text-gray-600 hover:border-verde/40',
            )}
          >
            {a.rotulo}
          </Link>
        )
      })}
      <form action={BASE} className="ml-auto flex items-center gap-2">
        <input type="date" name="de" defaultValue={de} className="rounded-lg border border-gray-300 px-2 py-1.5 text-sm" />
        <span className="text-xs text-gray-400">até</span>
        <input type="date" name="ate" defaultValue={ate} className="rounded-lg border border-gray-300 px-2 py-1.5 text-sm" />
        <button type="submit" className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-semibold text-gray-700 hover:bg-gray-50">
          Aplicar
        </button>
      </form>
    </div>
  )
}
