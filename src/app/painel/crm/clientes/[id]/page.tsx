// COMERCIAL › CLIENTES › UM CLIENTE — todo o histórico (Rodrigo, 15/09/2026:
// "ver todo histórico de cada cliente (compras, datas, valor vendido, etc)").
//
// Compras (cada venda ganha: quando, quanto, o que levou, como pagou, onde
// está), negócios em aberto e perdidos. As regras moram em
// `domain/clientes-ganhos`; o acordo de pagamento e o endereço saem das mesmas
// frases do pedido impresso (`domain/acordo-do-ganho`).
//
// ⚠️ ESCOPO: vendedora só abre o cliente que é DELA e que já comprou. Qualquer
// outro id devolve 404 — não confirma que o cliente existe.

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { db, fmtData, fmtNum } from '@/lib/data'
import { Badge, Card, Kpi, PageHeader, Tabela, Td, Th, cls, type BadgeVariante } from '@/components/ui'
import { badgeEtapa, escopoVendedor, guardCRM } from '@/app/painel/crm/shared'
import { rotuloEtapa, rotuloMotivo } from '@/domain/crm'
import { hrefDocumento, rotuloDocumento } from '@/domain/numeracao'
import { linhasDoEndereco, linhasDoPagamentoAcordado } from '@/domain/acordo-do-ganho'
import { textoQuantidade } from '@/domain/unidade-de-venda'
import { somaPagamentos, saldoAReceber } from '@/domain/pagamento'
import {
  ROTULO_SITUACAO,
  donaDoCliente,
  historicoDoCliente,
  podeVerCliente,
  situacaoDaCompra,
  type NegocioDoCliente,
  type PedidoDoCliente,
  type SituacaoCompra,
} from '@/domain/clientes-ganhos'
import { formatarDocumento } from '@/domain/cadastro-do-cliente'

interface NegocioCompleto extends NegocioDoCliente {
  contato_nome: string | null
  fechamento_forma_pagamento: string | null
  fechamento_entrada_forma: string | null
  fechamento_obs_pagamento: string | null
  entrada_valor: number | string | null
  cartao_parcelas: number | null
  cartao_saldo_no_link: number | string | null
}

interface PedidoCompleto extends PedidoDoCliente {
  cliente_retira: boolean | null
  retirado_em: string | null
  sem_producao: boolean | null
}

const COR_SITUACAO: Record<SituacaoCompra, BadgeVariante> = {
  AGUARDANDO_LIBERACAO: 'amarelo',
  LIBERADO: 'azul',
  EM_PRODUCAO: 'laranja',
  PRONTO: 'roxo',
  EM_ROTA: 'azul',
  ENTREGUE: 'verde',
  RETIRADO: 'verde',
}

const reais = (n: number) => `R$ ${fmtNum(n)}`
/** "Júlia Lima" → "JL"; um nome só → as duas primeiras letras. */
const iniciais = (nome: string) => {
  const partes = nome.trim().split(/\s+/).filter(Boolean)
  const letras = partes.length > 1 ? partes[0][0] + partes[partes.length - 1][0] : (partes[0] ?? '?').slice(0, 2)
  return letras.toUpperCase()
}

export default async function ClienteHistoricoPage({ params }: { params: Promise<{ id: string }> }) {
  const { perfil } = await guardCRM()
  const { id } = await params
  const escopo = escopoVendedor(perfil)

  const [{ data: cliente }, { data: negociosData }] = await Promise.all([
    db().from('toledo_clientes').select('id, tipo, nome, cpf_cnpj, inscricao_estadual, sem_inscricao_estadual, telefones, email, vendedor_dono_id, created_at').eq('id', id).maybeSingle(),
    db()
      .from('toledo_negocios')
      .select(
        `id, cliente_id, vendedor_id, etapa, ganho_em, perdido_em, motivo_perda, criado_em, valor_estimado, pedido_id, contato_nome,
         fechamento_forma_pagamento, fechamento_entrada_forma, fechamento_obs_pagamento, entrada_valor, cartao_parcelas, cartao_saldo_no_link`,
      )
      .eq('cliente_id', id)
      .limit(2000),
  ])
  if (!cliente) notFound()
  const negocios = (negociosData ?? []) as NegocioCompleto[]
  const ganhos = negocios.filter((n) => n.ganho_em)
  const dona = donaDoCliente(cliente as { vendedor_dono_id: string | null }, ganhos)
  // Vendedora: só cliente dela e só depois que ele comprou ("apenas quando se
  // tornam Clientes Ganhos"). 404 igual nos dois casos.
  if (!podeVerCliente(escopo, dona) || (escopo != null && ganhos.length === 0)) notFound()

  const pedidoIds = [...new Set(negocios.map((n) => n.pedido_id).filter((x): x is string => Boolean(x)))]
  const idsGanhos = ganhos.map((n) => n.id)
  const vazio = Promise.resolve({ data: [] as unknown[] })
  const [pedidosQ, opsQ, cargasQ, pagamentosQ, itensQ, enderecosQ, perfisQ] = await Promise.all([
    pedidoIds.length
      ? db().from('toledo_pedidos').select('id, numero, criado_em, liberado_em, valor_total, status_pagamento, cliente_retira, retirado_em, sem_producao').in('id', pedidoIds)
      : vazio,
    pedidoIds.length ? db().from('toledo_ordens_producao').select('pedido_id, status').in('pedido_id', pedidoIds) : vazio,
    pedidoIds.length ? db().from('toledo_romaneio_pedidos').select('pedido_id, romaneio:romaneio_id(status)').in('pedido_id', pedidoIds) : vazio,
    pedidoIds.length ? db().from('toledo_pedido_pagamentos').select('pedido_id, valor').in('pedido_id', pedidoIds) : vazio,
    idsGanhos.length
      ? db().from('toledo_negocio_produtos').select('negocio_id, descricao, quantidade_m, unidade, maquina, produto:produto_id(nome)').in('negocio_id', idsGanhos).order('created_at')
      : vazio,
    db().from('toledo_enderecos').select('id, rotulo, logradouro, numero, complemento, bairro, cidade, uf, cep, referencia').eq('cliente_id', id).order('created_at', { ascending: false }),
    db().from('toledo_profiles').select('user_id, nome'),
  ])

  const pedidos = (pedidosQ.data ?? []) as PedidoCompleto[]
  const pedidoPorId = new Map(pedidos.map((p) => [p.id, p]))
  const h = historicoDoCliente(negocios, pedidos)
  const nomeDe = new Map(((perfisQ.data ?? []) as { user_id: string; nome: string }[]).map((p) => [p.user_id, p.nome]))

  const agrupar = <T,>(linhas: T[], chave: (t: T) => string) => {
    const m = new Map<string, T[]>()
    for (const l of linhas) m.set(chave(l), [...(m.get(chave(l)) ?? []), l])
    return m
  }
  const opsPorPedido = agrupar((opsQ.data ?? []) as { pedido_id: string; status: string }[], (o) => o.pedido_id)
  const cargasPorPedido = agrupar(
    (cargasQ.data ?? []) as unknown as { pedido_id: string; romaneio: { status: string } | null }[],
    (c) => c.pedido_id,
  )
  const pagosPorPedido = agrupar((pagamentosQ.data ?? []) as { pedido_id: string; valor: number | string }[], (p) => p.pedido_id)
  const itensPorNegocio = agrupar(
    (itensQ.data ?? []) as unknown as { negocio_id: string; descricao: string | null; quantidade_m: number | string; unidade: string | null; maquina: string | null; produto: { nome: string } | null }[],
    (i) => i.negocio_id,
  )
  const enderecos = (enderecosQ.data ?? []) as ({ id: string; rotulo: string | null } & Parameters<typeof linhasDoEndereco>[0])[]

  const aReceber = h.compras.reduce((soma, c) => {
    if (!c.pedido?.liberado_em) return soma
    const pago = somaPagamentos((pagosPorPedido.get(c.pedido.id) ?? []).map((p) => ({ valor: Number(p.valor) })))
    return soma + saldoAReceber(pago, c.valor)
  }, 0)

  const telefones = (cliente.telefones as string[] | null) ?? []

  return (
    <div>
      <PageHeader
        titulo={cliente.nome as string}
        sub={h.resumo.primeiraCompra ? `Cliente desde ${fmtData(h.resumo.primeiraCompra)}` : 'Ainda sem compra'}
        acoes={
          <Link href="/painel/crm/clientes" className="inline-flex items-center rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50">
            ← Clientes
          </Link>
        }
      />

      {/* 🔴 A DONA DO CLIENTE EM DESTAQUE (Rodrigo, 15/09/2026: "tem que ficar mais
          destacado quem é a vendedora responsável por esse cliente"). Era um trecho
          cinza no subtítulo; é a primeira coisa que se pergunta antes de ligar para
          o cliente, e é a carteira que a roleta protege. */}
      <Card className={cls('mb-4 flex items-center gap-3 p-4', dona ? '!border-verde/30 !bg-verde-claro/60' : '!border-amber-300 !bg-amber-50')}>
        <span
          className={cls(
            'flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-base font-extrabold',
            dona ? 'bg-verde text-white' : 'bg-amber-100 text-amber-800',
          )}
          aria-hidden
        >
          {dona ? iniciais(nomeDe.get(dona) ?? '?') : '?'}
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500">Vendedora responsável</p>
          {dona ? (
            <p className="truncate text-xl font-extrabold text-grafite">{nomeDe.get(dona) ?? 'Vendedora sem cadastro'}</p>
          ) : (
            <p className="text-base font-bold text-amber-800">Sem vendedora responsável — só a gestão vê este cliente</p>
          )}
        </div>
      </Card>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-6">
        <Kpi titulo="Compras" valor={String(h.resumo.compras)} v="verde" />
        <Kpi titulo="Total comprado" valor={reais(h.resumo.totalComprado)} />
        <Kpi titulo="Ticket médio" valor={h.resumo.compras ? reais(h.resumo.ticketMedio) : '—'} />
        <Kpi titulo="Primeira compra" valor={fmtData(h.resumo.primeiraCompra)} />
        <Kpi titulo="Última compra" valor={fmtData(h.resumo.ultimaCompra)} />
        <Kpi titulo="A receber" valor={reais(aReceber)} sub="dos pedidos liberados" v={aReceber > 0.005 ? 'amarelo' : 'cinza'} />
      </div>

      <div className="mb-6 grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Card className="p-4">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-gray-500">Contato</h2>
          <dl className="space-y-1.5 text-sm">
            <div className="flex gap-2">
              <dt className="w-24 shrink-0 text-gray-500">Telefone</dt>
              <dd className="text-grafite">
                {telefones.length === 0
                  ? '—'
                  : telefones.map((t, i) => (
                      <span key={t}>
                        {i > 0 && ' · '}
                        <a href={`tel:${t.replace(/\D/g, '')}`} className="hover:text-verde-escuro hover:underline">
                          {t}
                        </a>
                      </span>
                    ))}
              </dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-24 shrink-0 text-gray-500">E-mail</dt>
              <dd className="break-all text-grafite">{(cliente.email as string | null) || '—'}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-24 shrink-0 text-gray-500">{cliente.tipo === 'PJ' ? 'CNPJ' : 'CPF/CNPJ'}</dt>
              <dd className="text-grafite tnum">{cliente.cpf_cnpj ? formatarDocumento(cliente.cpf_cnpj as string) : '—'}</dd>
            </div>
            {cliente.tipo === 'PJ' && (
              <div className="flex gap-2">
                <dt className="w-24 shrink-0 text-gray-500">Insc. estadual</dt>
                <dd className="text-grafite tnum">{cliente.sem_inscricao_estadual ? 'Não tem' : (cliente.inscricao_estadual as string | null) || '—'}</dd>
              </div>
            )}
          </dl>
        </Card>
        <Card className="p-4">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-gray-500">Endereços de entrega</h2>
          {enderecos.length === 0 ? (
            <p className="text-sm text-gray-500">Nenhum endereço cadastrado.</p>
          ) : (
            <ul className="space-y-2.5">
              {enderecos.map((e) => (
                <li key={e.id} className="text-sm leading-snug">
                  {linhasDoEndereco(e).map((linha, i) => (
                    <p key={linha} className={i === 0 ? 'font-semibold text-grafite' : 'text-gray-600'}>
                      {linha}
                    </p>
                  ))}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <section className="mb-6">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500">
          Compras <span className="font-normal normal-case text-gray-400">({h.compras.length})</span>
        </h2>
        {h.compras.length === 0 ? (
          <Card className="p-4">
            <p className="text-sm text-gray-500">Este cliente ainda não tem venda ganha.</p>
          </Card>
        ) : (
          <div className="space-y-3">
            {h.compras.map(({ negocio: n, valor }) => {
              const p = n.pedido_id ? (pedidoPorId.get(n.pedido_id) ?? null) : null
              const situacao = p
                ? situacaoDaCompra({
                    liberado_em: p.liberado_em,
                    retirado_em: p.retirado_em,
                    cliente_retira: p.cliente_retira,
                    sem_producao: p.sem_producao,
                    statusOps: (opsPorPedido.get(p.id) ?? []).map((o) => o.status),
                    statusCargas: (cargasPorPedido.get(p.id) ?? []).map((c) => c.romaneio?.status ?? '').filter(Boolean),
                  })
                : null
              const pago = p ? somaPagamentos((pagosPorPedido.get(p.id) ?? []).map((x) => ({ valor: Number(x.valor) }))) : 0
              const itens = itensPorNegocio.get(n.id) ?? []
              const nc = negocios.find((x) => x.id === n.id)!
              const acordo = linhasDoPagamentoAcordado({
                total: valor,
                entrada: Number(nc.entrada_valor ?? 0),
                entradaForma: nc.fechamento_entrada_forma,
                saldoForma: nc.fechamento_forma_pagamento,
                parcelas: nc.cartao_parcelas,
                saldoNoLink: nc.cartao_saldo_no_link != null ? Number(nc.cartao_saldo_no_link) : null,
                obs: nc.fechamento_obs_pagamento,
              })
              return (
                <Card key={n.id} className="p-4" data-compra={n.id}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-grafite">
                        {fmtData(n.ganho_em)}
                        {p && (
                          <>
                            {' · '}
                            <Link href={hrefDocumento({ id: p.id, numero: p.numero, criado_em: p.criado_em, liberado_em: p.liberado_em }, 'clientes')} className="text-verde-escuro hover:underline">
                              {rotuloDocumento(p)}
                            </Link>
                          </>
                        )}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {situacao && <Badge v={COR_SITUACAO[situacao]}>{ROTULO_SITUACAO[situacao]}</Badge>}
                        {p?.liberado_em && (
                          <Badge v={p.status_pagamento === 'PAGO' ? 'verde' : p.status_pagamento === 'PARCIAL' ? 'amarelo' : 'cinza'}>
                            {p.status_pagamento === 'PAGO' ? 'Pago' : `Pago ${reais(pago)} de ${reais(valor)}`}
                          </Badge>
                        )}
                        {n.vendedor_id && <span className="text-xs text-gray-500">Venda de {nomeDe.get(n.vendedor_id) ?? '—'}</span>}
                      </div>
                    </div>
                    <p className="whitespace-nowrap text-lg font-extrabold tnum text-verde-escuro">{reais(valor)}</p>
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-3 border-t border-gray-100 pt-3 sm:grid-cols-2">
                    <div>
                      <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-gray-500">O que levou</p>
                      {itens.length === 0 ? (
                        <p className="text-sm text-gray-500">—</p>
                      ) : (
                        <ul className="space-y-0.5 text-sm">
                          {itens.map((i, k) => (
                            <li key={k} className="flex justify-between gap-3">
                              <span className="min-w-0 text-grafite">
                                {(i.produto?.nome ?? i.descricao ?? 'Item').toUpperCase()}
                                {i.maquina && i.unidade !== 'UN' ? <span className="text-gray-500"> · {i.maquina}</span> : null}
                              </span>
                              <span className="whitespace-nowrap tnum text-gray-600">{textoQuantidade(Number(i.quantidade_m), i.unidade)}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div>
                      <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-gray-500">Pagamento acordado</p>
                      <ul className="space-y-0.5 text-sm text-grafite">
                        {acordo.map((linha) => (
                          <li key={linha}>{linha}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </Card>
              )
            })}
          </div>
        )}
      </section>

      {h.emAberto.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500">
            Negócios em aberto <span className="font-normal normal-case text-gray-400">({h.emAberto.length})</span>
          </h2>
          <Tabela>
            <thead>
              <tr>
                <Th>Aberto em</Th>
                <Th>Etapa</Th>
                <Th className="text-right">Valor</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {h.emAberto.map((n) => (
                <tr key={n.id} className="border-b border-gray-100 last:border-0">
                  <Td className="whitespace-nowrap text-gray-600">{fmtData(n.criado_em)}</Td>
                  <Td>
                    <Badge v={badgeEtapa(n.etapa).v}>{rotuloEtapa(n.etapa)}</Badge>
                  </Td>
                  <Td className="whitespace-nowrap text-right tnum">{n.valor_estimado != null ? reais(Number(n.valor_estimado)) : '—'}</Td>
                  <Td className="text-right">
                    <Link href={`/painel/crm/${n.id}`} className="text-sm font-semibold text-verde-escuro hover:underline">
                      Abrir
                    </Link>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Tabela>
        </section>
      )}

      {h.perdidos.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500">
            Perdidos <span className="font-normal normal-case text-gray-400">({h.perdidos.length})</span>
          </h2>
          <Tabela>
            <thead>
              <tr>
                <Th>Perdido em</Th>
                <Th>Motivo</Th>
                <Th className="text-right">Valor</Th>
              </tr>
            </thead>
            <tbody>
              {h.perdidos.map((n) => (
                <tr key={n.id} className="border-b border-gray-100 last:border-0">
                  <Td className="whitespace-nowrap text-gray-600">{fmtData(n.perdido_em)}</Td>
                  <Td className="text-gray-700">{rotuloMotivo(n.motivo_perda)}</Td>
                  <Td className="whitespace-nowrap text-right tnum">{n.valor_estimado != null ? reais(Number(n.valor_estimado)) : '—'}</Td>
                </tr>
              ))}
            </tbody>
          </Tabela>
        </section>
      )}
    </div>
  )
}
