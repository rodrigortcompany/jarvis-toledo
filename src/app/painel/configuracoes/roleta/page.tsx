// CONFIGURAÇÕES › ROLETA DO WHATSAPP — quem recebe o lead do número central. SÓ ADMIN.
//
// Rodrigo, 14/09/2026: "Integração de WhatsApp para roleta ... Vamos precisar ter a
// MESMA ROLETA, porém, o CRM será dentro do sistema deles". As regras estão em
// `domain/roleta-whatsapp`; esta tela liga, desliga, escolhe quem entra e mostra
// o que a roleta decidiu em cada mensagem — é por ela que o modo teste é conferido.

import Link from 'next/link'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { db, exigirPapel } from '@/lib/data'
import { Badge, Card, Input, Label, PageHeader, Textarea, type BadgeVariante } from '@/components/ui'
import { BtnSubmit } from '@/components/btn-submit'
import { AvisoDeRota } from '@/components/aviso'
import { mascarar } from '@/lib/integracoes'
import { MODOS_ROLETA, proximaDaRoleta, type ModoRoleta } from '@/domain/roleta-whatsapp'
import { gerarSegredoWebhook, salvarConexaoUazapi, salvarModoRoleta, salvarNumerosIgnorados, salvarParticipantesRoleta } from './actions'

export const dynamic = 'force-dynamic'

const DECISAO: Record<string, { rotulo: string; v: BadgeVariante }> = {
  ROLETA: { rotulo: 'Roleta', v: 'verde' },
  MESMA_VENDEDORA: { rotulo: 'Mesma vendedora', v: 'azul' },
  SEM_DONA: { rotulo: 'Sem dona', v: 'amarelo' },
  IGNORADO: { rotulo: 'Ignorado', v: 'cinza' },
  ERRO: { rotulo: 'Erro', v: 'vermelho' },
  PROCESSANDO: { rotulo: 'Processando', v: 'cinza' },
}

const MODO_BADGE: Record<ModoRoleta, BadgeVariante> = { DESLIGADA: 'cinza', TESTE: 'amarelo', LIGADA: 'verde' }

const quando = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

function telefoneBonito(t: string): string {
  if (t.length === 11) return `(${t.slice(0, 2)}) ${t.slice(2, 7)}-${t.slice(7)}`
  if (t.length === 10) return `(${t.slice(0, 2)}) ${t.slice(2, 6)}-${t.slice(6)}`
  return t
}

interface Evento {
  id: string
  recebido_em: string
  telefone: string
  nome: string | null
  origem: 'ANUNCIO' | 'ORGANICO'
  decisao: string
  motivo: string
  modo: 'TESTE' | 'LIGADA'
  vendedor_id: string | null
  negocio_id: string | null
}

export default async function RoletaWhatsappPage({ searchParams }: { searchParams: Promise<{ ok?: string; erro?: string }> }) {
  try {
    await exigirPapel('admin')
  } catch {
    redirect('/sem-acesso')
  }
  const sp = await searchParams

  const [{ data: cfg }, { data: vendData }, { data: evData }] = await Promise.all([
    db()
      .from('toledo_roleta_whatsapp')
      .select('modo, participantes, ultima_vendedora_id, numeros_ignorados, webhook_segredo, uazapi_url, uazapi_token, numero_central, atualizado_em')
      .eq('id', 1)
      .maybeSingle(),
    db().from('toledo_profiles').select('user_id, nome').eq('papel', 'vendedor').eq('ativo', true).order('nome'),
    db()
      .from('toledo_roleta_eventos')
      .select('id, recebido_em, telefone, nome, origem, decisao, motivo, modo, vendedor_id, negocio_id')
      .order('recebido_em', { ascending: false })
      .limit(40),
  ])

  const vendedoras = (vendData ?? []) as { user_id: string; nome: string }[]
  const nomeDe = new Map(vendedoras.map((v) => [v.user_id, v.nome]))
  const modo = ((cfg?.modo as ModoRoleta | undefined) ?? 'DESLIGADA') as ModoRoleta
  const participantes = new Set((cfg?.participantes as string[] | null) ?? [])
  const fila = vendedoras.map((v) => v.user_id).filter((id) => participantes.has(id))
  const proxima = proximaDaRoleta(fila, (cfg?.ultima_vendedora_id as string | null) ?? null)
  const segredo = (cfg?.webhook_segredo as string | null) ?? null
  const tokenSalvo = mascarar(cfg?.uazapi_token as string | null)
  const eventos = (evData ?? []) as Evento[]

  const host = (await headers()).get('host') ?? 'toledo.rtcompany.com.br'
  const urlWebhook = segredo ? `https://${host}/api/whatsapp/webhook?k=${segredo}` : null

  // Nomes de quem já recebeu e saiu da lista de ativas também aparecem no histórico.
  const faltam = [...new Set(eventos.map((e) => e.vendedor_id).filter((id): id is string => Boolean(id) && !nomeDe.has(id!)))]
  if (faltam.length > 0) {
    const { data } = await db().from('toledo_profiles').select('user_id, nome').in('user_id', faltam)
    for (const p of (data ?? []) as { user_id: string; nome: string }[]) nomeDe.set(p.user_id, p.nome)
  }

  return (
    <div>
      <PageHeader titulo="Roleta do WhatsApp" sub="Quem recebe cada lead que chega no número central — somente administrador" />
      <AvisoDeRota ok={sp.ok} erro={sp.erro} />

      <div className="grid max-w-5xl grid-cols-1 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        {/* ── MODO ───────────────────────────────────────────────────────── */}
        <Card className="p-5 lg:col-span-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-grafite">Modo da roleta</h2>
              <p className="mt-0.5 text-sm text-gray-500">
                {proxima && modo !== 'DESLIGADA' ? (
                  <>
                    Próxima da vez: <strong className="text-grafite">{nomeDe.get(proxima)}</strong>
                  </>
                ) : (
                  'Desligada: nenhuma mensagem do WhatsApp é processada.'
                )}
              </p>
            </div>
            <Badge v={MODO_BADGE[modo]}>{MODOS_ROLETA.find((m) => m.valor === modo)?.rotulo}</Badge>
          </div>

          <form action={salvarModoRoleta} className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Modo da roleta">
              {MODOS_ROLETA.map((m) => (
                <label
                  key={m.valor}
                  className="flex cursor-pointer flex-col gap-1 rounded-lg border border-gray-200 p-3 has-[:checked]:border-verde has-[:checked]:bg-verde-claro/60"
                >
                  <span className="flex items-center gap-2 text-sm font-semibold text-grafite">
                    <input type="radio" name="modo" value={m.valor} defaultChecked={modo === m.valor} className="h-4 w-4 accent-verde" />
                    {m.rotulo}
                  </span>
                  <span className="text-[11px] leading-snug text-gray-500">{m.explicacao}</span>
                </label>
              ))}
            </div>
            {!segredo && (
              <p className="text-[11px] font-semibold text-amber-800">
                Para ligar ou testar, gere o endereço do webhook em “Conexão com o WhatsApp” e cole na uazapi.
              </p>
            )}
            {segredo && !tokenSalvo && (
              <p className="text-[11px] text-amber-800">
                Sem o token da uazapi, a roleta não lê o histórico da conversa: lead de anúncio funciona, mas mensagem orgânica
                fica como “sem dona”.
              </p>
            )}
            <div className="flex justify-end">
              <BtnSubmit pendingText="Salvando…">Salvar modo</BtnSubmit>
            </div>
          </form>
        </Card>

        {/* ── VENDEDORAS ─────────────────────────────────────────────────── */}
        <Card className="p-5">
          <h2 className="text-base font-bold text-grafite">Vendedoras na roleta</h2>
          <p className="mt-0.5 text-sm text-gray-500">
            Revezamento em ordem alfabética. Quem sai da lista não embaralha a vez de quem fica.
          </p>
          <form action={salvarParticipantesRoleta} className="mt-3 space-y-3">
            {vendedoras.length === 0 ? (
              <p className="text-sm text-gray-500">
                Nenhuma vendedora ativa. Cadastre em{' '}
                <Link href="/painel/equipe" className="text-verde-escuro underline">
                  Equipe &amp; Permissões
                </Link>
                .
              </p>
            ) : (
              <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200">
                {vendedoras.map((v) => (
                  <li key={v.user_id}>
                    <label className="flex cursor-pointer items-center justify-between gap-3 px-3 py-2">
                      <span className="flex items-center gap-2 text-sm text-grafite">
                        <input
                          type="checkbox"
                          name="participante"
                          value={v.user_id}
                          defaultChecked={participantes.has(v.user_id)}
                          className="h-4 w-4 accent-verde"
                        />
                        {v.nome}
                      </span>
                      {proxima === v.user_id && modo !== 'DESLIGADA' && <Badge v="verde">Próxima</Badge>}
                    </label>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex justify-end">
              <BtnSubmit pendingText="Salvando…">Salvar vendedoras</BtnSubmit>
            </div>
          </form>
        </Card>

        {/* ── NÚMEROS IGNORADOS ──────────────────────────────────────────── */}
        <Card className="p-5">
          <h2 className="text-base font-bold text-grafite">Números ignorados</h2>
          <p className="mt-0.5 text-sm text-gray-500">
            Mensagem destes números nunca vira lead — os WhatsApps da própria equipe. Um por linha.
          </p>
          <form action={salvarNumerosIgnorados} className="mt-3 space-y-3">
            <Textarea
              name="numeros"
              rows={6}
              defaultValue={((cfg?.numeros_ignorados as string[] | null) ?? []).map(telefoneBonito).join('\n')}
              className="font-mono text-sm"
            />
            <div className="flex justify-end">
              <BtnSubmit pendingText="Salvando…">Salvar números</BtnSubmit>
            </div>
          </form>
        </Card>

        {/* ── CONEXÃO ────────────────────────────────────────────────────── */}
        <Card className="p-5 lg:col-span-2">
          <h2 className="text-base font-bold text-grafite">Conexão com o WhatsApp (uazapi)</h2>
          <div className="mt-3 grid gap-5 md:grid-cols-2">
            <div className="space-y-2">
              <Label>Endereço do webhook</Label>
              {urlWebhook ? (
                <>
                  <Input readOnly value={urlWebhook} className="font-mono text-[11px]" aria-label="Endereço do webhook para colar na uazapi" />
                  <p className="text-[11px] leading-snug text-gray-500">
                    Cole na uazapi, em Webhook, com o evento <strong>messages</strong>. O código no fim do endereço é a senha da
                    roleta: não mande por grupo nem print.
                  </p>
                </>
              ) : (
                <p className="text-sm text-gray-500">Ainda não gerado. Sem ele a roleta não recebe nada.</p>
              )}
              <form action={gerarSegredoWebhook}>
                <BtnSubmit variante="fantasma" pendingText="Gerando…">
                  {urlWebhook ? 'Gerar endereço novo' : 'Gerar endereço'}
                </BtnSubmit>
              </form>
              {urlWebhook && (
                <p className="text-[11px] text-gray-400">Gerar um novo desliga o anterior na hora — só faça junto com a troca na uazapi.</p>
              )}
            </div>

            <form action={salvarConexaoUazapi} className="space-y-3">
              <label className="block">
                <Label>Endereço da instância</Label>
                <Input name="uazapi_url" defaultValue={(cfg?.uazapi_url as string | null) ?? ''} placeholder="https://toledometais.uazapi.com" />
              </label>
              <label className="block">
                <Label>Token da instância</Label>
                <Input
                  name="uazapi_token"
                  type="password"
                  autoComplete="off"
                  placeholder={tokenSalvo ? `Salvo: ${tokenSalvo} — preencha só para trocar` : 'Cole o token da instância'}
                />
                <span className="mt-1 block text-[11px] text-gray-400">
                  Usado só para ler o histórico da conversa (primeira mensagem ou não). Em branco mantém o salvo.
                </span>
              </label>
              <label className="block">
                <Label>Número central</Label>
                <Input name="numero_central" defaultValue={(cfg?.numero_central as string | null) ?? ''} placeholder="551938432616" inputMode="numeric" />
                <span className="mt-1 block text-[11px] text-gray-400">Mensagem de outro número com o mesmo endereço é descartada.</span>
              </label>
              <div className="flex justify-end">
                <BtnSubmit pendingText="Salvando…">Salvar conexão</BtnSubmit>
              </div>
            </form>
          </div>
        </Card>

        {/* ── HISTÓRICO ──────────────────────────────────────────────────── */}
        <Card className="p-5 lg:col-span-2">
          <h2 className="text-base font-bold text-grafite">Últimas mensagens</h2>
          <p className="mt-0.5 text-sm text-gray-500">
            O que a roleta decidiu em cada mensagem de cliente. No modo teste, compare a vendedora com quem recebeu no Pipedrive.
          </p>
          {eventos.length === 0 ? (
            <p className="mt-4 rounded-lg border border-dashed border-gray-200 p-6 text-center text-sm text-gray-500">
              Nenhuma mensagem recebida ainda. Elas aparecem aqui assim que a uazapi apontar para o endereço acima e a roleta sair
              de “Desligada”.
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-gray-200 text-left text-[11px] uppercase tracking-wide text-gray-500">
                    <th className="py-2 pr-3 font-semibold">Quando</th>
                    <th className="py-2 pr-3 font-semibold">Contato</th>
                    <th className="py-2 pr-3 font-semibold">Origem</th>
                    <th className="py-2 pr-3 font-semibold">Decisão</th>
                    <th className="py-2 pr-3 font-semibold">Vendedora</th>
                    <th className="py-2 font-semibold">Negócio</th>
                  </tr>
                </thead>
                <tbody>
                  {eventos.map((e) => {
                    const d = DECISAO[e.decisao] ?? { rotulo: e.decisao, v: 'cinza' as const }
                    return (
                      <tr key={e.id} className="border-b border-gray-100 align-top" data-decisao={e.decisao}>
                        <td className="whitespace-nowrap py-2 pr-3 tabular-nums text-gray-500">
                          {quando.format(new Date(e.recebido_em))}
                          {e.modo === 'TESTE' && <span className="ml-1 text-[10px] font-bold uppercase text-amber-700">teste</span>}
                        </td>
                        <td className="py-2 pr-3">
                          <div className="font-medium text-grafite">{e.nome ?? '—'}</div>
                          <div className="tabular-nums text-[11px] text-gray-500">{telefoneBonito(e.telefone)}</div>
                        </td>
                        <td className="whitespace-nowrap py-2 pr-3 text-gray-600">{e.origem === 'ANUNCIO' ? 'Anúncio' : 'Orgânico'}</td>
                        <td className="py-2 pr-3">
                          <Badge v={d.v}>{d.rotulo}</Badge>
                          <div className="mt-1 max-w-[260px] text-[11px] leading-snug text-gray-500">{e.motivo}</div>
                        </td>
                        <td className="whitespace-nowrap py-2 pr-3 text-grafite">{e.vendedor_id ? (nomeDe.get(e.vendedor_id) ?? '—') : '—'}</td>
                        <td className="whitespace-nowrap py-2">
                          {e.negocio_id ? (
                            <Link href={`/painel/crm/${e.negocio_id}`} className="font-semibold text-verde-escuro underline">
                              Abrir
                            </Link>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
