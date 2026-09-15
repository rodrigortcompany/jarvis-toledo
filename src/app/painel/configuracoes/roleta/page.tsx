// CONFIGURAÇÕES › ROLETA DO WHATSAPP — quem recebe o lead do número central. SÓ ADMIN.
//
// Rodrigo, 14/09/2026: "Integração de WhatsApp para roleta ... Vamos precisar ter a
// MESMA ROLETA, porém, o CRM será dentro do sistema deles" e, no mesmo dia:
// "Precisa ficar no sistema, pra conectar o número etc ... deixa visual a
// configuração da roleta, pro Kaique poder alterar".
//
// O que o Kaique opera fica em cima: conectar o WhatsApp e mexer na roleta. O que
// é de suporte (endereço do webhook, token colado à mão) fica fechado em
// "Avançado". As regras de decisão estão em `domain/roleta-whatsapp`.

import Link from 'next/link'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { db, exigirPapel } from '@/lib/data'
import { Badge, Card, Input, Label, PageHeader, Textarea, type BadgeVariante } from '@/components/ui'
import { BtnSubmit } from '@/components/btn-submit'
import { AvisoDeRota } from '@/components/aviso'
import { mascarar } from '@/lib/integracoes'
import { contaDaRtConfigurada, situacaoWhatsapp, UazapiRoletaErro, type SituacaoWhatsapp } from '@/lib/uazapi-roleta'
import { proximaDaRoleta, type ModoRoleta } from '@/domain/roleta-whatsapp'
import { gerarSegredoWebhook, salvarConexaoUazapi, salvarNumerosIgnorados } from './actions'
import { ConexaoWhatsapp } from './conexao-whatsapp'
import { RoletaVisual, type VendedoraNaTela } from './roleta-visual'

export const dynamic = 'force-dynamic'

const DECISAO: Record<string, { rotulo: string; v: BadgeVariante }> = {
  ROLETA: { rotulo: 'Roleta', v: 'verde' },
  MESMA_VENDEDORA: { rotulo: 'Mesma vendedora', v: 'azul' },
  SEM_DONA: { rotulo: 'Sem dona', v: 'amarelo' },
  IGNORADO: { rotulo: 'Ignorado', v: 'cinza' },
  ERRO: { rotulo: 'Erro', v: 'vermelho' },
  PROCESSANDO: { rotulo: 'Processando', v: 'cinza' },
}

const quando = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const diaSP = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' })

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
  const seteDiasAtras = new Date(Date.now() - 7 * 86_400_000).toISOString()

  const [{ data: cfg }, { data: vendData }, { data: evData }, { data: distribuidos }] = await Promise.all([
    db()
      .from('toledo_roleta_whatsapp')
      .select('modo, participantes, ultima_vendedora_id, numeros_ignorados, webhook_segredo, uazapi_url, uazapi_token, numero_central')
      .eq('id', 1)
      .maybeSingle(),
    db().from('toledo_profiles').select('user_id, nome').eq('papel', 'vendedor').eq('ativo', true).order('nome'),
    db()
      .from('toledo_roleta_eventos')
      .select('id, recebido_em, telefone, nome, origem, decisao, motivo, modo, vendedor_id, negocio_id')
      .order('recebido_em', { ascending: false })
      .limit(40),
    db()
      .from('toledo_roleta_eventos')
      .select('recebido_em, vendedor_id, modo')
      .in('decisao', ['ROLETA', 'MESMA_VENDEDORA'])
      .gte('recebido_em', seteDiasAtras)
      .limit(1000),
  ])

  let situacao: SituacaoWhatsapp | null = null
  let erroWhatsapp: string | null = null
  try {
    situacao = await situacaoWhatsapp()
  } catch (e) {
    erroWhatsapp = e instanceof UazapiRoletaErro ? e.message : 'Não foi possível consultar o WhatsApp agora.'
  }

  const modo = ((cfg?.modo as ModoRoleta | undefined) ?? 'DESLIGADA') as ModoRoleta
  const vendedoras = (vendData ?? []) as { user_id: string; nome: string }[]
  const nomeDe = new Map(vendedoras.map((v) => [v.user_id, v.nome]))

  // Contagem do modo em uso: número de teste misturado com lead de verdade engana.
  const modoContado = modo === 'TESTE' ? 'TESTE' : 'LIGADA'
  const hoje = diaSP.format(new Date())
  const contagem = new Map<string, { hoje: number; semana: number }>()
  for (const e of (distribuidos ?? []) as { recebido_em: string; vendedor_id: string | null; modo: string }[]) {
    if (!e.vendedor_id || e.modo !== modoContado) continue
    const c = contagem.get(e.vendedor_id) ?? { hoje: 0, semana: 0 }
    c.semana++
    if (diaSP.format(new Date(e.recebido_em)) === hoje) c.hoje++
    contagem.set(e.vendedor_id, c)
  }
  const naTela = (id: string): VendedoraNaTela => ({ id, nome: nomeDe.get(id) ?? '—', ...(contagem.get(id) ?? { hoje: 0, semana: 0 }) })

  const participantes = ((cfg?.participantes as string[] | null) ?? []).filter((id) => nomeDe.has(id))
  const fila = participantes.map(naTela)
  const fora = vendedoras.filter((v) => !participantes.includes(v.user_id)).map((v) => naTela(v.user_id))
  const proxima = proximaDaRoleta(participantes, (cfg?.ultima_vendedora_id as string | null) ?? null)

  const segredo = (cfg?.webhook_segredo as string | null) ?? null
  const tokenSalvo = mascarar(cfg?.uazapi_token as string | null)
  const host = (await headers()).get('host') ?? 'toledo.rtcompany.com.br'
  const urlWebhook = segredo ? `https://${host}/api/whatsapp/webhook?k=${segredo}` : null
  const eventos = (evData ?? []) as Evento[]

  const faltam = [...new Set(eventos.map((e) => e.vendedor_id).filter((id): id is string => Boolean(id) && !nomeDe.has(id!)))]
  if (faltam.length > 0) {
    const { data } = await db().from('toledo_profiles').select('user_id, nome').in('user_id', faltam)
    for (const p of (data ?? []) as { user_id: string; nome: string }[]) nomeDe.set(p.user_id, p.nome)
  }

  return (
    <div>
      <PageHeader titulo="Roleta do WhatsApp" sub="Quem atende cada lead que chega no número central" />
      <AvisoDeRota ok={sp.ok} erro={sp.erro} />

      <div className="grid max-w-6xl grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
        <div className="space-y-4">
          <ConexaoWhatsapp inicial={situacao} erroInicial={erroWhatsapp} contaConfigurada={contaDaRtConfigurada()} />

          <Card className="p-5">
            <h2 className="text-base font-bold text-grafite">Uma vendedora não atende o cliente da outra</h2>
            <p className="mt-1 text-sm leading-relaxed text-gray-600">
              Cliente que já é da carteira de alguém volta sempre para ela — mesmo vindo de anúncio. A roleta só distribui quem ainda
              não tem dona, e o funil recusa lead novo com o telefone de um cliente de outra vendedora.
            </p>
          </Card>
        </div>

        <RoletaVisual modo={modo} fila={fila} fora={fora} proximaId={proxima} whatsappConectado={situacao?.estado === 'conectado'} />

        <Card className="p-5">
          <h2 className="text-base font-bold text-grafite">Números ignorados</h2>
          <p className="mt-0.5 text-sm text-gray-500">Mensagem destes números nunca vira lead — os WhatsApps da própria equipe. Um por linha.</p>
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

        <Card className="p-5">
          <details>
            <summary className="cursor-pointer text-base font-bold text-grafite">Avançado</summary>
            <p className="mt-1 text-sm text-gray-500">Para o suporte da RT. Conectar pelo botão acima já preenche tudo isto.</p>
            <div className="mt-4 space-y-5">
              <div className="space-y-2">
                <Label>Endereço do webhook</Label>
                {urlWebhook ? (
                  <Input readOnly value={urlWebhook} className="font-mono text-[11px]" aria-label="Endereço do webhook" />
                ) : (
                  <p className="text-sm text-gray-500">Ainda não gerado — nasce ao conectar o WhatsApp.</p>
                )}
                <form action={gerarSegredoWebhook}>
                  <BtnSubmit variante="fantasma" pendingText="Gerando…">
                    {urlWebhook ? 'Gerar endereço novo' : 'Gerar endereço'}
                  </BtnSubmit>
                </form>
                {urlWebhook && (
                  <p className="text-[11px] text-gray-500">Gerar um novo desliga o anterior na hora: conecte o WhatsApp de novo em seguida.</p>
                )}
              </div>
              <form action={salvarConexaoUazapi} className="space-y-3">
                <label className="block">
                  <Label>Endereço da instância</Label>
                  <Input name="uazapi_url" defaultValue={(cfg?.uazapi_url as string | null) ?? ''} placeholder="https://rtcompany.uazapi.com" />
                </label>
                <label className="block">
                  <Label>Token da instância</Label>
                  <Input
                    name="uazapi_token"
                    type="password"
                    autoComplete="off"
                    placeholder={tokenSalvo ? `Salvo: ${tokenSalvo} — preencha só para trocar` : 'Só se a instância for criada à mão'}
                  />
                </label>
                <label className="block">
                  <Label>Número central</Label>
                  <Input name="numero_central" defaultValue={(cfg?.numero_central as string | null) ?? ''} placeholder="551938432616" inputMode="numeric" />
                  <span className="mt-1 block text-[11px] text-gray-500">Atualiza sozinho quando o WhatsApp conecta.</span>
                </label>
                <div className="flex justify-end">
                  <BtnSubmit variante="fantasma" pendingText="Salvando…">
                    Salvar
                  </BtnSubmit>
                </div>
              </form>
            </div>
          </details>
        </Card>

        <Card className="p-5 lg:col-span-2">
          <h2 className="text-base font-bold text-grafite">Últimas mensagens</h2>
          <p className="mt-0.5 text-sm text-gray-500">O que a roleta decidiu em cada mensagem de cliente.</p>
          {eventos.length === 0 ? (
            <p className="mt-4 rounded-lg border border-dashed border-gray-200 p-6 text-center text-sm text-gray-500">
              Nenhuma mensagem ainda. Elas aparecem aqui assim que o WhatsApp estiver conectado e a roleta sair de “Desligada”.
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
                          {e.modo === 'TESTE' && <span className="ml-1 text-[11px] font-bold uppercase text-amber-700">teste</span>}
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
