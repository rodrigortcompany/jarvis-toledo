// COMERCIAL › CLIENTES — a carteira de clientes ganhos de cada vendedora.
//
// Rodrigo, 15/09/2026: "Precisa de uma aba Clientes (em Comercial) e cada
// vendedora vê somente os seus Clientes cadastrados (apenas quando se tornam
// Clientes Ganhos) tem que ter onde ver isso... e ver todo histórico de cada
// cliente (compras, datas, valor vendido, etc)."
//
// Quem é cliente ganho, de quem ele é e o que somar: `domain/clientes-ganhos`.
// Aqui só as leituras. ⚠️ O filtro por vendedora acontece NO SERVIDOR, antes de
// renderizar — a vendedora nunca recebe o cliente da colega, nem escondido.

import Link from 'next/link'
import { db, fmtData, fmtNum } from '@/lib/data'
import { Btn, Card, Input, Kpi, PageHeader, Select, Tabela, Td, Th, Vazio } from '@/components/ui'
import { escopoVendedor, guardCRM } from '@/app/painel/crm/shared'
import { vendedorasDaUrl } from '@/domain/carteira'
import { carteiraDeClientes, type ClienteBase, type NegocioDoCliente, type PedidoDoCliente } from '@/domain/clientes-ganhos'

/** `.in()` em lotes: lista de ids longa estoura a URL do PostgREST. */
async function emLotes<T>(ids: string[], ler: (lote: string[]) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>): Promise<T[]> {
  const saida: T[] = []
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await ler(ids.slice(i, i + 150))
    if (error) throw new Error(error.message)
    saida.push(...((data ?? []) as T[]))
  }
  return saida
}

export default async function ClientesGanhosPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; vendedora?: string; vendedoras?: string }>
}) {
  const { perfil } = await guardCRM()
  const sp = await searchParams
  const escopo = escopoVendedor(perfil)
  const gestao = escopo == null

  // Só negócios GANHOS — é o que faz alguém ser cliente aqui.
  const { data: ganhos, error } = await db()
    .from('toledo_negocios')
    .select('id, cliente_id, vendedor_id, etapa, ganho_em, perdido_em, motivo_perda, criado_em, valor_estimado, pedido_id')
    .not('ganho_em', 'is', null)
    .not('cliente_id', 'is', null)
    .limit(10000)
  if (error) throw new Error(`Não consegui ler as vendas ganhas: ${error.message}`)
  const negocios = (ganhos ?? []) as NegocioDoCliente[]

  const clienteIds = [...new Set(negocios.map((n) => n.cliente_id))]
  const pedidoIds = [...new Set(negocios.map((n) => n.pedido_id).filter((id): id is string => Boolean(id)))]
  const [clientes, pedidos, perfis] = await Promise.all([
    emLotes<ClienteBase>(clienteIds, (lote) => db().from('toledo_clientes').select('id, nome, telefones, vendedor_dono_id').in('id', lote)),
    emLotes<PedidoDoCliente>(pedidoIds, (lote) => db().from('toledo_pedidos').select('id, numero, criado_em, liberado_em, valor_total, status_pagamento').in('id', lote)),
    db().from('toledo_profiles').select('user_id, nome, papel, ativo').order('nome'),
  ])
  const nomeDe = new Map(((perfis.data ?? []) as { user_id: string; nome: string }[]).map((p) => [p.user_id, p.nome]))
  const vendedorasDoFiltro = ((perfis.data ?? []) as { user_id: string; nome: string; papel: string; ativo: boolean }[]).filter((p) => p.ativo && p.papel === 'vendedor')

  const filtro = gestao ? vendedorasDaUrl(sp) : []
  const busca = String(sp.q ?? '').trim()
  const lista = carteiraDeClientes({ clientes, negocios, pedidos, escopo, vendedoras: filtro, busca })

  const totalVendido = lista.reduce((a, c) => a + c.totalComprado, 0)
  const totalCompras = lista.reduce((a, c) => a + c.compras, 0)
  const reais = (n: number) => `R$ ${fmtNum(n)}`
  const temFiltro = Boolean(busca || filtro.length)

  return (
    <div>
      <PageHeader
        titulo="Clientes"
        sub={gestao ? 'Clientes que já compraram — de todas as vendedoras' : 'Seus clientes que já compraram — cada venda ganha, com o histórico'}
      />

      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Kpi titulo="Clientes" valor={String(lista.length)} sub={temFiltro ? 'no filtro' : undefined} v="verde" />
        <Kpi titulo="Total vendido" valor={reais(totalVendido)} sub={`${totalCompras} ${totalCompras === 1 ? 'compra' : 'compras'}`} />
        <Kpi titulo="Ticket médio" valor={totalCompras > 0 ? reais(totalVendido / totalCompras) : '—'} sub="por compra" />
      </div>

      <Card className="mb-6 p-4">
        <form method="get" action="/painel/crm/clientes" className="flex flex-wrap items-end gap-2">
          <label className="block min-w-[14rem] flex-1">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-500">Buscar</span>
            <Input name="q" defaultValue={busca} placeholder="Nome ou telefone" />
          </label>
          {gestao && (
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-500">Vendedora</span>
              <Select name="vendedora" defaultValue={filtro[0] ?? ''} className="w-56">
                <option value="">Todas as vendedoras</option>
                {vendedorasDoFiltro.map((v) => (
                  <option key={v.user_id} value={v.user_id}>
                    {v.nome}
                  </option>
                ))}
              </Select>
            </label>
          )}
          <Btn variante="secundario">Filtrar</Btn>
          {temFiltro && (
            <Link
              href="/painel/crm/clientes"
              className="inline-block rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
            >
              Limpar
            </Link>
          )}
        </form>
      </Card>

      {lista.length === 0 ? (
        <Card className="p-4">
          <Vazio
            msg={
              temFiltro
                ? 'Nenhum cliente encontrado com esse filtro.'
                : gestao
                  ? 'Nenhum cliente ganho ainda. Um cliente aparece aqui quando a venda dele é marcada como Ganho.'
                  : 'Você ainda não tem clientes ganhos. Quando marcar uma venda como Ganho, o cliente aparece aqui.'
            }
          />
        </Card>
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Cliente</Th>
              <Th>Telefone</Th>
              {gestao && <Th>Vendedora responsável</Th>}
              <Th className="text-right">Compras</Th>
              <Th className="text-right">Total comprado</Th>
              <Th className="text-right">Ticket médio</Th>
              <Th>Última compra</Th>
            </tr>
          </thead>
          <tbody>
            {lista.map((c) => (
              <tr key={c.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50/60">
                <Td className="font-semibold">
                  <Link href={`/painel/crm/clientes/${c.id}`} className="text-grafite hover:text-verde-escuro hover:underline">
                    {c.nome}
                  </Link>
                </Td>
                <Td className="whitespace-nowrap text-gray-600">{c.telefone ?? '—'}</Td>
                {gestao && (
                  <Td>
                    {/* A dona em selo, não em cinza (Rodrigo, 15/09/2026: "mais destacado
                        quem é a vendedora responsável"). */}
                    {c.donaId ? (
                      <span className="inline-flex whitespace-nowrap rounded-full bg-verde-claro px-2.5 py-0.5 text-xs font-bold text-verde-escuro">
                        {nomeDe.get(c.donaId) ?? 'Vendedora sem cadastro'}
                      </span>
                    ) : (
                      <span className="inline-flex whitespace-nowrap rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">Sem responsável</span>
                    )}
                  </Td>
                )}
                <Td className="text-right tnum">{c.compras}</Td>
                <Td className="whitespace-nowrap text-right font-semibold tnum text-verde-escuro">{reais(c.totalComprado)}</Td>
                <Td className="whitespace-nowrap text-right tnum text-gray-600">{reais(c.ticketMedio)}</Td>
                <Td className="whitespace-nowrap text-gray-600">{fmtData(c.ultimaCompra)}</Td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      )}
    </div>
  )
}
