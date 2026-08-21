// Financeiro → Cockpit do Dono (raiz). Leitura de 30 segundos: caixa, a receber,
// a pagar, resultado do mês e alertas — consolidando os módulos da Onda 1.

import Link from 'next/link'
import { db, fmtData, fmtNum } from '@/lib/data'
import { Badge, Card, Kpi, PageHeader } from '@/components/ui'
import { guardFinanceiro } from '@/app/painel/financeiro/shared'
import { liberarPedido } from '@/app/painel/pedidos/actions'
import { RegistrarRecebimento } from '@/app/painel/financeiro/registrar-recebimento'
import { diaSP, custoEfetivo } from '@/app/painel/estoque/apoio'
import { saldoConta, saldoConsolidado, type MovimentoCaixa } from '@/domain/tesouraria'
import { conferirEntrada, saldoAReceber, somaPagamentos } from '@/domain/pagamento'
import { bloqueiaLiberacao, type EstadoAprovacao } from '@/domain/aprovacao-desconto'
import { aguardandoLiberacao } from '@/domain/crm'
import { saldoAPagar, resumoAgenda, totalEmAberto, type TituloResumo } from '@/domain/conta-pagar'
import { agingPedidos, totalVencido } from '@/domain/recebivel'
import { resumoMensal, queimaMedia, runwayMeses, mesesSequencia, shiftMes, type Lancamento } from '@/domain/fluxo-caixa'
import { cmvTotal, type LinhaConsumo } from '@/domain/cmv'
import { montarDRE } from '@/domain/dre'
import { rotuloDocumento } from '@/domain/numeracao'
import { noPeriodo } from '@/domain/competencia'

const reais = (v: number) => `R$ ${fmtNum(v, 0)}`
const MES_ABREV = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const rotuloMes = (mes: string) => `${MES_ABREV[Number(mes.split('-')[1]) - 1]}/${mes.split('-')[0]}`

export default async function CockpitFinanceiro() {
  await guardFinanceiro()
  const hoje = diaSP()
  const mes = hoje.slice(0, 7)
  const proximo = shiftMes(mes, 1)
  const inicioISO = `${mes}-01T00:00:00-03:00`
  const proximoISO = `${proximo}-01T00:00:00-03:00`
  const ini = new Date(inicioISO).getTime()
  const fim = new Date(proximoISO).getTime()
  const inicioD = `${mes}-01`
  const proximoD = `${proximo}-01`
  const seisMesesISO = `${shiftMes(mes, -5)}-01T00:00:00-03:00`

  const [contasRes, movsRes, titRes, titPagRes, pedRes, pagRes, recRes, consumoRes, matsRes, planoRes] = await Promise.all([
    db().from('toledo_fin_contas_bancarias').select('id, saldo_inicial, ativo'),
    db().from('toledo_fin_movimentos_caixa').select('conta_bancaria_id, tipo, valor, data, origem_tipo').gte('data', shiftMes(mes, -5) + '-01').limit(20000),
    db().from('toledo_fin_titulos_pagar').select('id, valor, vencimento, competencia, conta_id, status').neq('status', 'CANCELADO').limit(20000),
    db().from('toledo_fin_pagamentos').select('titulo_id, valor').limit(20000),
    // Só PEDIDO (liberado) entra em carteira, receita e a receber. Orçamento
    // nasce PENDENTE com saldo integral: sem este corte, o Jefferson cobrava
    // cliente que nunca fechou e o mês fechava com receita que não existe.
    db().from('toledo_pedidos').select('id, valor_total, valor_produtos, valor_frete, status_pagamento, previsao_entrega, vendido_em, liberado_em, criado_em').not('liberado_em', 'is', null).limit(5000),
    db().from('toledo_pedido_pagamentos').select('pedido_id, valor, data').limit(20000),
    db().from('toledo_fin_recebiveis').select('pedido_id, vencimento_previsto, status').limit(20000),
    db().from('toledo_movimentacao_estoque').select('material_id, qtd, custo_unit_snapshot').eq('tipo', 'CONSUMO').gte('ts', inicioISO).lt('ts', proximoISO).limit(20000),
    db().from('toledo_materiais').select('id, custo_medio, custo_referencia'),
    db().from('toledo_fin_plano_contas').select('id, grupo'),
  ])

  // ── Caixa (tesouraria) ──
  const contas = (contasRes.data ?? []) as unknown as { id: string; saldo_inicial: number | string; ativo: boolean }[]
  const movs = (movsRes.data ?? []) as unknown as { conta_bancaria_id: string; tipo: 'ENTRADA' | 'SAIDA'; valor: number; data: string | null; origem_tipo: string }[]
  const movPorConta = new Map<string, MovimentoCaixa[]>()
  for (const m of movs) {
    const l = movPorConta.get(m.conta_bancaria_id) ?? []
    l.push({ tipo: m.tipo, valor: Number(m.valor) })
    movPorConta.set(m.conta_bancaria_id, l)
  }
  const saldoCaixa = saldoConsolidado(contas.filter((c) => c.ativo).map((c) => saldoConta(Number(c.saldo_inicial), movPorConta.get(c.id) ?? [])))

  // ── A pagar ──
  const pagoTitulo = new Map<string, number>()
  for (const p of (titPagRes.data ?? []) as unknown as { titulo_id: string; valor: number }[]) pagoTitulo.set(p.titulo_id, (pagoTitulo.get(p.titulo_id) ?? 0) + Number(p.valor))
  const titulos = (titRes.data ?? []) as unknown as { id: string; valor: number | string; vencimento: string; competencia: string | null; conta_id: string | null; status: 'ABERTO' | 'PARCIAL' | 'PAGO' | 'CANCELADO' }[]
  const resumoAP: TituloResumo[] = titulos.map((t) => ({ vencimento: t.vencimento, saldo: saldoAPagar(pagoTitulo.get(t.id) ?? 0, Number(t.valor)), armazenado: t.status }))
  const aPagarAberto = totalEmAberto(resumoAP)
  const agendaAP = resumoAgenda(resumoAP, hoje)
  // Inclui o VENCIDO de propósito: pro cockpit o que importa é quanto precisa
  // sair da conta agora, e conta atrasada é a mais urgente de todas.
  // ⚠️ Por isso NÃO pode se chamar só "em 7 dias": a tela de Contas a pagar usa
  // esse mesmo rótulo para a faixa que EXCLUI o vencido, e os dois números
  // diferentes com o mesmo nome (R$ 3.800 aqui, R$ 2.000 lá) fazem quem confere
  // achar que o sistema erra. Achado comparando as duas telas com a conta na mão.
  const vencendo7d = agendaAP.VENCIDO.valor + agendaAP.HOJE.valor + agendaAP.ATE_7D.valor

  // ── A receber ──
  const pagoPedido = new Map<string, number>()
  for (const p of (pagRes.data ?? []) as unknown as { pedido_id: string; valor: number; data: string | null }[]) pagoPedido.set(p.pedido_id, (pagoPedido.get(p.pedido_id) ?? 0) + Number(p.valor))
  const vencPedido = new Map<string, string>()
  for (const r of (recRes.data ?? []) as unknown as { pedido_id: string; vencimento_previsto: string; status: string }[]) {
    if (r.status !== 'A_VENCER' && r.status !== 'PARCIAL') continue
    const a = vencPedido.get(r.pedido_id)
    if (!a || r.vencimento_previsto < a) vencPedido.set(r.pedido_id, r.vencimento_previsto)
  }
  const pedidos = (pedRes.data ?? []) as unknown as { id: string; valor_total: number | string; valor_produtos: number | string | null; status_pagamento: string; previsao_entrega: string | null; vendido_em: string | null; liberado_em: string | null; criado_em: string | null }[]
  const carteira = pedidos
    .filter((p) => p.status_pagamento !== 'PAGO')
    .map((p) => {
      const saldo = saldoAReceber(pagoPedido.get(p.id) ?? 0, Number(p.valor_total ?? 0))
      const prev = (p.previsao_entrega ?? '').slice(0, 10)
      return { vencimento: vencPedido.get(p.id) ?? (/^\d{4}-\d{2}-\d{2}$/.test(prev) ? prev : null), saldo }
    })
    .filter((x) => x.saldo > 0.005)
  const aReceber = Math.round(carteira.reduce((a, l) => a + l.saldo, 0) * 100) / 100
  const agingAR = agingPedidos(carteira, hoje)
  const vencidoAR = totalVencido(agingAR)
  const inadimplenciaPct = aReceber > 0 ? Math.round((vencidoAR / aReceber) * 1000) / 10 : 0

  // ── Runway (últimos 6 meses realizados) ──
  const mesesReal = mesesSequencia(shiftMes(mes, -5), 6)
  const pagamentos = (pagRes.data ?? []) as unknown as { pedido_id: string; valor: number; data: string | null }[]
  const entradasReal: Lancamento[] = [
    ...pagamentos.map((p) => ({ data: p.data, valor: Number(p.valor) })),
    ...movs.filter((m) => m.tipo === 'ENTRADA' && m.origem_tipo !== 'AR').map((m) => ({ data: m.data, valor: Number(m.valor) })),
  ]
  const saidasReal: Lancamento[] = movs.filter((m) => m.tipo === 'SAIDA').map((m) => ({ data: m.data, valor: Number(m.valor) }))
  const runway = runwayMeses(saldoCaixa, queimaMedia(resumoMensal(entradasReal, saidasReal, mesesReal)))

  // ── DRE do mês ──
  const recebidoMes = Math.round(pagamentos.filter((p) => p.data && p.data >= inicioD && p.data < proximoD).reduce((a, p) => a + Number(p.valor), 0) * 100) / 100
  // Receita em DUAS linhas: telha e frete (Rodrigo, 31/07 — "pode entrar na
  // receita, porém não como TELHA, mas como FRETE"). Antes o frete ficava fora.
  // 🔴 COMPETÊNCIA (auditoria 05/08/2026): era `vendido_em ?? criado_em`, e
  // `vendido_em` só é gravado pelo importador do ERP — no fluxo normal fica
  // NULO. A receita caía sempre na data do ORÇAMENTO: um orçamento de 28/jul
  // vendido em 3/ago entrava em JULHO. `liberado_em` (a venda confirmada) entra
  // no meio da escada. Ver domain/competencia.
  const pedidosDoMes = pedidos.filter((p) => noPeriodo(p, ini, fim))
  const cent2 = (n: number) => Math.round(n * 100) / 100
  const receitaProdutosMes = cent2(pedidosDoMes.reduce((a, p) => a + Number(p.valor_produtos ?? 0), 0))
  const receitaFreteMes = cent2(pedidosDoMes.reduce((a, p) => a + Number((p as { valor_frete?: number | string | null }).valor_frete ?? 0), 0))
  const receitaMes = cent2(receitaProdutosMes + receitaFreteMes)
  const custoMat = new Map(((matsRes.data ?? []) as unknown as { id: string; custo_medio: number | null; custo_referencia: number | null }[]).map((m) => [m.id, custoEfetivo({ custo_medio: m.custo_medio, custo_referencia: m.custo_referencia }).valor]))
  const linhasCMV: LinhaConsumo[] = ((consumoRes.data ?? []) as unknown as { material_id: string; qtd: number; custo_unit_snapshot: number | null }[]).map((c) => ({ qtd: Number(c.qtd), custoUnit: c.custo_unit_snapshot != null ? Number(c.custo_unit_snapshot) : custoMat.get(c.material_id) ?? null }))
  const cmvMes = cmvTotal(linhasCMV)
  const grupoConta = new Map(((planoRes.data ?? []) as unknown as { id: string; grupo: string }[]).map((c) => [c.id, c.grupo]))
  let despOp = 0
  let despFin = 0
  for (const t of titulos) {
    const dref = (t.competencia ?? t.vencimento ?? '').slice(0, 10)
    if (!(dref >= inicioD && dref < proximoD)) continue
    const g = t.conta_id ? grupoConta.get(t.conta_id) : undefined
    if (g === 'DESP_OPERACIONAL') despOp += Number(t.valor)
    else if (g === 'DESP_FINANCEIRA') despFin += Number(t.valor)
  }
  const dre = montarDRE({ receitaProdutos: receitaProdutosMes, receitaFrete: receitaFreteMes, deducoes: 0, cmv: cmvMes, despOperacional: despOp, despFinanceira: despFin })

  // ── Fila de liberação ──
  // 🔴 SÓ VENDA GANHA. A consulta antiga era `.is('liberado_em', null)` — e
  // orçamento, por definição, tem `liberado_em` nulo, então todo orçamento do
  // funil virava pendência do financeiro (13/08/2026: 5 anunciados, 1 real,
  // incluindo um de R$ 5,76 milhões que ninguém fechou).
  //
  // O negócio GANHO diz qual documento entra; o `!inner` já descarta no BANCO
  // o que foi liberado, e o domínio confirma quem de fato aguarda.
  //
  // ⚠️ A interseção é feita pelo banco de propósito. Ler "todo negócio VENDIDO"
  // e filtrar depois seria capar (`.limit`) um conjunto que cresce com cada
  // venda da história, para no fim mostrar meia dúzia — e um corte sem `order`
  // devolve linhas arbitrárias, calado. Duas telas fazendo isso dariam dois
  // números para a mesma pergunta.
  // Contas para o seletor de "caiu em qual banco". Sem isto o financeiro
  // registra o recebimento e o extrato do Itaú nunca bate com o sistema.
  const { data: contasRaw } = await db()
    .from('toledo_fin_contas_bancarias')
    .select('id, nome')
    .eq('ativo', true)
    .order('created_at')
  const contasDoSeletor = ((contasRaw ?? []) as { id: string; nome: string }[]).map((c) => ({ id: c.id, nome: c.nome }))

  const { data: filaRaw, error: erroFila } = await db()
    .from('toledo_negocios')
    .select(
      'pedido_id, etapa, fechamento_forma_pagamento, entrada_valor, pedido:pedido_id!inner(id, numero, criado_em, valor_total, liberado_em, desconto_aprovacao, desconto_solicitado_pct, cliente:cliente_id(nome))',
    )
    .eq('etapa', 'VENDIDO')
    .is('pedido.liberado_em', null)
    .limit(200)
  const ganhos = ((filaRaw ?? []) as unknown as {
    pedido_id: string
    etapa: string
    fechamento_forma_pagamento: string | null
    entrada_valor: number | string | null
    pedido: {
      id: string
      numero: number
      criado_em: string
      valor_total: number | string | null
      liberado_em: string | null
      desconto_aprovacao: EstadoAprovacao | null
      desconto_solicitado_pct: number | string | null
      cliente: { nome: string } | null
    }
  }[])
  const docs = ganhos.map((g) => g.pedido)

  // A fila cai sozinha quando a consulta falha, mas diz que caiu — zero e "não
  // consegui ler" são coisas diferentes.
  const filaFalhou = Boolean(erroFila)

  // O `!inner` já reduziu, mas quem DECIDE continua sendo o domínio: a regra
  // mora em um lugar só, e um filtro de banco reescrito à mão não a substitui.
  const etapaPorPedido = new Map(ganhos.map((g) => [g.pedido_id, g.etapa]))
  const idsAguardando = new Set(
    aguardandoLiberacao(
      docs.map((d) => ({ pedido_id: d.id, etapa: etapaPorPedido.get(d.id) ?? '', liberado_em: d.liberado_em })),
    ),
  )

  // Agrupa os pagamentos por pedido sem somar aqui — a soma é conta de
  // dinheiro e mora em `somaPagamentos` (domain/pagamento), não no .tsx.
  const pagamentosPorPedido = new Map<string, { valor: number }[]>()
  for (const p of pagamentos) {
    const lista = pagamentosPorPedido.get(p.pedido_id) ?? []
    lista.push({ valor: Number(p.valor) })
    pagamentosPorPedido.set(p.pedido_id, lista)
  }

  const filaLiberacao = docs
    .filter((d) => idsAguardando.has(d.id))
    .map((p) => {
      const total = Number(p.valor_total ?? 0)
      const pago = somaPagamentos(pagamentosPorPedido.get(p.id) ?? [])
      return {
        id: p.id,
        numero: p.numero,
        criado_em: p.criado_em,
        cliente: p.cliente?.nome ?? '—',
        total,
        pago,
        saldo: saldoAReceber(pago, total),
        desconto_aprovacao: p.desconto_aprovacao,
        desconto_solicitado_pct: p.desconto_solicitado_pct,
      }
    })
    .sort((a, b) => a.saldo - b.saldo || a.numero - b.numero)

  // O que a pessoa precisa para decidir sem abrir o pedido.
  const acordoPorPedido = new Map(ganhos.map((g) => [g.pedido_id, g]))
  const linhasFila = filaLiberacao.map((p) => {
    const acordo = acordoPorPedido.get(p.id)
    const combinada = acordo?.entrada_valor != null ? Number(acordo.entrada_valor) : null
    return {
      ...p,
      forma: acordo?.fechamento_forma_pagamento ?? null,
      entrada: conferirEntrada({ combinada, recebida: p.pago }),
      combinada,
      // Desconto acima da alçada TRAVA a liberação no servidor. Mostrar o botão
      // verde e deixar clicar para tomar erro é fazer a pessoa descobrir a
      // regra pelo tropeço.
      travado: bloqueiaLiberacao(p.desconto_aprovacao),
      desconto: p.desconto_solicitado_pct != null ? Number(p.desconto_solicitado_pct) : null,
    }
  })

  // ── Semáforo ──
  const alertas: { txt: string; sev: 'alta' | 'media' }[] = []
  if (filaLiberacao.length > 0) {
    const prontos = filaLiberacao.filter((p) => p.saldo === 0).length
    alertas.push({
      // "Venda", não "orçamento": este branch inteiro existe para dizer que
      // quem está aqui já foi FECHADO. Chamar de orçamento devolveria à tela a
      // palavra do bug.
      txt: `${filaLiberacao.length} venda(s) aguardando liberação${prontos > 0 ? ` — ${prontos} já com pagamento completo` : ''}`,
      sev: 'media',
    })
  }
  if (saldoCaixa < 0) alertas.push({ txt: `Caixa negativo hoje (${reais(saldoCaixa)})`, sev: 'alta' })
  if (runway != null && runway <= 2) alertas.push({ txt: `Runway curto: ${runway} ${runway === 1 ? 'mês' : 'meses'} de fôlego`, sev: 'alta' })
  if (vencendo7d > saldoCaixa && vencendo7d > 0) alertas.push({ txt: `A pagar vencido + próximos 7 dias (${reais(vencendo7d)}) maior que o caixa`, sev: 'alta' })
  if (vencidoAR > 0) alertas.push({ txt: `${reais(vencidoAR)} a receber vencido (inadimplência ${fmtNum(inadimplenciaPct, 0)}%)`, sev: 'media' })
  if (dre.resultado < 0) alertas.push({ txt: `Resultado do mês negativo (${reais(dre.resultado)})`, sev: 'media' })
  alertas.sort((a, b) => (a.sev === b.sev ? 0 : a.sev === 'alta' ? -1 : 1))

  const atalho = (href: string, label: string) => (
    <Link key={href} href={href} className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 transition hover:bg-gray-50">
      {label}
    </Link>
  )

  return (
    <div>
      <PageHeader titulo="Financeiro" sub={`Cockpit do dono — visão de ${rotuloMes(mes)}`} />

      {/* Semáforo */}
      {alertas.length === 0 ? (
        <Card className="mb-6 border-verde/40 bg-verde-claro p-3 text-sm text-verde-escuro">✓ Sem alertas — finanças no verde.</Card>
      ) : (
        <div className="mb-6 space-y-2">
          {alertas.slice(0, 3).map((a, i) => (
            <Card key={i} className={`p-3 text-sm ${a.sev === 'alta' ? 'border-red-300 bg-red-50 text-red-800' : 'border-amber-300 bg-amber-50 text-amber-900'}`}>
              {a.sev === 'alta' ? '🔴' : '🟡'} {a.txt}
            </Card>
          ))}
        </div>
      )}

      {/* ── LIBERAR PEDIDO ─────────────────────────────────────────────────
          Rodrigo (29/07): "onde está no Financeiro a informação pra confirmar
          pagamento do pedido 10007? Só aparece no canto superior?"

          Estava certo: liberar só existia dentro do pedido e num aviso que some
          quando a pessoa fecha. Liberar É trabalho do financeiro e o pedido
          NÃO entra na fila do PCP sem isso — então a fila mora aqui, no
          primeiro bloco da tela que o financeiro abre. Em Contas a receber há
          só a tarja com o número: liberar é AUTORIZAR, e aquela tela é carteira
          de pedido JÁ liberado. O botão existe num endereço só. */}
      {filaFalhou && (
        <Card className="mb-6 border-l-4 border-l-red-500 p-3 text-sm text-red-700">
          Não deu para carregar a fila de liberação. O que aparece abaixo pode estar incompleto — recarregue antes de
          concluir que não há nada a liberar.
        </Card>
      )}

      {linhasFila.length > 0 && (
        <Card className="mb-6 border-amber-300 bg-amber-50/60 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold uppercase tracking-wide text-amber-900">
              ⏳ Vendas aguardando sua liberação · {linhasFila.length}
            </h2>
            <span className="text-xs text-amber-800">
              Liberar é o que transforma o orçamento em PEDIDO e o joga na fila do PCP.
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-amber-900/70">
                  <th className="pb-1 pr-3 font-bold">Orçamento</th>
                  <th className="pb-1 pr-3 font-bold">Cliente</th>
                  <th className="pb-1 pr-3 text-right font-bold">Total</th>
                  <th className="pb-1 pr-3 text-right font-bold">Pago</th>
                  <th className="pb-1 pr-3 text-right font-bold">Saldo</th>
                  <th className="pb-1 pr-3 font-bold">Acordo</th>
                  <th className="pb-1" />
                </tr>
              </thead>
              <tbody>
                {linhasFila.map((p) => (
                  <tr key={p.id} className="border-t border-amber-200/70">
                    <td className="py-2 pr-3 font-bold text-grafite">
                      <Link href={`/painel/pedidos/${p.id}`} className="hover:underline">
                        {rotuloDocumento({ numero: p.numero, criado_em: p.criado_em, liberado_em: null })}
                      </Link>
                    </td>
                    <td className="py-2 pr-3 text-gray-700">{p.cliente}</td>
                    <td className="py-2 pr-3 text-right text-gray-700">{reais(p.total)}</td>
                    <td className="py-2 pr-3 text-right font-semibold text-verde-escuro">{reais(p.pago)}</td>
                    <td className={`py-2 pr-3 text-right font-semibold ${p.saldo > 0 ? 'text-red-700' : 'text-gray-400'}`}>
                      {p.saldo > 0 ? reais(p.saldo) : '—'}
                    </td>
                    <td className="py-2 pr-3 text-xs">
                      {/* O combinado na venda, ao lado do que entrou. */}
                      {p.entrada.situacao === 'ABAIXO' && (
                        <span className="text-amber-900">
                          {p.forma ?? '—'}, entrada R$ {fmtNum(p.combinada ?? 0)} — faltam R$ {fmtNum(p.entrada.falta)}
                        </span>
                      )}
                      {p.entrada.situacao === 'OK' && <span className="text-verde-escuro">entrada acordada recebida</span>}
                      {p.entrada.situacao === 'SEM_ACORDO' && <span className="text-gray-400">sem entrada acordada</span>}
                      <span className="ml-2 text-gray-400">· espera desde {fmtData(p.criado_em)}</span>
                    </td>
                    <td className="py-2 text-right">
                      {p.travado ? (
                        <span className="text-xs font-semibold text-amber-800" title="A aprovação do desconto vem antes da liberação.">
                          🔒 Travado: desconto de {p.desconto ?? '—'}% aguardando aprovação
                        </span>
                      ) : (
                        // 🔴 DOIS CAMINHOS, E A ORDEM IMPORTA.
                        //
                        // O da esquerda é o NORMAL: registrar o que entrou. Se
                        // cobrir a entrada acordada, a produção começa sozinha.
                        // O da direita é a EXCEÇÃO do dono — liberar sem ter
                        // recebido. Ele continua existindo e continua vermelho,
                        // mas deixou de ser a única saída: era por isso que toda
                        // liberação passava por ele e o log não distinguia mais
                        // "o dinheiro entrou" de "resolvi confiar".
                        <div className="flex items-center justify-end gap-2">
                          <RegistrarRecebimento
                            pedidoId={p.id}
                            documento={rotuloDocumento({ numero: p.numero, criado_em: p.criado_em, liberado_em: null })}
                            cliente={p.cliente}
                            total={p.total}
                            pago={p.pago}
                            entradaCombinada={p.combinada}
                            contas={contasDoSeletor}
                          />
                          <form action={liberarPedido}>
                            <input type="hidden" name="pedido_id" value={p.id} />
                            <button
                              type="submit"
                              title="Libera sem ter recebido. Fica registrado no log."
                              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                                p.saldo > 0 || p.entrada.situacao === 'ABAIXO'
                                  ? 'border border-red-300 bg-white text-red-700 hover:bg-red-50'
                                  : 'bg-verde text-white hover:bg-verde-escuro'
                              }`}
                            >
                              {p.saldo > 0 || p.entrada.situacao === 'ABAIXO' ? 'Liberar mesmo assim' : 'Liberar'}
                            </button>
                          </form>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {linhasFila.some((p) => p.saldo > 0) && (
            <p className="mt-2 text-xs text-amber-900">
              Os que ainda têm saldo aparecem em vermelho — liberar antes de receber é decisão sua, e fica registrada no log.
            </p>
          )}
        </Card>
      )}

      {/* ── KPIs ── */}
      <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi titulo="Caixa hoje" valor={reais(saldoCaixa)} sub="tesouraria consolidada" v={saldoCaixa >= 0 ? 'verde' : 'vermelho'} />
        <Kpi titulo="Runway" valor={runway != null ? `${runway} ${runway === 1 ? 'mês' : 'meses'}` : '∞'} sub={runway != null ? 'no ritmo atual' : 'não queima caixa'} v={runway != null && runway <= 2 ? 'vermelho' : 'azul'} />
        <Kpi titulo="A receber" valor={reais(aReceber)} sub={`${reais(vencidoAR)} vencido`} v="laranja" />
        <Kpi titulo="A pagar" valor={reais(aPagarAberto)} sub={`${reais(vencendo7d)} vencido + 7 dias`} v="laranja" />
      </div>

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi titulo="Recebido no mês" valor={reais(recebidoMes)} sub="entrou no caixa" v="verde" />
        <Kpi
          titulo="Receita do mês"
          valor={reais(dre.receitaBruta)}
          // Frete aparece destacado: entra na receita, mas não é telha.
          sub={dre.receitaFrete > 0 ? `${reais(dre.receitaProdutos)} telha + ${reais(dre.receitaFrete)} frete` : 'vendas (competência)'}
          v="azul"
        />
        <Kpi titulo="Margem bruta" valor={`${fmtNum(dre.margemBrutaPct, 0)}%`} sub={reais(dre.margemBruta)} v={dre.margemBruta >= 0 ? 'verde' : 'vermelho'} />
        <Kpi titulo="Resultado do mês" valor={reais(dre.resultado)} sub={`${fmtNum(dre.margemLiquidaPct, 0)}% margem líq.`} v={dre.resultado >= 0 ? 'verde' : 'vermelho'} />
      </div>

      <Card className="p-4">
        <div className="mb-2 flex items-center gap-2">
          <Badge v="cinza">Ir para</Badge>
          <span className="text-sm font-bold text-grafite">Módulos do financeiro</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {atalho('/painel/financeiro/a-receber', 'Contas a receber')}
          {atalho('/painel/financeiro/a-pagar', 'Contas a pagar')}
          {atalho('/painel/financeiro/contas', 'Tesouraria')}
          {atalho('/painel/financeiro/fluxo-caixa', 'Fluxo de caixa')}
          {atalho('/painel/financeiro/dre', 'DRE do mês')}
          {atalho('/painel/financeiro/fornecedores', 'Fornecedores')}
          {atalho('/painel/financeiro/plano-contas', 'Plano de contas')}
        </div>
      </Card>
    </div>
  )
}
