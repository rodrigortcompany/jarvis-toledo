// PILHA DE AVISOS DO CANTO SUPERIOR DIREITO.
//
// Dois avisos do mapa mental moram aqui, empilhados (não podem brigar pelo mesmo
// canto da tela):
//   1.3 — "PEDIDO XXXX PENDENTE DE LIBERAÇÃO" (financeiro/admin)
//   6.1 — pedidos saindo para entrega com pagamento em aberto (financeiro/admin)
//   6.2 — pop-up de saldo para o VENDEDOR responsável (só os pedidos dele)
//
// Server Component: as consultas rodam no servidor e o recorte por papel/vendedor
// vem do perfil autenticado — nada de esconder no CSS.

import { rotuloDocumento } from '@/domain/numeracao'
import Link from 'next/link'
import { db } from '@/lib/data'
import type { Perfil } from '@/lib/supabase/server'
import { saldoAReceber } from '@/domain/pagamento'
import { STATUS_EM_LOGISTICA, avisoFinanceiro, avisoVendedor, type PedidoSaindo } from '@/domain/aviso-saldo'
import { podeAprovarDesconto } from '@/domain/aprovacao-desconto'
import { aguardandoLiberacao } from '@/domain/crm'
import { AvisoDispensavel } from './aviso-dispensavel'

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

/** Papéis que liberam pedido / confirmam recebimento (mapa: financeiro, Kaique, Jefferson). */
function ehFinanceiro(papel: string): boolean {
  return papel === 'financeiro' || papel === 'admin'
}

// ── Consultas ───────────────────────────────────────────────────────────────

/**
 * Orçamentos com desconto acima da alçada esperando decisão (Rodrigo, 31/07/2026:
 * "eles precisam ser notificados"). A notificação mora aqui, na mesma pilha do
 * canto da tela, porque é onde o Kaique já olha — e-mail que ninguém abre não
 * destrava orçamento nenhum.
 */
async function descontosPendentes() {
  const { data } = await db()
    .from('toledo_pedidos')
    .select('id, numero, criado_em, desconto_solicitado_pct')
    .eq('desconto_aprovacao', 'PENDENTE')
    .order('desconto_solicitado_em', { ascending: true })
    .limit(20)
  return (data ?? []) as { id: string; numero: number; criado_em: string; desconto_solicitado_pct: number | null }[]
}

/**
 * Documentos aguardando liberação do financeiro (mapa 1.2/1.3).
 *
 * 🔴 REGRA (Rodrigo, 05/08/2026): "por que tá pendente de liberação? Sendo que
 * a liberação só deve ocorrer quando tiver na etapa GANHO."
 *
 * ⚠️ A consulta era só `.is('liberado_em', null)` — e ORÇAMENTO, POR DEFINIÇÃO,
 * tem `liberado_em` nulo. Ou seja: TODO orçamento do funil aparecia como
 * "pendente de liberação", inclusive o que a vendedora acabou de montar e ainda
 * nem mandou pro cliente.
 *
 * Não era só impreciso: com 2 mil orçamentos por mês, o aviso viraria 2 mil
 * avisos. O Kaique pararia de olhar a pilha, e o que está DE FATO travado —
 * a venda fechada esperando o financeiro — se perderia no meio do ruído. Aviso
 * que grita sempre não avisa nada.
 *
 * A regra certa já existia no sistema, em `situacaoLiberacao` (domain/crm):
 * só é AGUARDANDO quando a etapa é VENDIDO e ainda não houve liberação. Aqui
 * ela passa a valer também para o aviso.
 *
 * ⚠️ Documento SEM negócio ligado (importado do ERP antigo) fica de fora de
 * propósito: sem etapa, não há como saber se a venda foi fechada — e incluir
 * "por via das dúvidas" traria de volta exatamente o ruído que se está cortando.
 */
async function pendentesDeLiberacao() {
  // Negócio GANHO cujo documento ainda não foi liberado. A interseção é feita
  // pelo BANCO (`!inner` + `liberado_em is null`) — mesma consulta, letra por
  // letra, do cockpit e da tarja de Contas a receber. Três telas contando a
  // mesma coisa de jeitos diferentes é como o financeiro acaba com dois números
  // para a mesma pergunta, e nenhum dos dois parece errado.
  const { data } = await db()
    .from('toledo_negocios')
    .select('pedido_id, etapa, pedido:pedido_id!inner(id, numero, criado_em, liberado_em)')
    .eq('etapa', 'VENDIDO')
    .is('pedido.liberado_em', null)
    .limit(200)
  const ganhos = (data ?? []) as unknown as {
    pedido_id: string
    etapa: string
    pedido: { id: string; numero: number; criado_em: string; liberado_em: string | null }
  }[]

  // E quem DECIDE é o domínio, não o filtro. A regra mora em um lugar só.
  const etapaPorPedido = new Map(ganhos.map((g) => [g.pedido.id, g.etapa]))
  const aguardando = new Set(
    aguardandoLiberacao(
      ganhos.map((g) => ({ pedido_id: g.pedido.id, etapa: etapaPorPedido.get(g.pedido.id) ?? '', liberado_em: g.pedido.liberado_em })),
    ),
  )
  return ganhos
    .map((g) => g.pedido)
    .filter((p) => aguardando.has(p.id))
    .sort((a, b) => a.criado_em.localeCompare(b.criado_em))
    .slice(0, 20)
    .map(({ id, numero, criado_em }) => ({ id, numero, criado_em }))
}

/**
 * Pedidos que já estão em carga/rota e ainda têm saldo a receber.
 * Saldo vem do LEDGER (toledo_pedido_pagamentos), fonte única da verdade — não do
 * status_pagamento, que é só um rótulo.
 */
async function pedidosSaindoComSaldo(): Promise<PedidoSaindo[]> {
  const { data: romaneios } = await db()
    .from('toledo_romaneios')
    .select('id')
    .in('status', STATUS_EM_LOGISTICA)
  const romIds = (romaneios ?? []).map((r) => r.id as string)
  if (romIds.length === 0) return []

  const { data: vinculos } = await db()
    .from('toledo_romaneio_pedidos')
    .select('pedido_id')
    .in('romaneio_id', romIds)
  const pedidoIds = [...new Set((vinculos ?? []).map((v) => v.pedido_id as string))]
  if (pedidoIds.length === 0) return []

  const [{ data: peds }, { data: pagts }] = await Promise.all([
    db().from('toledo_pedidos').select('id, numero, criado_em, liberado_em, valor_total, vendedor_id, cliente:cliente_id(nome)').in('id', pedidoIds),
    db().from('toledo_pedido_pagamentos').select('pedido_id, valor').in('pedido_id', pedidoIds),
  ])

  const pagoPorPedido = new Map<string, number>()
  for (const p of pagts ?? []) {
    pagoPorPedido.set(p.pedido_id as string, (pagoPorPedido.get(p.pedido_id as string) ?? 0) + Number(p.valor))
  }

  type Linha = { id: string; numero: number; criado_em: string; liberado_em: string | null; valor_total: number | string; vendedor_id: string | null; cliente: { nome: string } | null }
  return ((peds ?? []) as unknown as Linha[]).map((p) => ({
    pedido_id: p.id,
    numero: p.numero,
    criado_em: p.criado_em,
    liberado_em: p.liberado_em,
    cliente: p.cliente?.nome ?? null,
    vendedor_id: p.vendedor_id,
    saldo: saldoAReceber(pagoPorPedido.get(p.id) ?? 0, Number(p.valor_total ?? 0)),
  }))
}

// ── Cartão de aviso ─────────────────────────────────────────────────────────

function Cartao({
  href,
  emoji,
  titulo,
  linha,
  tom,
}: {
  href: string
  emoji: string
  titulo: string
  linha: string
  tom: 'ambar' | 'vermelho'
}) {
  const cores =
    tom === 'ambar'
      ? 'border-amber-400 bg-amber-50 ring-amber-200 hover:bg-amber-100'
      : 'border-red-400 bg-red-50 ring-red-200 hover:bg-red-100'
  const textoTitulo = tom === 'ambar' ? 'text-amber-700' : 'text-red-700'
  const textoLinha = tom === 'ambar' ? 'text-amber-900' : 'text-red-900'

  return (
    <Link
      href={href}
      className={`pointer-events-auto flex max-w-[min(92vw,26rem)] items-center gap-2.5 rounded-xl border px-3.5 py-2 text-left shadow-lg ring-1 transition ${cores}`}
    >
      <span className="text-lg leading-none" aria-hidden>
        {emoji}
      </span>
      <span className="min-w-0">
        <span className={`block text-[11px] font-bold uppercase tracking-wide ${textoTitulo}`}>{titulo}</span>
        <span className={`block truncate text-sm font-bold ${textoLinha}`}>{linha}</span>
      </span>
    </Link>
  )
}

// ── Pilha ───────────────────────────────────────────────────────────────────

export default async function Avisos({ perfil }: { perfil: Perfil }) {
  const financeiro = ehFinanceiro(perfil.papel)
  const vendedor = perfil.papel === 'vendedor' || perfil.papel === 'admin'
  const aprovador = podeAprovarDesconto(perfil)
  if (!financeiro && !vendedor && !aprovador) return null

  const [liberacao, saindo, descontos] = await Promise.all([
    financeiro ? pendentesDeLiberacao() : Promise.resolve([]),
    financeiro || vendedor ? pedidosSaindoComSaldo() : Promise.resolve([]),
    aprovador ? descontosPendentes() : Promise.resolve([]),
  ])

  const cartoes: React.ReactNode[] = []

  // Desconto pendente vem PRIMEIRO na pilha: é o único aviso que trava outro
  // passo do fluxo (a liberação recusa enquanto ele existir).
  if (aprovador && descontos.length > 0) {
    const d = descontos[0]
    const resto = descontos.length - 1
    cartoes.push(
      <AvisoDispensavel key="desconto" id={`desconto:${descontos.length}:${d.id}`}>
        <Cartao
          href={`/painel/orcamentos/${d.id}`}
          emoji="✍️"
          tom="ambar"
          titulo={
            descontos.length === 1 ? 'Desconto aguardando você' : `${descontos.length} descontos aguardando você`
          }
          linha={`${rotuloDocumento({ numero: d.numero, criado_em: d.criado_em, liberado_em: null })}${
            d.desconto_solicitado_pct != null ? ` · ${d.desconto_solicitado_pct}%` : ''
          }${resto > 0 ? ` e mais ${resto}` : ''}`}
        />
      </AvisoDispensavel>,
    )
  }

  // 1.3 — pendente de liberação
  if (financeiro && liberacao.length > 0) {
    const resto = liberacao.length - 1
    cartoes.push(
      <AvisoDispensavel key="liberacao" id={`liberacao:${liberacao.length}:${liberacao[0].numero}`}>
        <Cartao
          // 🔴 Leva ONDE SE LIBERA, não onde o documento mora. Este card é do
          // financeiro e anuncia uma decisão; desde 13/08 essa decisão tem um
          // endereço só — a fila do cockpit. Apontar para a lista de orçamentos
          // custava quatro cliques (lista → abrir o ORC → link → cockpit) para
          // chegar no mesmo botão. Aviso que não leva à ação é só barulho.
          href="/painel/financeiro"
          emoji="⏳"
          tom="ambar"
          titulo={liberacao.length === 1 ? 'Pendente de liberação' : `${liberacao.length} pendentes de liberação`}
          linha={`${rotuloDocumento({ numero: liberacao[0].numero, criado_em: liberacao[0].criado_em, liberado_em: null })}${resto > 0 ? ` e mais ${resto}` : ''}`}
        />
      </AvisoDispensavel>,
    )
  }

  // 6.1 — financeiro: confirmar os recebimentos das entregas de hoje
  if (financeiro) {
    const a = avisoFinanceiro(saindo)
    if (a.pedidos.length > 0) {
      cartoes.push(
        <AvisoDispensavel key="fin-saldo" id={`fin-saldo:${a.pedidos.length}:${a.totalSaldo}`}>
          <Cartao
            href="/painel/financeiro/a-receber"
            emoji="💰"
            tom="vermelho"
            titulo={`${a.pedidos.length} ${a.pedidos.length === 1 ? 'entrega' : 'entregas'} com pagamento em aberto`}
            linha={`Confirmar ${BRL.format(a.totalSaldo)}`}
          />
        </AvisoDispensavel>,
      )
    }
  }

  // 6.2 — vendedor: cobrar o saldo do SEU cliente, com link direto pro pedido
  if (vendedor) {
    const a = avisoVendedor(saindo, perfil.user_id)
    if (a.pedidos.length > 0) {
      const p = a.pedidos[0]
      const resto = a.pedidos.length - 1
      cartoes.push(
        <AvisoDispensavel key="vend-saldo" id={`vend-saldo:${p.pedido_id}:${p.saldo}`}>
          <Cartao
            href={`/painel/pedidos/${p.pedido_id}`}
            emoji="📞"
            tom="vermelho"
            titulo="Cobre seu cliente — saiu para entrega"
            linha={`${rotuloDocumento({ numero: p.numero, criado_em: p.criado_em, liberado_em: p.liberado_em })}: falta ${BRL.format(p.saldo)}${resto > 0 ? ` · e mais ${resto}` : ''}`}
          />
        </AvisoDispensavel>,
      )
    }
  }

  if (cartoes.length === 0) return null

  return (
    <div className="pointer-events-none fixed right-3 top-3 z-50 flex flex-col items-end gap-2 lg:right-6 lg:top-4">
      {cartoes}
    </div>
  )
}
