// PAINEL COMERCIAL — os onze indicadores que o Kaique pediu (07/08/2026).
//
// ⚠️ NENHUMA CONTA AQUI. Todo número vem de `src/domain/painel-comercial`. Três
// bugs de 08/08 foram de ligação solta — função certa, testada, e o caminho
// real não passava por ela. `ligacoes-do-dominio.test.ts` falha se aparecer
// aritmética de dinheiro neste arquivo.

import Link from 'next/link'
import { Card, Kpi, PageHeader } from '@/components/ui'
import { fmtNum } from '@/lib/data'
import { guardComercial } from '@/app/painel/comercial/shared'
import { carregarPainelComercial } from './dados'
import { FiltroPeriodo } from './filtro'
import { periodoDoFiltro } from '@/domain/periodo'
import { hojeSP } from '@/domain/kanban'
import {
  atividadesDoPeriodo,
  atividadesPorUsuarioEFunil,
  cicloDeVenda,
  desempenhoPorVendedora,
  faturamentoDoPeriodo,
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
} from './blocos'

export default async function PainelComercialPage({
  searchParams,
}: {
  searchParams: Promise<{ de?: string; ate?: string }>
}) {
  await guardComercial()
  const sp = await searchParams
  const hoje = hojeSP()
  const periodo = periodoDoFiltro(sp.de, sp.ate, hoje)
  const d = await carregarPainelComercial()

  const fat = faturamentoDoPeriodo(d.pedidos, periodo.iniMs, periodo.fimMs)
  const ativ = atividadesDoPeriodo(d.atividades, d.ligacoes, periodo.iniMs, periodo.fimMs)
  const porAtividade = valorPorAtividadeGlobal(fat.total, ativ.totalRealizado)
  const conversao = taxaConversao(d.negocios, periodo.iniMs, periodo.fimMs)

  // ⚠️ O ELO É `negocio.pedido_id`, NUNCA o vendedor. Casar por vendedora
  // faria QUALQUER pedido dela virar o pedido daquele negócio, e o ciclo de
  // venda mediria a distância entre coisas que não têm relação.
  const pedidoPorId = new Map(d.pedidos.map((p) => [p.id, p]))
  const pedidoPorNegocio = new Map(
    d.negocios
      .map((neg) => [neg.id, neg.pedido_id ? pedidoPorId.get(neg.pedido_id) : undefined] as const)
      .filter((par): par is readonly [string, PedidoBI] => par[1] != null),
  )
  const ciclo = cicloDeVenda(d.negocios, pedidoPorNegocio, periodo.iniMs, periodo.fimMs)

  const etapasAbertas = d.etapas.filter((e) => e.ativo && !e.sistema).map((e) => e.chave)
  const rotuloEtapa = new Map(d.etapas.map((e) => [e.chave, e.rotulo]))
  const ordemEtapas = [...d.etapas].sort((a, b) => a.ordem - b.ordem).map((e) => e.chave)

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
        sub={`${periodo.rotulo} · números crus, sem régua de qualidade — os patamares dependem do Kaique`}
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
        <Kpi titulo="Faturamento" valor={`R$ ${fmtNum(fat.total)}`} sub={`${fat.pedidos} pedido(s) liberado(s)`} v="verde" />
        <Kpi
          titulo="Ticket médio"
          valor={fat.pedidos > 0 ? `R$ ${fmtNum(fat.ticketMedio)}` : '—'}
          sub={fat.pedidos > 0 ? 'por pedido liberado' : 'ainda sem histórico'}
        />
        <Kpi
          titulo="Ciclo de venda"
          valor={ciclo.amostra > 0 ? `${fmtNum(ciclo.medianaDias, 0)} dias` : '—'}
          sub={ciclo.amostra > 0 ? `mediana · média ${fmtNum(ciclo.mediaDias, 0)} · ${ciclo.amostra} venda(s)` : 'ainda sem histórico'}
        />
        <Kpi
          titulo="R$ por atividade"
          valor={porAtividade != null ? `R$ ${fmtNum(porAtividade)}` : '—'}
          sub={porAtividade != null ? `${ativ.totalRealizado} atividade(s)` : 'sem atividade no período'}
        />
      </div>

      {/* A mediana vem primeiro de propósito: um negócio parado seis meses puxa
          a média sozinho, e é a média que costuma virar meta. */}
      <Card className="mb-5 p-3 text-xs leading-relaxed text-gray-500">
        <strong className="text-gray-700">Como ler:</strong> faturamento é <strong>pedido liberado</strong> — orçamento
        ganho e ainda não liberado não conta, então ganhos e faturamento vão divergir, e isso está certo. O R$ por
        atividade inclui tarefa marcada à mão ({ativ.concluidas}) além das ligações com duração registrada (
        {ativ.verificaveis}); só a segunda o sistema consegue confirmar. Se alguém ligar pelo discador{' '}
        <em>e também</em> abrir uma atividade do tipo Ligação para anotar a conversa, o mesmo telefonema conta nos
        dois lados — são dois cadastros independentes, e o sistema não tem como saber que é a mesma ligação. Taxa de
        conversão do período: <strong className="text-gray-700">{fmtNum(conversao)}%</strong> — aqui ela conta pela
        DATA do ganho; o <strong className="text-gray-700">Painel comercial</strong> exige também que o negócio ainda
        esteja na etapa Ganho hoje, então um negócio ganho e depois movido aparece só neste. Se os dois números
        divergirem, é isso, e nenhum dos dois está errado.
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <BlocoFunil linhas={funil} etapas={rotuloEtapa} />
        <BlocoProgressao linhas={progressao} avancaram={avancaram} etapas={rotuloEtapa} />
        <BlocoDesempenho linhas={desempenho} nomes={d.nomePorUsuario} />
        <BlocoPerdas linhas={perdas} />
        <BlocoAtividades dados={ativ} />
        <BlocoAtividadesPorFunil linhas={porFunil} nomes={d.nomePorUsuario} />
      </div>
    </div>
  )
}
