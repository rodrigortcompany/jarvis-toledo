// Financeiro → Contas a Receber (carteira + aging + DSO). O saldo real vem do
// ledger de pagamento do pedido; o vencimento vem das parcelas previstas (ou da
// previsão de entrega como fallback). O recebimento é registrado no pedido.

import Link from 'next/link'
import { db, fmtNum } from '@/lib/data'
import { Badge, Btn, Card, Kpi, PageHeader, Select, Tabela, Td, Th, Vazio, type BadgeVariante } from '@/components/ui'
import { guardFinanceiro } from '@/app/painel/financeiro/shared'
import { diaSP } from '@/app/painel/estoque/apoio'
import { conferirEntrada, saldoAReceber } from '@/domain/pagamento'
import { aguardandoLiberacao } from '@/domain/crm'
import { agingPedidos, faixaAging, AGING_ORDEM, ROTULO_AGING, totalVencido, dso, CONDICOES, type FaixaAging } from '@/domain/recebivel'
import { gerarCobranca } from './actions'
import { rotuloDocumento } from '@/domain/numeracao'
import { RegistrarRecebimento } from '@/app/painel/financeiro/registrar-recebimento'

const BRL_AR = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
/** Moeda desta tela. `fmtNum` devolve só o número — aqui precisa do R$. */
const fmtMoeda = (n: number) => BRL_AR.format(Number.isFinite(n) ? n : 0)

const reais = (v: number) => `R$ ${fmtNum(v, 2)}`
function dataBR(ymd: string | null): string {
  if (!ymd) return 'sem data'
  const [y, m, d] = ymd.split('-')
  return `${d}/${m}/${y}`
}
const BADGE_FAIXA: Record<FaixaAging, BadgeVariante> = {
  A_VENCER: 'azul',
  D1_30: 'amarelo',
  D31_60: 'laranja',
  D61_90: 'vermelho',
  D90_MAIS: 'vermelho',
}

export default async function ContasAReceberPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string; ok?: string }>
}) {
  await guardFinanceiro()
  const sp = await searchParams
  const hoje = diaSP()
  const limiar30 = diaSP(-30)

  const [pedRes, pagRes, cliRes, recRes] = await Promise.all([
    // Orçamento não é conta a receber — ninguém deve nada até o financeiro liberar.
    db().from('toledo_pedidos').select('id, numero, valor_total, status_pagamento, cliente_id, previsao_entrega').neq('status_pagamento', 'PAGO').not('liberado_em', 'is', null).limit(5000),
    db().from('toledo_pedido_pagamentos').select('pedido_id, valor, data').limit(20000),
    db().from('toledo_clientes').select('id, nome').limit(5000),
    db().from('toledo_fin_recebiveis').select('pedido_id, parcela, vencimento_previsto, valor_previsto, status').order('parcela').limit(20000),
  ])
  const pedidos = (pedRes.data ?? []) as unknown as { id: string; numero: number; valor_total: number | string; status_pagamento: string; cliente_id: string | null; previsao_entrega: string | null }[]
  const pagamentos = (pagRes.data ?? []) as unknown as { pedido_id: string; valor: number | string; data: string | null }[]
  const clientes = (cliRes.data ?? []) as unknown as { id: string; nome: string }[]
  const recebiveis = (recRes.data ?? []) as unknown as { pedido_id: string; parcela: number; vencimento_previsto: string; valor_previsto: number | string; status: string }[]

  const pagoPorPedido = new Map<string, number>()
  for (const p of pagamentos) pagoPorPedido.set(p.pedido_id, (pagoPorPedido.get(p.pedido_id) ?? 0) + Number(p.valor))
  const clienteNome = new Map(clientes.map((c) => [c.id, c.nome]))
  // Vencimento previsto EM ABERTO mais próximo por pedido.
  const vencPorPedido = new Map<string, string>()
  for (const r of recebiveis) {
    if (r.status !== 'A_VENCER' && r.status !== 'PARCIAL') continue
    const atual = vencPorPedido.get(r.pedido_id)
    if (!atual || r.vencimento_previsto < atual) vencPorPedido.set(r.pedido_id, r.vencimento_previsto)
  }

  interface Linha {
    id: string
    numero: number
    cliente: string
    total: number
    pago: number
    saldo: number
    vencimento: string | null
  }
  // PARCELAS por pedido — o "Gerar cobrança" criava estas linhas e NADA na tela
  // mostrava. A pessoa escolhia 30/60/90, gerava três, e parecia que o pedido
  // tinha sumido: na verdade só mudava o vencimento (a lista é ordenada por
  // ele) e as parcelas ficavam invisíveis.
  const parcelasPorPedido = new Map<string, { parcela: number; vencimento: string; valor: number }[]>()
  for (const r of recebiveis) {
    const l = parcelasPorPedido.get(r.pedido_id) ?? []
    l.push({ parcela: r.parcela, vencimento: r.vencimento_previsto, valor: Number(r.valor_previsto ?? 0) })
    parcelasPorPedido.set(r.pedido_id, l)
  }
  for (const l of parcelasPorPedido.values()) l.sort((a, b) => a.parcela - b.parcela)

  const carteira: Linha[] = []
  for (const p of pedidos) {
    const saldo = saldoAReceber(pagoPorPedido.get(p.id) ?? 0, Number(p.valor_total ?? 0))
    if (saldo <= 0.005) continue
    const prev = (p.previsao_entrega ?? '').slice(0, 10)
    const venc = vencPorPedido.get(p.id) ?? (/^\d{4}-\d{2}-\d{2}$/.test(prev) ? prev : null)
    carteira.push({
      id: p.id,
      numero: p.numero,
      cliente: (p.cliente_id && clienteNome.get(p.cliente_id)) || 'Sem cliente',
      total: Number(p.valor_total ?? 0),
      pago: pagoPorPedido.get(p.id) ?? 0,
      saldo,
      vencimento: venc,
    })
  }
  carteira.sort((a, b) => (a.vencimento ?? '9999').localeCompare(b.vencimento ?? '9999'))

  const totalReceber = Math.round(carteira.reduce((a, l) => a + l.saldo, 0) * 100) / 100
  const aging = agingPedidos(carteira.map((l) => ({ vencimento: l.vencimento, saldo: l.saldo })), hoje)
  const vencido = totalVencido(aging)
  const recebido30 = Math.round(pagamentos.filter((p) => p.data && p.data >= limiar30).reduce((a, p) => a + Number(p.valor), 0) * 100) / 100
  const dsoDias = dso(totalReceber, recebido30, 30)

  // Ranking de devedores por cliente.
  const porCliente = new Map<string, number>()
  for (const l of carteira) porCliente.set(l.cliente, (porCliente.get(l.cliente) ?? 0) + l.saldo)
  const devedores = [...porCliente.entries()].map(([nome, valor]) => ({ nome, valor: Math.round(valor * 100) / 100 })).sort((a, b) => b.valor - a.valor).slice(0, 5)

  // ── Tarja: aguardando liberação ──
  // Mesma consulta da fila do cockpit (financeiro/page.tsx), letra por letra:
  // negócio GANHO cujo documento ainda não foi liberado, com a interseção feita
  // pelo BANCO via `!inner`, e o domínio decidindo quem de fato aguarda.
  //
  // ⚠️ As duas telas TÊM que contar igual. Se uma filtrar diferente da outra, o
  // financeiro vê dois números para a mesma pergunta e nenhum dos dois parece
  // errado — o pior defeito que esta spec cita. Aqui só o tamanho importa, mas
  // o caminho até ele é idêntico.
  const { data: tarjaRaw, error: erroTarja } = await db()
    .from('toledo_negocios')
    .select(
      'pedido_id, etapa, entrada_valor, pedido:pedido_id!inner(id, numero, criado_em, valor_total, liberado_em, cliente:cliente_id(nome))',
    )
    .eq('etapa', 'VENDIDO')
    .is('pedido.liberado_em', null)
    .limit(200)
  const ganhosTarja = (tarjaRaw ?? []) as unknown as {
    pedido_id: string
    etapa: string
    entrada_valor: number | string | null
    pedido: {
      id: string
      numero: number
      criado_em: string
      valor_total: number | string | null
      liberado_em: string | null
      cliente: { nome: string | null } | null
    }
  }[]

  const etapaTarjaPorPedido = new Map(ganhosTarja.map((g) => [g.pedido_id, g.etapa]))
  const nAguardando = aguardandoLiberacao(
    ganhosTarja.map((g) => ({ pedido_id: g.pedido.id, etapa: etapaTarjaPorPedido.get(g.pedido.id) ?? '', liberado_em: g.pedido.liberado_em })),
  ).length
  // A tarja é um AVISO: se a leitura falhar e ela sumir calada, o financeiro lê
  // a ausência como "não há venda esperando". Zero e "não consegui ler" são
  // coisas diferentes — mesma regra que o cockpit segue na fila.
  const tarjaFalhou = Boolean(erroTarja)

  // Quanto já entrou em cada uma — do LEDGER, que é a fonte única (mesma regra
  // do cockpit e do `avisos.tsx`). Sem isto a janela mostraria "já pago R$ 0"
  // para quem pagou metade, e o financeiro lançaria em cima de um saldo errado.
  const idsTarja = ganhosTarja.map((g) => g.pedido.id)
  const { data: pgsTarja } = idsTarja.length
    ? await db().from('toledo_pedido_pagamentos').select('pedido_id, valor').in('pedido_id', idsTarja)
    : { data: [] as { pedido_id: string; valor: number | string }[] }
  const pagoDaTarja = new Map<string, number>()
  for (const g of (pgsTarja ?? []) as { pedido_id: string; valor: number | string }[]) {
    pagoDaTarja.set(g.pedido_id, (pagoDaTarja.get(g.pedido_id) ?? 0) + Number(g.valor))
  }

  const { data: contasRaw } = await db()
    .from('toledo_fin_contas_bancarias')
    .select('id, nome')
    .eq('ativo', true)
    .order('created_at')
  const contasDoSeletor = ((contasRaw ?? []) as { id: string; nome: string }[]).map((c) => ({ id: c.id, nome: c.nome }))

  const aguardando = ganhosTarja.map((g) => {
    const total = Number(g.pedido.valor_total ?? 0)
    const pago = Math.round((pagoDaTarja.get(g.pedido.id) ?? 0) * 100) / 100
    const combinada = g.entrada_valor != null ? Number(g.entrada_valor) : null
    return {
      id: g.pedido.id,
      documento: rotuloDocumento({ numero: g.pedido.numero, criado_em: g.pedido.criado_em, liberado_em: null }),
      cliente: g.pedido.cliente?.nome ?? '—',
      total,
      pago,
      combinada,
      entrada: conferirEntrada({ combinada, recebida: pago }),
    }
  })
  // ── fim da tarja ──

  return (
    <div>
      <PageHeader titulo="Contas a receber" sub="Carteira, aging e prazo médio — o que a fábrica tem pra receber" />

      {/* 🔴 AQUI TAMBÉM SE CONFIRMA O RECEBIMENTO (Rodrigo, 19/08/2026).
          Antes esta tela só avisava e mandava para o cockpit. Mas quem concilia
          extrato trabalha AQUI — obrigar a trocar de tela no meio da conferência
          é o tipo de atrito que faz a pessoa "deixar pra depois", e o pedido
          fica esperando dinheiro que já entrou.
          O que continua exclusivo do cockpit é o "Liberar mesmo assim": liberar
          SEM receber é decisão do dono, não parte da conciliação. */}
      {tarjaFalhou && (
        <Card className="mb-4 border-l-4 border-l-red-500 p-3 text-sm text-red-700">
          Não deu para conferir se há venda aguardando liberação. Recarregue antes de concluir que não há.
        </Card>
      )}
      {nAguardando > 0 && (
        <Card className="mb-4 border-amber-300 bg-amber-50/60 p-4">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-sm font-semibold text-amber-900">
              ⏳ {nAguardando} venda(s) aguardando liberação — ainda não são carteira
            </span>
            <span className="text-xs text-amber-800">
              Confirmar o recebimento da entrada libera a produção.{' '}
              <Link href="/painel/financeiro" className="font-semibold text-verde-escuro underline">
                liberar sem receber é no cockpit
              </Link>
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] font-bold uppercase tracking-wide text-amber-900/70">
                  <th className="pb-1 pr-3">Orçamento</th>
                  <th className="pb-1 pr-3">Cliente</th>
                  <th className="pb-1 pr-3 text-right">Total</th>
                  <th className="pb-1 pr-3 text-right">Pago</th>
                  <th className="pb-1 pr-3">Acordo</th>
                  <th className="pb-1" />
                </tr>
              </thead>
              <tbody>
                {aguardando.map((a) => (
                  <tr key={a.id} className="border-t border-amber-200/70">
                    <td className="py-2 pr-3 font-bold text-grafite">
                      <Link href={`/painel/pedidos/${a.id}`} className="hover:underline">
                        {a.documento}
                      </Link>
                    </td>
                    <td className="py-2 pr-3 text-gray-700">{a.cliente}</td>
                    <td className="py-2 pr-3 text-right tnum text-gray-700">{fmtMoeda(a.total)}</td>
                    <td className="py-2 pr-3 text-right tnum font-semibold text-verde-escuro">{fmtMoeda(a.pago)}</td>
                    <td className="py-2 pr-3 text-xs">
                      {a.entrada.situacao === 'ABAIXO' && (
                        <span className="text-amber-900">
                          entrada {fmtMoeda(a.combinada ?? 0)} — faltam {fmtMoeda(a.entrada.falta)}
                        </span>
                      )}
                      {a.entrada.situacao === 'OK' && <span className="text-verde-escuro">entrada recebida</span>}
                      {a.entrada.situacao === 'SEM_ACORDO' && <span className="text-gray-400">sem entrada acordada</span>}
                    </td>
                    <td className="py-2 text-right">
                      <RegistrarRecebimento
                        pedidoId={a.id}
                        documento={a.documento}
                        cliente={a.cliente}
                        total={a.total}
                        pago={a.pago}
                        entradaCombinada={a.combinada}
                        contas={contasDoSeletor}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {sp.erro && <Card className="mb-4 border-red-300 bg-red-50 p-3 text-sm text-red-800">{sp.erro}</Card>}
      {sp.ok && <Card className="mb-4 border-verde/40 bg-verde-claro p-3 text-sm text-verde-escuro">{sp.ok}</Card>}

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi titulo="A receber" valor={reais(totalReceber)} sub={`${carteira.length} pedido${carteira.length === 1 ? '' : 's'}`} v="laranja" />
        <Kpi titulo="A vencer" valor={reais(aging.A_VENCER.valor)} sub="em dia" v="verde" />
        <Kpi titulo="Vencido" valor={reais(vencido)} sub="em atraso" v={vencido > 0 ? 'vermelho' : 'cinza'} />
        <Kpi titulo="DSO" valor={dsoDias != null ? `${dsoDias} dias` : '—'} sub="prazo médio de recebimento" v="azul" />
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <Card className="p-4 lg:col-span-2">
          <h2 className="mb-3 font-bold text-grafite">Aging da carteira</h2>
          <Tabela className="rounded-none border-0">
            <thead>
              <tr>
                <Th>Faixa</Th>
                <Th className="text-right">Pedidos</Th>
                <Th className="text-right">Valor</Th>
                <Th className="text-right">%</Th>
              </tr>
            </thead>
            <tbody>
              {AGING_ORDEM.map((f) => {
                const a = aging[f]
                const pctv = totalReceber > 0 ? (a.valor / totalReceber) * 100 : 0
                return (
                  <tr key={f}>
                    <Td>
                      <Badge v={BADGE_FAIXA[f]}>{ROTULO_AGING[f]}</Badge>
                    </Td>
                    <Td className="tnum text-right text-gray-600">{a.n}</Td>
                    <Td className="tnum text-right font-semibold text-grafite">{reais(a.valor)}</Td>
                    <Td className="tnum text-right text-gray-500">{fmtNum(pctv, 0)}%</Td>
                  </tr>
                )
              })}
            </tbody>
          </Tabela>
        </Card>

        <Card className="p-4">
          <h2 className="mb-3 font-bold text-grafite">Maiores devedores</h2>
          {devedores.length === 0 ? (
            <Vazio msg="Sem devedores." />
          ) : (
            <ul className="space-y-2 text-sm">
              {devedores.map((d, i) => (
                <li key={i} className="flex items-baseline justify-between gap-2">
                  <span className="text-grafite">{d.nome}</span>
                  <span className="tnum font-semibold text-grafite">{reais(d.valor)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {carteira.length === 0 ? (
        <Card>
          <Vazio msg="Nenhum recebível em aberto. Quando houver venda a prazo, gere a cobrança aqui para acompanhar o vencimento." />
        </Card>
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Pedido</Th>
              <Th>Cliente</Th>
              <Th>Vencimento</Th>
              {/* PAGO × SALDO lado a lado (mapa mental 6.3) — antes só o saldo
                  aparecia, e não dava pra ver quanto o cliente já tinha pago. */}
              <Th className="text-right">Total</Th>
              <Th className="text-right">Pago</Th>
              <Th className="text-right">Saldo</Th>
              <Th>Situação</Th>
              <Th className="text-right">Cobrança</Th>
            </tr>
          </thead>
          <tbody>
            {carteira.map((l) => {
              const f = faixaAging(l.vencimento, hoje)
              return (
                <tr key={l.id}>
                  <Td className="font-medium text-grafite">
                    <Link href={`/painel/pedidos/${l.id}`} className="hover:text-verde-escuro hover:underline">
                      Nº {l.numero}
                    </Link>
                  </Td>
                  <Td className="text-gray-600">{l.cliente}</Td>
                  <Td className="tnum whitespace-nowrap text-gray-600">
                    {dataBR(l.vencimento)}
                    {/* As parcelas geradas ficam VISÍVEIS aqui — é a resposta pra
                        "gerei a cobrança, foi pra onde?". */}
                    {(() => {
                      const ps = parcelasPorPedido.get(l.id) ?? []
                      if (ps.length === 0) {
                        return <span className="block text-[10px] font-semibold text-gray-400">sem cobrança gerada</span>
                      }
                      return (
                        <span className="mt-0.5 block text-[10px] leading-tight text-verde-escuro">
                          {ps.length === 1 ? '1 parcela' : `${ps.length} parcelas`}:{' '}
                          {ps.map((p) => `${dataBR(p.vencimento)} (${reais(p.valor)})`).join(' · ')}
                        </span>
                      )
                    })()}
                  </Td>
                  <Td className="tnum text-right text-gray-500">{reais(l.total)}</Td>
                  <Td className="tnum text-right font-medium text-verde-escuro">
                    {l.pago > 0.005 ? reais(l.pago) : <span className="text-gray-300">—</span>}
                  </Td>
                  <Td className="tnum text-right font-semibold text-grafite">{reais(l.saldo)}</Td>
                  <Td>
                    <Badge v={BADGE_FAIXA[f]}>{ROTULO_AGING[f]}</Badge>
                  </Td>
                  <Td className="text-right">
                    <form action={gerarCobranca} className="flex items-center justify-end gap-1.5">
                      <input type="hidden" name="pedido_id" value={l.id} />
                      <Select name="condicao" defaultValue="AVISTA" className="!w-32 !py-1 text-xs">
                        {CONDICOES.map((c) => (
                          <option key={c.valor} value={c.valor}>
                            {c.rotulo}
                          </option>
                        ))}
                      </Select>
                      <Btn type="submit" variante="fantasma" className="!py-1 text-xs">
                        Gerar
                      </Btn>
                    </form>
                  </Td>
                </tr>
              )
            })}
          </tbody>
        </Tabela>
      )}
    </div>
  )
}
