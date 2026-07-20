// Editor de template de notificação (admin-only). Server Component: carrega o
// aviso (toledo_notif_templates por evento) e a EventoInfo do catálogo, edita o
// corpo + anexos via <form action={serverAction}>. guardNotif() no topo.

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { db } from '@/lib/data'
import { Badge, Btn, Card, Label, PageHeader, Textarea, Vazio } from '@/components/ui'
import { guardNotif } from '@/app/painel/notificacoes/shared'
import { salvarTemplate, removerMidia } from '@/app/painel/notificacoes/actions'
import type { TemplateRow } from '@/app/painel/notificacoes/tipos'
import { eventoInfo, eventoValido, VARIAVEIS, type MidiaAnexo } from '@/domain/notificacao'

const ROTULO_MIDIA: Record<MidiaAnexo['tipo'], string> = {
  imagem: 'Imagem',
  documento: 'Documento',
  video: 'Vídeo',
}

export default async function EditorTemplatePage({
  params,
  searchParams,
}: {
  params: Promise<{ evento: string }>
  searchParams: Promise<{ ok?: string; erro?: string }>
}) {
  await guardNotif()
  const { evento } = await params
  const sp = await searchParams

  if (!eventoValido(evento)) notFound()
  const info = eventoInfo(evento)
  if (!info) notFound()

  const { data, error } = await db()
    .from('toledo_notif_templates')
    .select('id, evento, nome, ativo, corpo, midia, offset_dias')
    .eq('evento', evento)
    .maybeSingle()
  if (error) throw new Error(`Erro ao carregar o template: ${error.message}`)
  if (!data) notFound()

  const template = {
    ...data,
    midia: Array.isArray(data.midia) ? (data.midia as MidiaAnexo[]) : [],
  } as unknown as TemplateRow

  return (
    <div>
      <PageHeader
        titulo={info.rotulo}
        sub={info.descricao}
        acoes={
          <Link
            href="/painel/notificacoes"
            className="inline-block rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
          >
            ← Voltar
          </Link>
        }
      />

      {sp.erro && (
        <Card className="mb-4 border-red-300 bg-red-50 p-3 text-sm text-red-800">{sp.erro}</Card>
      )}
      {sp.ok && (
        <Card className="mb-4 border-verde/40 bg-verde-claro p-3 text-sm text-verde-escuro">{sp.ok}</Card>
      )}

      {/* Ficha do evento: fase + gatilho */}
      <div className="mb-6 flex flex-wrap items-center gap-2 text-sm text-gray-600">
        {info.fase === 'ATIVO' ? (
          <Badge v="verde">Ativo hoje</Badge>
        ) : (
          <Badge v="amarelo">Fase 3</Badge>
        )}
        <span className="text-gray-300">•</span>
        <span>
          <b className="font-semibold text-grafite">Gatilho:</b> {info.gatilho}
        </span>
      </div>

      {info.fase === 'F3' && (
        <Card className="mb-6 border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
          Este aviso só é disparado quando a logística (Fase 3) existir. Você já pode configurar a mensagem
          e os anexos agora — o envio automático começa assim que a etapa correspondente entrar no ar.
        </Card>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Coluna principal: editor da mensagem */}
        <div className="lg:col-span-2">
          <Card className="p-5">
            <form action={salvarTemplate} className="grid gap-4">
              <input type="hidden" name="evento" value={evento} />

              <label className="block">
                <Label>Mensagem enviada ao cliente</Label>
                <Textarea
                  name="corpo"
                  defaultValue={template.corpo}
                  className="min-h-52 font-mono"
                  placeholder="Olá {cliente}, seu pedido {pedido} entrou em produção…"
                />
                <p className="mt-1 text-xs text-gray-500">
                  Use as variáveis ao lado entre chaves — o sistema troca por dados reais na hora do envio.
                </p>
              </label>

              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  name="ativo"
                  defaultChecked={template.ativo}
                  className="h-4 w-4 rounded border-gray-300 text-verde focus:ring-verde"
                />
                <span className="text-sm text-gray-700">Aviso ativo (dispara automaticamente no gatilho)</span>
              </label>

              <label className="block">
                <Label>Anexar imagem, PDF ou vídeo</Label>
                <input
                  type="file"
                  name="arquivos"
                  multiple
                  accept="image/*,application/pdf,video/*"
                  className="block w-full text-sm text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-grafite file:px-3.5 file:py-2 file:text-sm file:font-semibold file:text-white hover:file:bg-grafite-800"
                />
                <p className="mt-1 text-xs text-gray-500">
                  Os arquivos escolhidos são anexados à mensagem ao salvar. Pode selecionar mais de um.
                </p>
              </label>

              <div className="flex justify-end">
                <Btn>Salvar mensagem</Btn>
              </div>
            </form>
          </Card>

          {/* Anexos atuais */}
          <Card className="mt-6 p-5">
            <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-gray-500">Anexos atuais</h2>
            {template.midia.length === 0 ? (
              <Vazio msg="Nenhum anexo. A mensagem é enviada só como texto." />
            ) : (
              <ul className="divide-y divide-gray-100">
                {template.midia.map((m) => (
                  <li key={m.url} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium text-grafite">{m.nome}</span>
                        <Badge v="cinza">{ROTULO_MIDIA[m.tipo]}</Badge>
                      </div>
                      <a
                        href={m.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-medium text-verde-escuro underline hover:text-verde"
                      >
                        ver
                      </a>
                    </div>
                    <form action={removerMidia} className="shrink-0">
                      <input type="hidden" name="evento" value={evento} />
                      <input type="hidden" name="url" value={m.url} />
                      <Btn variante="perigo" className="px-3 py-1.5 text-xs">
                        Remover
                      </Btn>
                    </form>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        {/* Coluna lateral: variáveis disponíveis */}
        <div>
          <Card className="p-5">
            <h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-gray-500">Variáveis</h2>
            <p className="mb-4 text-xs text-gray-500">
              Escreva a chave na mensagem — o sistema substitui pelos dados reais do pedido no envio.
            </p>
            <ul className="space-y-2">
              {VARIAVEIS.map((v) => (
                <li key={v.chave}>
                  <code className="rounded bg-gray-100 px-1.5 py-0.5 text-xs font-semibold text-grafite">
                    {v.chave}
                  </code>
                  <span className="ml-2 text-xs text-gray-500">{v.desc}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  )
}
