// PEDIDOS — lista com filtros (nº/cliente/status de pagamento) e busca.
// Leitura: pcp, vendedor, financeiro (CONVENTIONS #1; admin sempre passa).
// m² é a moeda universal: a lista mostra m² e telhas por pedido (PLANO 0.3).

import Link from 'next/link'
import { db, fmtData, fmtNum } from '@/lib/data'
import { Badge, Btn, Card, Input, Select, Tabela, Td, Th, Vazio, PageHeader } from '@/components/ui'
import { fmtDataSo, guardLeituraPedidos, ORIGEM_BADGE, PAGAMENTO_BADGE } from '@/app/painel/pedidos/shared'

interface PedidoLinha {
  id: string
  numero: number
  cliente: { nome: string } | null
  origem: string
  status_pagamento: string
  cliente_retira: boolean
  prioridade: boolean
  criado_em: string
  vendido_em: string | null
  previsao_entrega: string | null
  valor_total: number
}

interface ItemLinha {
  pedido_id: string
  area_m2: number
  produto: { nome: string } | null
  medidas: { quantidade: number }[]
}

export default async function PedidosPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; origem?: string; ok?: string; erro?: string }>
}) {
  await guardLeituraPedidos()
  const sp = await searchParams
  const q = (sp.q ?? '').trim()
  const status = ['PENDENTE', 'PARCIAL', 'PAGO'].includes(sp.status ?? '') ? sp.status! : ''
  const origem = ['MANUAL', 'CRM', 'IMPORTADO_PDF'].includes(sp.origem ?? '') ? sp.origem! : ''

  let query = db()
    .from('toledo_pedidos')
    .select(
      'id, numero, origem, status_pagamento, cliente_retira, prioridade, criado_em, vendido_em, previsao_entrega, valor_total, cliente:toledo_clientes(nome)',
    )
    .order('criado_em', { ascending: false })
    .limit(200)

  if (status) query = query.eq('status_pagamento', status)
  if (origem) query = query.eq('origem', origem)
  if (q) {
    if (/^\d+$/.test(q)) {
      query = query.eq('numero', Number(q))
    } else {
      const { data: clientes } = await db().from('toledo_clientes').select('id').ilike('nome', `%${q}%`).limit(100)
      const ids = (clientes ?? []).map((c) => c.id)
      query = ids.length > 0 ? query.in('cliente_id', ids) : query.eq('id', '00000000-0000-0000-0000-000000000000')
    }
  }

  const { data: pedidosData } = await query
  const pedidos = (pedidosData ?? []) as unknown as PedidoLinha[]

  // Itens (produtos, m², telhas) por pedido
  const porPedido = new Map<string, { produtos: string[]; area: number; telhas: number }>()
  if (pedidos.length > 0) {
    const { data: itensData } = await db()
      .from('toledo_itens_pedido')
      .select('pedido_id, area_m2, produto:toledo_produtos(nome), medidas:toledo_medidas(quantidade)')
      .in('pedido_id', pedidos.map((p) => p.id))
    for (const item of (itensData ?? []) as unknown as ItemLinha[]) {
      const acc = porPedido.get(item.pedido_id) ?? { produtos: [], area: 0, telhas: 0 }
      const nome = item.produto?.nome
      if (nome && !acc.produtos.includes(nome)) acc.produtos.push(nome)
      acc.area += Number(item.area_m2)
      acc.telhas += (item.medidas ?? []).reduce((a, m) => a + Number(m.quantidade), 0)
      porPedido.set(item.pedido_id, acc)
    }
  }

  const linkBtn = 'inline-flex items-center rounded-lg px-3.5 py-2 text-sm font-semibold transition'

  return (
    <>
      <PageHeader
        titulo="Pedidos"
        sub="Comercial → PCP: pagamento é o gate da fila de produção"
        acoes={
          <>
            <Link href="/painel/pedidos/importar" className={`${linkBtn} bg-white text-gray-700 border border-gray-300 hover:bg-gray-50`}>
              Importar PDF do ERP
            </Link>
            <Link href="/painel/pedidos/novo" className={`${linkBtn} bg-verde text-white hover:bg-verde-escuro`}>
              + Novo pedido
            </Link>
          </>
        }
      />

      {sp.ok && <Card className="p-3 mb-4 border-green-300 bg-green-50 text-sm text-green-800">{sp.ok}</Card>}
      {sp.erro && <Card className="p-3 mb-4 border-red-300 bg-red-50 text-sm text-red-800">{sp.erro}</Card>}

      {/* Filtros (GET — Server Component puro) */}
      <form method="get" className="flex flex-wrap items-end gap-3 mb-4">
        <div className="w-64">
          <span className="block text-xs font-semibold text-gray-500 mb-1">Busca (nº ou cliente)</span>
          <Input name="q" defaultValue={q} placeholder="13315 ou nome do cliente" />
        </div>
        <div className="w-44">
          <span className="block text-xs font-semibold text-gray-500 mb-1">Pagamento</span>
          <Select name="status" defaultValue={status}>
            <option value="">Todos</option>
            <option value="PENDENTE">Pendente</option>
            <option value="PARCIAL">Parcial</option>
            <option value="PAGO">Pago</option>
          </Select>
        </div>
        <div className="w-44">
          <span className="block text-xs font-semibold text-gray-500 mb-1">Origem</span>
          <Select name="origem" defaultValue={origem}>
            <option value="">Todas</option>
            <option value="MANUAL">Manual</option>
            <option value="IMPORTADO_PDF">Importado PDF</option>
            <option value="CRM">CRM</option>
          </Select>
        </div>
        <Btn variante="secundario">Filtrar</Btn>
        {(q || status || origem) && (
          <Link href="/painel/pedidos" className="text-sm text-gray-500 hover:text-gray-700 underline pb-2.5">
            Limpar
          </Link>
        )}
      </form>

      {pedidos.length === 0 ? (
        <Card>
          <Vazio msg={q || status || origem ? 'Nenhum pedido com esses filtros.' : 'Nenhum pedido ainda — crie um manual ou importe o PDF do ERP.'} />
        </Card>
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Nº</Th>
              <Th>Cliente</Th>
              <Th>Produto(s)</Th>
              <Th className="text-right">m²</Th>
              <Th className="text-right">Telhas</Th>
              <Th>Pagamento</Th>
              <Th>Origem</Th>
              <Th>Criado</Th>
              <Th>Previsão</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {pedidos.map((p) => {
              const agg = porPedido.get(p.id)
              const pag = PAGAMENTO_BADGE[p.status_pagamento] ?? { label: p.status_pagamento, v: 'cinza' as const }
              const ori = ORIGEM_BADGE[p.origem] ?? { label: p.origem, v: 'cinza' as const }
              return (
                <tr key={p.id} className="hover:bg-gray-50">
                  <Td className="font-bold whitespace-nowrap">
                    <Link href={`/painel/pedidos/${p.id}`} className="text-verde hover:underline">
                      {p.numero}
                    </Link>
                    {p.prioridade && (
                      <Badge v="laranja" className="ml-2">
                        Prioridade
                      </Badge>
                    )}
                  </Td>
                  <Td>
                    {p.cliente?.nome ?? '—'}
                    {p.cliente_retira && (
                      <Badge v="roxo" className="ml-2">
                        Retira
                      </Badge>
                    )}
                  </Td>
                  <Td className="max-w-64">
                    <span className="line-clamp-2">{agg?.produtos.join(' · ') || '—'}</span>
                  </Td>
                  <Td className="text-right font-semibold whitespace-nowrap">{fmtNum(agg?.area ?? 0)}</Td>
                  <Td className="text-right whitespace-nowrap">{fmtNum(agg?.telhas ?? 0, 0)}</Td>
                  <Td>
                    <Badge v={pag.v}>{pag.label}</Badge>
                  </Td>
                  <Td>
                    <Badge v={ori.v}>{ori.label}</Badge>
                  </Td>
                  <Td className="whitespace-nowrap text-gray-500">{fmtData(p.vendido_em ?? p.criado_em)}</Td>
                  <Td className="whitespace-nowrap text-gray-500">{fmtDataSo(p.previsao_entrega)}</Td>
                  <Td className="whitespace-nowrap">
                    <Link href={`/pdf-producao/${p.id}`} className="text-sm text-gray-500 hover:text-verde underline">
                      PDF
                    </Link>
                  </Td>
                </tr>
              )
            })}
          </tbody>
        </Tabela>
      )}
      <p className="text-xs text-gray-400 mt-3">
        {pedidos.length} pedido(s){pedidos.length === 200 ? ' — mostrando os 200 mais recentes; refine a busca' : ''} ·{' '}
        {fmtNum([...porPedido.values()].reduce((a, x) => a + x.area, 0))} m² somados
      </p>
    </>
  )
}
