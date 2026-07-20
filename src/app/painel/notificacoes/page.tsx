// Notificações ao cliente — Visão Geral (admin-only). Server Component: mostra o
// estado do canal (uazapi) e a régua dos 6 eventos, casando cada evento do domínio
// com o template do banco. Ligar/desligar aviso e editar mensagem inline.

import Link from 'next/link'
import { db } from '@/lib/data'
import { Badge, Btn, Card, PageHeader, cls } from '@/components/ui'
import { EVENTOS } from '@/domain/notificacao'
import { guardNotif } from '@/app/painel/notificacoes/shared'
import { alternarTemplateAtivo } from '@/app/painel/notificacoes/actions'
import type { ConfigRow, TemplateRow } from '@/app/painel/notificacoes/tipos'

export default async function NotificacoesPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; erro?: string }>
}) {
  await guardNotif()
  const sp = await searchParams

  const [{ data: configData }, { data: templatesData, error }] = await Promise.all([
    db().from('toledo_notif_config').select('base_url, instancia, token, numero_remetente, ativo').eq('id', 1).maybeSingle(),
    db().from('toledo_notif_templates').select('id, evento, nome, ativo, corpo, midia, offset_dias'),
  ])
  if (error) throw new Error(`Erro ao carregar as notificações: ${error.message}`)

  const config = (configData ?? null) as ConfigRow | null
  const templates = (templatesData ?? []) as unknown as TemplateRow[]
  const porEvento = new Map(templates.map((t) => [t.evento, t]))

  const canalAtivo = !!config?.ativo

  return (
    <div>
      <PageHeader
        titulo="Notificações ao cliente"
        sub="Avisos automáticos por WhatsApp conforme o status do pedido"
        acoes={
          <Link
            href="/painel/notificacoes/log"
            className="inline-block rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 shadow-sm transition hover:bg-gray-50"
          >
            Histórico de envios
          </Link>
        }
      />

      {sp.erro && (
        <Card className="mb-4 border-red-300 bg-red-50 p-3 text-sm text-red-800">{sp.erro}</Card>
      )}
      {sp.ok && (
        <Card className="mb-4 border-verde/40 bg-verde-claro p-3 text-sm text-verde-escuro">{sp.ok}</Card>
      )}

      {/* Banner do canal */}
      {canalAtivo ? (
        <Card className="mb-6 border-verde/40 bg-verde-claro p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Badge v="verde">Canal ativo</Badge>
                <span className="text-sm font-semibold text-verde-escuro">WhatsApp conectado</span>
              </div>
              <p className="mt-1 text-sm text-verde-escuro/80">
                Os avisos ativados abaixo são enviados automaticamente.
                {config?.numero_remetente && (
                  <>
                    {' '}Remetente: <b>{config.numero_remetente}</b>
                  </>
                )}
              </p>
            </div>
            <Link
              href="/painel/notificacoes/canal"
              className="inline-block shrink-0 rounded-lg border border-verde/40 bg-white px-3.5 py-2 text-sm font-semibold text-verde-escuro shadow-sm transition hover:bg-verde-claro"
            >
              Configurar canal / testar
            </Link>
          </div>
        </Card>
      ) : (
        <Card className="mb-6 border-amber-300 bg-amber-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Badge v="amarelo">Canal não configurado</Badge>
              </div>
              <p className="mt-1 text-sm text-amber-800">
                Enquanto o canal do WhatsApp não estiver ativo, <b>nenhum aviso é enviado</b> ao cliente.
                {config?.numero_remetente && (
                  <>
                    {' '}Remetente cadastrado: <b>{config.numero_remetente}</b>.
                  </>
                )}
              </p>
            </div>
            <Link
              href="/painel/notificacoes/canal"
              className="inline-block shrink-0 rounded-lg bg-verde px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-verde-escuro"
            >
              Configurar canal / testar
            </Link>
          </div>
        </Card>
      )}

      {/* Régua de eventos */}
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-bold uppercase tracking-wide text-gray-500">Régua de avisos</h2>
        <span className="text-xs text-gray-400">{EVENTOS.length} eventos</span>
      </div>

      <div className="space-y-3">
        {EVENTOS.map((ev) => {
          const tpl = porEvento.get(ev.valor)
          const ativo = !!tpl?.ativo
          const anexos = tpl?.midia?.length ?? 0
          const ehF3 = ev.fase === 'F3'
          const semTemplate = !tpl

          return (
            <Card key={ev.valor} className={cls('p-4', (ehF3 || !ativo) && 'opacity-95')}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                {/* Info do evento */}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-grafite">{ev.rotulo}</span>
                    {ev.fase === 'ATIVO' ? (
                      <Badge v="verde">Dispara hoje</Badge>
                    ) : (
                      <Badge v="cinza">Fase 3</Badge>
                    )}
                    {ativo ? (
                      <Badge v="azul">Ligado</Badge>
                    ) : (
                      <Badge v="cinza">Desligado</Badge>
                    )}
                    {anexos > 0 && (
                      <Badge v="roxo">
                        {anexos} {anexos === 1 ? 'anexo' : 'anexos'}
                      </Badge>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-gray-600">{ev.descricao}</p>
                  <p className="mt-1 text-xs text-gray-400">{ev.gatilho}</p>
                </div>

                {/* Ações */}
                <div className="flex shrink-0 items-center gap-2">
                  {!semTemplate && (
                    <form action={alternarTemplateAtivo} className="inline-block">
                      <input type="hidden" name="evento" value={ev.valor} />
                      <input type="hidden" name="ativar" value={String(!ativo)} />
                      {ativo ? (
                        <Btn variante="fantasma" className="px-3 py-1.5 text-xs">
                          Desligar
                        </Btn>
                      ) : (
                        <Btn variante="primario" className="px-3 py-1.5 text-xs">
                          Ligar
                        </Btn>
                      )}
                    </form>
                  )}
                  <Link
                    href={`/painel/notificacoes/templates/${ev.valor}`}
                    className="inline-block rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 transition hover:bg-gray-50"
                  >
                    Editar mensagem
                  </Link>
                </div>
              </div>
            </Card>
          )
        })}
      </div>

      <p className="mt-4 text-xs text-gray-400">
        Os eventos marcados como <b>Fase 3</b> (carregamento, saiu para entrega, se prepare para receber,
        entregue e pós-entrega D+7) já ficam prontos e podem ser escritos e ligados agora, mas só disparam
        quando o módulo de <b>Logística (Fase 3)</b> existir. Por enquanto, apenas <b>Entrou em produção</b>{' '}
        dispara automaticamente.
      </p>
    </div>
  )
}
