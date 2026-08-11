// LISTA DE ORÇAMENTOS / PEDIDOS — a mesma tabela vista dos dois lados.
//
// REGRA (Rodrigo, 30/07/2026): "esses PEDIDOS se tornaram Orçamentos. E pedidos
// somente depois que aprovados pelo financeiro e enviado para PCP. E saem dos
// Orçamentos e vão para a aba Pedidos."
//
// ⚠️ Não criamos coluna nem numeração nova: o sinal já existia e é exatamente
// `liberado_em`. Orçamento é o registro sem liberação; pedido é o liberado. O
// 10007 continua sendo o 10007 — quem procura pelo número acha nos dois lados,
// e o histórico não se parte em duas vidas.
//
// Leitura: pcp, vendedor, financeiro (CONVENTIONS #1; admin sempre passa).
// UNIDADE: METRO LINEAR. "Não precisa ter área de largura, apenas comprimento —
// todas são metro linear" (Rodrigo, 04/08/2026). A largura é a mesma matéria
// prima em qualquer telha, então m² só confundia quem lê o orçamento.

import Link from 'next/link'
import { db, fmtData, fmtNum } from '@/lib/data'
import { Badge, Card, Tabela, Td, Th, Vazio, PageHeader } from '@/components/ui'
import { fmtDataSo, guardLeituraPedidos, ORIGEM_BADGE, PAGAMENTO_BADGE } from '@/app/painel/pedidos/shared'
import { FiltrosLista } from '@/app/painel/pedidos/filtros-lista'
import { comprimentoTotal } from '@/domain/area'
import { filtrarClientes } from '@/domain/busca-cliente'
import { hrefDocumento, rotuloDocumento } from '@/domain/numeracao'
import { escopoCarteira, vendedorasDaUrl } from '@/domain/carteira'
import { paginar } from '@/domain/paginacao'
import { BarraPaginacao } from '@/components/paginacao'
import { AvisoDeRota } from '@/components/aviso'
import { intervaloPeriodo } from '@/domain/dashboard'
import { hojeSP } from '@/domain/kanban'
import { FiltroPeriodoPills } from '@/components/filtro-periodo'
import { FiltroVendedora as FiltroVendedoraLista } from '@/app/painel/dashboards/filtro-vendedora'

export type ModoLista = 'ORCAMENTO' | 'PEDIDO'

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
  liberado_em: string | null
  previsao_entrega: string | null
  valor_total: number
  nf_numero: string | null
  nf_status: string
}

interface ItemLinha {
  pedido_id: string
  area_m2: number
  produto: { nome: string } | null
  medidas: {
    quantidade: number
    comprimento_m: number | string
    pingadeira: boolean
    pingadeira_tamanho_cm: number | string | null
    remonte: boolean
    remonte_posicao: string | null
    remonte_tamanho_cm: number | string | null
  }[]
}

const COPY: Record<ModoLista, { titulo: string; sub: string; vazio: string; base: string; termo: string }> = {
  ORCAMENTO: {
    titulo: 'Orçamentos',
    sub: 'Ainda não aprovados — viram Pedido quando o financeiro liberar para o PCP',
    vazio: 'Nenhum orçamento ainda — crie um manual ou importe o PDF do ERP.',
    base: '/painel/orcamentos',
    termo: 'orçamento(s)',
  },
  PEDIDO: {
    titulo: 'Pedidos',
    sub: 'Aprovados pelo financeiro e liberados para o PCP',
    vazio: 'Nenhum pedido ainda — um orçamento vira pedido quando o financeiro libera.',
    base: '/painel/pedidos',
    termo: 'pedido(s)',
  },
}

export async function ListaPedidos({
  modo,
  sp,
}: {
  modo: ModoLista
  sp: {
    q?: string
    status?: string
    origem?: string
    ok?: string
    erro?: string
    periodo?: string
    de?: string
    ate?: string
    vendedora?: string
    vendedoras?: string
    pagina?: string
  }
}) {
  const { perfil } = await guardLeituraPedidos()
  const copy = COPY[modo]
  const q = (sp.q ?? '').trim()
  const status = ['PENDENTE', 'PARCIAL', 'PAGO'].includes(sp.status ?? '') ? sp.status! : ''
  const origem = ['MANUAL', 'CRM', 'IMPORTADO_PDF'].includes(sp.origem ?? '') ? sp.origem! : ''

  let query = db()
    .from('toledo_pedidos')
    .select(
      'id, numero, origem, status_pagamento, cliente_retira, prioridade, criado_em, vendido_em, liberado_em, previsao_entrega, valor_total, nf_numero, nf_status, cliente:toledo_clientes(nome)',
      // `count: exact` traz o TOTAL que casa com o filtro, não o tamanho da
      // página. É o que faz o rodapé dizer a verdade — antes ele mostrava
      // "200 orçamentos" e aquilo parecia o mês inteiro (Rodrigo: são 2 mil/mês).
      { count: 'exact' },
    )
    .order('criado_em', { ascending: false })

  // O corte que separa as duas abas.
  query = modo === 'PEDIDO' ? query.not('liberado_em', 'is', null) : query.is('liberado_em', null)

  // CARTEIRA: vendedora só lista o que é dela (Rodrigo, 04/08/2026). O filtro é
  // no BANCO, não na renderização — esconder no JSX deixaria os dados chegarem
  // ao navegador e a contagem do rodapé continuaria denunciando o resto.
  const escopo = escopoCarteira(perfil)
  if (escopo) query = query.eq('vendedor_id', escopo)

  // PERÍODO (Rodrigo, 04/08/2026) — recorta pela data que a coluna da lista já
  // mostra: liberação no caso de PEDIDO, criação no caso de ORÇAMENTO. Filtrar
  // por outra data faria a linha sumir sem o número da tela explicar por quê.
  const range = intervaloPeriodo(sp.periodo ?? 'tudo', hojeSP(), sp.de, sp.ate)
  const campoData = modo === 'PEDIDO' ? 'liberado_em' : 'criado_em'
  if (range.tipo !== 'tudo') {
    query = query.gte(campoData, `${range.inicio}T00:00:00-03:00`).lt(campoData, `${range.fim}T00:00:00-03:00`)
  }

  // VENDEDORA — só a gestão escolhe; a vendedora já está presa à própria
  // carteira pela linha acima, e o `escopo` vence o parâmetro da URL.
  //
  // ⚠️ Lê pelo MESMO helper que o filtro escreve. Em 11/08/2026 o componente
  // passou a gravar `?vendedoras=a,b` (seleção múltipla) e esta tela ainda lia
  // `?vendedora=` no singular: o botão diria "2 selecionadas" e a lista viria
  // inteira, sem filtrar nada — filtro que mente é pior que filtro que não
  // existe. `vendedorasDaUrl` aceita os dois formatos e devolve [] para "todas".
  const filtroVendedoras = escopo ? [] : vendedorasDaUrl(sp)
  if (filtroVendedoras.length > 0) query = query.in('vendedor_id', filtroVendedoras)

  if (status) query = query.eq('status_pagamento', status)
  if (origem) query = query.eq('origem', origem)

  if (q) {
    // Busca por nome OU telefone, ignorando máscara — a mesma regra do funil
    // (domain/busca-cliente). Filtrar em memória é de propósito: "999090592"
    // não casa com "19 99909-0592" gravado no banco, e o ilike do PostgREST
    // não sabe tirar máscara de um text[].
    const { data: clientesData } = await db().from('toledo_clientes').select('id, nome, telefones').limit(2000)
    const ids = filtrarClientes(clientesData ?? [], q).map((c) => c.id)
    const ehNumero = /^\d+$/.test(q)

    // A busca aceita o número do DOCUMENTO ou o da NOTA FISCAL — é assim que o
    // financeiro acha o pedido quando o cliente liga citando a nota (Rodrigo,
    // 04/08/2026). Com 2 mil orçamentos/mês, achar pelo número é o caminho.
    if (ehNumero && ids.length > 0) {
      query = query.or(`numero.eq.${Number(q)},nf_numero.eq.${q},cliente_id.in.(${ids.join(',')})`)
    } else if (ehNumero) {
      query = query.or(`numero.eq.${Number(q)},nf_numero.eq.${q}`)
    } else if (ids.length > 0) {
      query = query.in('cliente_id', ids)
    } else {
      query = query.eq('id', '00000000-0000-0000-0000-000000000000')
    }
  }

  // Vendedoras do filtro — só a gestão vê o select, então só ela paga a query.
  const vendedoras = escopo
    ? []
    : (((await db().from('toledo_profiles').select('user_id, nome').eq('ativo', true).order('nome')).data ?? []) as {
        user_id: string
        nome: string
      }[])

  // DUAS PASSADAS de propósito: a primeira só conta (range vazio, payload
  // mínimo) para descobrir em quantas páginas o filtro cabe; a segunda busca a
  // página certa. Sem contar antes, `?pagina=99` num filtro de 3 resultados
  // devolveria tela vazia — que se lê como "não achou nada".
  const { count: totalFiltrado } = await query.range(0, 0)
  const pag = paginar(sp.pagina, totalFiltrado ?? 0)
  const { data: pedidosData } = await query.range(pag.de, pag.ate)
  const pedidos = (pedidosData ?? []) as unknown as PedidoLinha[]

  // Itens (produtos, m², telhas) por registro
  const porPedido = new Map<string, { produtos: string[]; metros: number; telhas: number }>()
  if (pedidos.length > 0) {
    const { data: itensData } = await db()
      .from('toledo_itens_pedido')
      .select(
        `pedido_id, area_m2, produto:toledo_produtos(nome),
         medidas:toledo_medidas(quantidade, comprimento_m, pingadeira, pingadeira_tamanho_cm,
                                remonte, remonte_posicao, remonte_tamanho_cm)`,
      )
      .in(
        'pedido_id',
        pedidos.map((p) => p.id),
      )
    for (const item of (itensData ?? []) as unknown as ItemLinha[]) {
      const acc = porPedido.get(item.pedido_id) ?? { produtos: [], metros: 0, telhas: 0 }
      const nome = item.produto?.nome
      if (nome && !acc.produtos.includes(nome)) acc.produtos.push(nome)
      // METRO LINEAR é a unidade de venda (Rodrigo: "não precisa ter área de
      // largura, apenas comprimento — todas são metro linear"). Usa a MESMA
      // função do preço, então pingadeira e remonte entram aqui também.
      acc.metros += comprimentoTotal(
        (item.medidas ?? []).map((m) => ({
          quantidade: Number(m.quantidade),
          comprimento_m: Number(m.comprimento_m),
          pingadeira: m.pingadeira,
          pingadeira_tamanho_cm: m.pingadeira_tamanho_cm != null ? Number(m.pingadeira_tamanho_cm) : null,
          remonte: m.remonte,
          remonte_posicao: m.remonte_posicao,
          remonte_tamanho_cm: m.remonte_tamanho_cm,
        })),
      )
      acc.telhas += (item.medidas ?? []).reduce((a, m) => a + Number(m.quantidade), 0)
      porPedido.set(item.pedido_id, acc)
    }
  }

  const linkBtn = 'inline-flex items-center rounded-lg px-3.5 py-2 text-sm font-semibold transition'

  return (
    <>
      <PageHeader
        titulo={copy.titulo}
        sub={copy.sub}
        acoes={
          // Só o orçamento se cria. Pedido ninguém digita: ele nasce da liberação.
          modo === 'ORCAMENTO' ? (
            <>
              <Link
                href="/painel/orcamentos/importar"
                className={`${linkBtn} bg-white text-gray-700 border border-gray-300 hover:bg-gray-50`}
              >
                Importar PDF do ERP
              </Link>
              <Link href="/painel/orcamentos/novo" className={`${linkBtn} bg-verde text-white hover:bg-verde-escuro`}>
                + Novo orçamento
              </Link>
            </>
          ) : null
        }
      />

      <AvisoDeRota ok={sp.ok} erro={sp.erro} />

      <Card className="mb-4 p-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <FiltroPeriodoPills intervaloRotulo={range.tipo === 'tudo' ? undefined : range.rotulo} />
          {!escopo && <FiltroVendedoraLista vendedoras={vendedoras} />}
        </div>
      </Card>

      <FiltrosLista base={copy.base} inicial={{ q, status, origem }} />

      {pedidos.length === 0 ? (
        <Card>
          <Vazio msg={q || status || origem ? `Nenhum ${modo === 'PEDIDO' ? 'pedido' : 'orçamento'} com esses filtros.` : copy.vazio} />
        </Card>
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Nº</Th>
              <Th>Cliente</Th>
              <Th>Produto(s)</Th>
              <Th className="text-right">Metros</Th>
              <Th className="text-right">Valor</Th>
              <Th className="text-right">Telhas</Th>
              <Th>Pagamento</Th>
              <Th>NF</Th>
              <Th>Origem</Th>
              <Th>{modo === 'PEDIDO' ? 'Liberado' : 'Criado'}</Th>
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
                    {/* ORC abre em /painel/orcamentos, PEDIDO em /painel/pedidos:
                        a rota segue o que o documento é (domain/numeracao). */}
                    <Link href={hrefDocumento(p)} className="text-verde hover:underline">
                      {/* ORC até liberar, PEDIDO depois — mesmo número (domain/numeracao). */}
                      {rotuloDocumento(p)}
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
                  <Td className="text-right font-semibold whitespace-nowrap">{fmtNum(agg?.metros ?? 0)}</Td>
                  {/* VALOR (Rodrigo, 04/08/2026: "preciso de um campo de valor
                      aqui"). É o valor_total gravado — o mesmo que o financeiro
                      cobra —, não um recálculo da tela: dois números para a
                      mesma venda foi o bug mais caro deste sistema. */}
                  <Td className="text-right font-bold whitespace-nowrap text-verde-escuro">
                    R$ {fmtNum(Number(p.valor_total ?? 0))}
                  </Td>
                  <Td className="text-right whitespace-nowrap">{fmtNum(agg?.telhas ?? 0, 0)}</Td>
                  <Td>
                    <Badge v={pag.v}>{pag.label}</Badge>
                  </Td>
                  <Td className="whitespace-nowrap">
                    {p.nf_numero ? (
                      <span className="font-semibold text-gray-700">{p.nf_numero}</span>
                    ) : (
                      <span className="text-gray-300">—</span>
                    )}
                  </Td>
                  <Td>
                    <Badge v={ori.v}>{ori.label}</Badge>
                  </Td>
                  <Td className="whitespace-nowrap text-gray-500">
                    {fmtData(modo === 'PEDIDO' ? (p.liberado_em ?? p.criado_em) : (p.vendido_em ?? p.criado_em))}
                  </Td>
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
      {/* ⚠️ Metros e R$ são DESTA PÁGINA, e o texto diz isso. Antes o rodapé
          somava as 200 linhas carregadas e parecia o total do filtro — número
          que ninguém conferia e que estava errado por um fator de dez. */}
      <p className="text-xs text-gray-400 mt-3">
        Nesta página: {fmtNum([...porPedido.values()].reduce((a, x) => a + x.metros, 0))} metros ·{' '}
        <strong className="text-verde-escuro">
          R$ {fmtNum(pedidos.reduce((a, p) => a + Number(p.valor_total ?? 0), 0))}
        </strong>{' '}
        somados
      </p>

      <BarraPaginacao p={pag} base={copy.base} filtros={sp} termo={copy.termo} />
    </>
  )
}
