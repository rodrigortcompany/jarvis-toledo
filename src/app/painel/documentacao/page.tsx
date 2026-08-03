// DOCUMENTAÇÃO — índice. Os .md do repositório, dentro do sistema.
//
// Existe para que a documentação seja consultada por quem opera, não só por quem
// programa: o mesmo arquivo que está no git é o que aparece aqui.

import Link from 'next/link'
import { Card, PageHeader } from '@/components/ui'
import { guardLeituraPedidos } from '@/app/painel/pedidos/shared'
import { SECOES, listarDocs } from '@/app/painel/documentacao/shared'

export default async function DocumentacaoPage() {
  await guardLeituraPedidos()

  const secoes = await Promise.all(
    SECOES.map(async (s) => ({ ...s, docs: await listarDocs(s.slug) })),
  )

  return (
    <>
      <PageHeader
        titulo="Documentação"
        sub="Como o sistema funciona, área por área — e o que ainda está em aberto"
      />

      <div className="space-y-6">
        {secoes.map((s) => (
          <Card key={s.slug} className="p-4">
            <h2 className="text-sm font-bold uppercase tracking-wide text-gray-500">{s.titulo}</h2>
            <p className="mt-0.5 text-sm text-gray-500">{s.sub}</p>
            {s.docs.length === 0 ? (
              <p className="mt-3 text-sm text-gray-400">Nenhum documento encontrado.</p>
            ) : (
              <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {s.docs.map((d) => (
                  <li key={d.arquivo}>
                    <Link
                      href={`/painel/documentacao/${s.slug}/${d.arquivo}`}
                      className="block rounded-lg border border-gray-200 px-3 py-2.5 text-sm font-medium text-grafite transition hover:border-verde/50 hover:bg-verde-claro/40"
                    >
                      {d.titulo}
                      <span className="mt-0.5 block text-[11px] font-normal text-gray-400">{d.arquivo}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        ))}
      </div>
    </>
  )
}
