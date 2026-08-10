// RELATÓRIOS COMERCIAIS — os onze indicadores que o Kaique pediu (07/08/2026),
// no formato dos prints do Pipedrive que ele mandou em 10/08: big number com a
// variação contra o período anterior, barra empilhada, pizza e barra por pessoa.
//
// ⚠️ NENHUMA CONTA AQUI. Todo número vem de `src/domain/painel-comercial` e de
// `src/domain/periodo`. Três bugs de 08/08 foram de ligação solta — função
// certa, testada, e o caminho real não passava por ela.
// `ligacoes-do-dominio.test.ts` falha se aparecer aritmética de dinheiro aqui.
//
// A COMPARAÇÃO roda o MESMO cálculo duas vezes: uma no período escolhido, outra
// no período anterior de mesma duração. As listas já estão em memória (a leitura
// não filtra por data, ver `dados.ts`), então o segundo passe não custa consulta.

import Link from 'next/link'
import { Card, PageHeader } from '@/components/ui'
import { KpiDelta } from '@/components/graficos'
import { fmtNum } from '@/lib/data'
import { guardComercial } from '@/app/painel/comercial/shared'
import { carregarPainelComercial } from './dados'
import { FiltroPeriodo } from './filtro'
import { duracaoLegivel, periodoAnterior, periodoDoFiltro, variacao } from '@/domain/periodo'
import { hojeSP } from '@/domain/kanban'
import {
  atividadesDoPeriodo,
  atividadesPorUsuarioEFunil,
  cicloDeVenda,
  desempenhoPorVendedora,
  faturamentoDoPeriodo,
  negociosPorSituacao,
  negociosQueAvancaram,
  perdasPorMotivo,
  progressaoDeNegocios,
  saudeDoFunil,
  taxaConversao,
  valorPorAtividadeGlobal,
  type PedidoBI,
} from '@/domain/painel-comercial'
import {
  BlocoAtividades,
  BlocoAtividadesPorFunil,
  BlocoDesempenho,
  BlocoFunil,
  BlocoPerdas,
  BlocoProgressao,
  BlocoSituacao,
  BlocoStatusPorUsuario,
} from './blocos'

/** Sinal explícito no delta — "+R$ 1.807" e "−R$ 300" leem na hora. */
const comSinal = (n: number, txt: string) => `${n >= 0 ? '+' : '−'}${txt}`
const reais = (n: number) => `R$ ${fmtNum(n)}`

export default async function PainelComercialPage({
  searchParams,
}: {
  searchParams: Promise<{ de?: string; ate?: string }>
}) {
  await guardComercial()
  const sp = await searchParams
  const hoje = hojeSP()
  const periodo = periodoDoFiltro(sp.de, sp.ate, hoje)
  const antes = periodoAnterior(periodo)
  const d = await carregarPainelComercial()

  // ⚠️ O ELO É `negocio.pedido_id`, NUNCA o vendedor. Casar por vendedora
  // faria QUALQUER pedido dela virar o pedido daquele negócio, e o ciclo de
  // venda mediria a distância entre coisas que não têm relação.
  const pedidoPorId = new Map(d.pedidos.map((p) => [p.id, p]))
  const pedidoPorNegocio = new Map(
    d.negocios
      .map((neg) => [neg.id, neg.pedido_id ? pedidoPorId.get(neg.pedido_id) : undefined] as const)
      .filter((par): par is readonly [string, PedidoBI] => par[1] != null),
  )

  const etapasAbertas = d.etapas.filter((e) => e.ativo && !e.sistema).map((e) => e.chave)
  const rotuloEtapa = new Map(d.etapas.map((e) => [e.chave, e.rotulo]))
  const ordemEtapas = [...d.etapas].sort((a, b) => a.ordem - b.ordem).map((e) => e.chave)

  // ─── Período escolhido ───────────────────────────────────────────────────
  const fat = faturamentoDoPeriodo(d.pedidos, periodo.iniMs, periodo.fimMs)
  const ativ = atividadesDoPeriodo(d.atividades, d.ligacoes, periodo.iniMs, periodo.fimMs)
  const porAtividade = valorPorAtividadeGlobal(fat.total, ativ.totalRealizado)
  const ciclo = cicloDeVenda(d.negocios, pedidoPorNegocio, periodo.iniMs, periodo.fimMs)
  const conversao = taxaConversao(d.negocios, periodo.iniMs, periodo.fimMs)
  const situacao = negociosPorSituacao(d.negocios, etapasAbertas, periodo.iniMs, periodo.fimMs)

  // ─── Mesmo cálculo, período anterior — é o "vs." dos KPIs ────────────────
  const fatAntes = faturamentoDoPeriodo(d.pedidos, antes.iniMs, antes.fimMs)
  const ativAntes = atividadesDoPeriodo(d.atividades, d.ligacoes, antes.iniMs, antes.fimMs)
  const porAtividadeAntes = valorPorAtividadeGlobal(fatAntes.total, ativAntes.totalRealizado)
  const cicloAntes = cicloDeVenda(d.negocios, pedidoPorNegocio, antes.iniMs, antes.fimMs)

  const vFat = variacao(fat.total, fatAntes.total)
  const vTicket = variacao(fat.ticketMedio, fatAntes.ticketMedio)
  const vCiclo = variacao(ciclo.mediaDias, cicloAntes.mediaDias)
  const vAtiv = variacao(porAtividade ?? 0, porAtividadeAntes ?? 0)

  // ─── Blocos ──────────────────────────────────────────────────────────────
  const funil = saudeDoFunil(d.negocios, etapasAbertas)
  const desempenho = desempenhoPorVendedora(d.negocios, d.pedidos, d.atividades, periodo.iniMs, periodo.fimMs)
  const perdas = perdasPorMotivo(d.negocios, periodo.iniMs, periodo.fimMs)
  const progressao = progressaoDeNegocios(d.eventos, periodo.iniMs, periodo.fimMs)
  const avancaram = negociosQueAvancaram(d.eventos, ordemEtapas, periodo.iniMs, periodo.fimMs)
  const porFunil = atividadesPorUsuarioEFunil(d.atividades, d.negocios, periodo.iniMs, periodo.fimMs)

  return (
    <div>
      <PageHeader
        titulo="Relatórios comerciais"
        sub={`${periodo.rotulo} · comparado com ${antes.de} a ${antes.ate}`}
        acoes={
          // As duas telas existem e respondem perguntas diferentes. O link
          // evita a pergunta "qual eu abro?" virar "qual está certa?".
          <div className="flex items-center gap-2">
            <Link
              href="/painel/dashboards/comercial"
              className="inline-flex items-center rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
            >
              Painel comercial (funil de agora)
            </Link>
            <Link
              href="/painel/comercial"
              className="inline-flex items-center rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
            >
              ← Comercial
            </Link>
          </div>
        }
      />

      <FiltroPeriodo de={periodo.de} ate={periodo.ate} hoje={hoje} />

      <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <KpiDelta
            titulo="Faturamento do mês"
            valor={reais(fat.total)}
            sub={`${fat.pedidos} pedido(s) liberado(s)`}
            delta={comSinal(vFat.delta, reais(Math.abs(vFat.delta)))}
            pct={vFat.pct}
            sentido={vFat.sentido}
          />
        </Card>
        <Card className="p-4">
          <KpiDelta
            titulo="Ticket médio"
            valor={fat.pedidos > 0 ? reais(fat.ticketMedio) : '—'}
            sub={fat.pedidos > 0 ? 'por pedido liberado' : 'ainda sem histórico'}
            delta={fat.pedidos > 0 ? comSinal(vTicket.delta, reais(Math.abs(vTicket.delta))) : null}
            pct={vTicket.pct}
            sentido={vTicket.sentido}
          />
        </Card>
        <Card className="p-4">
          {/* 🔴 Ciclo que AUMENTA é piora — `melhorQuando="desce"` faz a cor
              dizer isso. Sem ele o painel pintaria de verde a demora. */}
          <KpiDelta
            titulo="Duração do negócio"
            valor={ciclo.amostra > 0 ? duracaoLegivel(ciclo.medianaDias) : '—'}
            sub={ciclo.amostra > 0 ? `mediana · média ${duracaoLegivel(ciclo.mediaDias)} · ${ciclo.amostra} venda(s)` : 'ainda sem histórico'}
            delta={ciclo.amostra > 0 ? comSinal(vCiclo.delta, duracaoLegivel(Math.abs(vCiclo.delta))) : null}
            pct={vCiclo.pct}
            sentido={vCiclo.sentido}
            melhorQuando="desce"
          />
        </Card>
        <Card className="p-4">
          <KpiDelta
            titulo="R$ por atividade"
            valor={porAtividade != null ? reais(porAtividade) : '—'}
            sub={porAtividade != null ? `${ativ.totalRealizado} atividade(s) realizadas` : 'sem atividade no período'}
            delta={porAtividade != null && porAtividadeAntes != null ? comSinal(vAtiv.delta, reais(Math.abs(vAtiv.delta))) : null}
            pct={vAtiv.pct}
            sentido={vAtiv.sentido}
          />
        </Card>
      </div>

      <Card className="mb-5 p-3 text-xs leading-relaxed text-gray-500">
        <strong className="text-gray-700">Como ler:</strong> faturamento é <strong>pedido liberado</strong> — orçamento
        ganho e ainda não liberado não conta, então ganhos e faturamento vão divergir, e isso está certo. O R$ por
        atividade inclui tarefa marcada à mão ({ativ.concluidas}) além das ligações com duração registrada (
        {ativ.verificaveis}); só a segunda o sistema consegue confirmar. Se alguém ligar pelo discador <em>e também</em>{' '}
        abrir uma atividade do tipo Ligação para anotar a conversa, o mesmo telefonema conta nos dois lados — são dois
        cadastros independentes. Taxa de conversão do período:{' '}
        <strong className="text-gray-700">{fmtNum(conversao)}%</strong> — aqui ela conta pela DATA do ganho; o{' '}
        <strong className="text-gray-700">Painel comercial</strong> exige também que o negócio ainda esteja na etapa
        Ganho hoje, então um negócio ganho e depois movido aparece só neste.
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <BlocoSituacao dados={situacao} conversao={conversao} />
        <BlocoProgressao linhas={progressao} avancaram={avancaram} etapas={rotuloEtapa} />
        <BlocoFunil linhas={funil} etapas={rotuloEtapa} />
        <BlocoPerdas linhas={perdas} />
        <BlocoAtividades dados={ativ} />
        <BlocoStatusPorUsuario linhas={porFunil} nomes={d.nomePorUsuario} />
        <BlocoDesempenho linhas={desempenho} nomes={d.nomePorUsuario} />
        <BlocoAtividadesPorFunil linhas={porFunil} nomes={d.nomePorUsuario} />
      </div>
    </div>
  )
}
