// DOCUMENTAÇÃO — leitura de um documento.
//
// O HTML vem de `markdownParaHtml`, que ESCAPA a entrada antes de qualquer
// marcação. `dangerouslySetInnerHTML` aqui é seguro por causa disso — e só por
// causa disso: o conteúdo vem de arquivo do próprio repositório, e ainda assim
// não confiamos nele.

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Card, PageHeader } from '@/components/ui'
import { markdownParaHtml, tituloDoMarkdown } from '@/domain/markdown'
import { guardLeituraPedidos } from '@/app/painel/pedidos/shared'
import { SECOES, lerDoc, listarDocs } from '@/app/painel/documentacao/shared'

export default async function DocPage({ params }: { params: Promise<{ secao: string; arquivo: string }> }) {
  await guardLeituraPedidos()
  const { secao, arquivo } = await params

  const md = await lerDoc(secao, decodeURIComponent(arquivo))
  if (md == null) notFound()

  const meta = SECOES.find((s) => s.slug === secao)
  const titulo = tituloDoMarkdown(md, arquivo)
  const html = markdownParaHtml(md)
  const irmaos = await listarDocs(secao)

  return (
    <>
      <PageHeader
        titulo={titulo}
        sub={meta?.titulo}
        acoes={
          <Link
            href="/painel/documentacao"
            className="inline-flex items-center rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
          >
            ← Documentação
          </Link>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
        {/* Navegação da seção — ler um documento normalmente puxa o próximo */}
        <nav className="hidden lg:block">
          <ul className="space-y-1">
            {irmaos.map((d) => {
              const atual = d.arquivo === decodeURIComponent(arquivo)
              return (
                <li key={d.arquivo}>
                  <Link
                    href={`/painel/documentacao/${secao}/${d.arquivo}`}
                    className={`block rounded-md px-2.5 py-1.5 text-sm transition ${
                      atual ? 'bg-verde-claro font-bold text-verde-escuro' : 'text-gray-600 hover:bg-gray-100'
                    }`}
                  >
                    {d.titulo}
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>

        <Card className="p-5 lg:p-7">
          <article className="doc-md" dangerouslySetInnerHTML={{ __html: html }} />
        </Card>
      </div>
    </>
  )
}
