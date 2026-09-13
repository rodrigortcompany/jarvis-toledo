// PAINEL COMERCIAL — tela ÚNICA da área (fusão de 11/08/2026).
//
// Até ontem eram duas: esta (foto do funil, com pills de período e filtro de
// vendedora) e `/painel/comercial/painel` (os 11 indicadores que o Kaique
// pediu). Duas telas com "funil", "conversão" e "avanço" cada uma com a sua
// conta é como o Kaique via dois números para a mesma pergunta. O Rodrigo
// mandou unificar; esta sobreviveu porque é a que já está no menu, no histórico
// deles e na família dos outros painéis. A outra virou redirecionamento.
//
// ⚠️ NENHUMA CONTA DE DINHEIRO AQUI. Todo número vem de `src/domain/*`.
//
// CARTEIRA: a vendedora vê o funil DELA. Os blocos que COMPARAM pessoas
// (desempenho, atividades por usuário) só existem para gestão — expor ranking
// entre as quatro é decisão que, uma vez tomada, não se desfaz bem.

import Link from 'next/link'
import { db, fmtNum } from '@/lib/data'
import { Badge, Card, Kpi, PageHeader } from '@/components/ui'
import { FunilAvanco, KpiDelta } from '@/components/graficos'
import { guardArea } from '@/app/painel/dashboards/shared'
import { avancoFunilComercial, dashboardComercial } from '@/app/painel/dashboards/metricas'
import { FiltroPeriodoPills } from '@/components/filtro-periodo'
import { FiltroVendedora, type VendedoraOpcao } from '@/app/painel/dashboards/filtro-vendedora'
import { intervaloPeriodo } from '@/domain/dashboard'
import { hojeSP } from '@/domain/kanban'
import { escopoCarteira, vendedorasDaUrl } from '@/domain/carteira'
import { carregarPainelComercial } from '@/app/painel/comercial/painel/dados'
import {
  BlocoAtividades,
  BlocoAtividadesPorFunil,
  BlocoDesempenho,
  BlocoFunil,
  BlocoPerdas,
  BlocoProgressao,
  BlocoSituacao,
  BlocoStatusPorUsuario,
} from '@/app/painel/comercial/painel/blocos'
import { duracaoLegivel, periodoAnterior, periodoDoIntervalo, variacao } from '@/domain/periodo'
import { etapasAbertasDoFunil } from '@/domain/etapas-funil'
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
  recortarPorVendedora,
  saudeDoFunil,
  taxaConversao,
  valorPorAtividadeGlobal,
} from '@/domain/painel-comercial'

const reais = (v: number) => `R$ ${fmtNum(v, 0)}`
const reais2 = (v: number) => `R$ ${fmtNum(v)}`
/** Sinal explícito no delta — "+R$ 1.807" e "−R$ 300" leem na hora. */
const comSinal = (n: number, txt: string) => `${n >= 0 ? '+' : '−'}${txt}`

/**
 * Quem aparece no filtro: as vendedoras ativas MAIS qualquer pessoa que já tenha
 * negócio na mão. O segundo grupo existe porque o Kaique é `admin` e atende
 * cliente — filtrar só por papel = vendedor esconderia a carteira dele do
 * próprio filtro que ele usa.
 */
async function vendedorasDoFiltro(): Promise<VendedoraOpcao[]> {
  const [{ data: perfis }, { data: negs }] = await Promise.all([
    db().from('toledo_profiles').select('user_id, nome, papel').eq('ativo', true).limit(200),
    db().from('toledo_negocios').select('vendedor_id').not('vendedor_id', 'is', null).limit(3000),
  ])
  const comCarteira = new Set((negs ?? []).map((n) => n.vendedor_id as string))
  return ((perfis ?? []) as { user_id: string; nome: string; papel: string }[])
    .filter((p) => p.papel === 'vendedor' || comCarteira.has(p.user_id))
    .map((p) => ({ user_id: p.user_id, nome: p.nome }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
}

export default async function DashboardComercialPage({
  searchParams,
}: {
  searchParams: Promise<{ periodo?: string; de?: string; ate?: string; vendedora?: string; vendedoras?: string }>
}) {
  const { perfil } = await guardArea('vendedor', 'pcp', 'financeiro')
  const sp = await searchParams
  const range = intervaloPeriodo(sp.periodo ?? '30d', hojeSP(), sp.de, sp.ate)

  // CARTEIRA: a vendedora vê o painel DELA e só. O escopo vem do perfil e
  // IGNORA o ?vendedoras= da URL — senão bastava editar o endereço para ver o
  // resultado da colega (Rodrigo, 04/08/2026).
  //
  // A gestão escolhe 1 ou mais; lista VAZIA é "todas", que é o padrão da tela.
  const forcado = escopoCarteira(perfil)
  const podeFiltrar = forcado == null
  // 🔴 QUEM VÊ O RANKING ENTRE AS VENDEDORAS.
  //
  // `podeFiltrar` responde "não é vendedora", que NÃO é a mesma pergunta.
  // `guardArea` admite pcp e financeiro, então usar `podeFiltrar` aqui punha o
  // comparativo nome-a-nome (ganhos, faturado, conversão de cada uma) na tela de
  // quem cuida de produção e de contas a pagar. Expor ranking entre as quatro é
  // decisão que, uma vez tomada, não se desfaz bem — então é explícito.
  const vePessoas = perfil.papel === 'admin' || perfil.papel === 'pcp'
  //
  // ⚠️ O FILTRO SEGUE A MESMA REGRA DOS BLOCOS. Esconder o comparativo do
  // financeiro e deixar o filtro por pessoa na mão dele não esconde nada:
  // bastava selecionar uma de cada vez e anotar. Quem não vê o ranking também
  // não escolhe por pessoa.
  const vendedorIds = forcado != null ? [forcado] : vePessoas ? vendedorasDaUrl(sp) : []

  const [dash, avanco, vendedoras, bruto] = await Promise.all([
    dashboardComercial(range, vendedorIds),
    avancoFunilComercial(range, vendedorIds),
    vePessoas ? vendedorasDoFiltro() : Promise.resolve([] as VendedoraOpcao[]),
    carregarPainelComercial(),
  ])
  // Nome de quem está no recorte, para o cabeçalho não deixar dúvida sobre o
  // que a tela está mostrando. Filtro esquecido ligado é o erro clássico aqui:
  // a pessoa vê a empresa "vendendo pouco" e é só o recorte.
  const nomesFiltrados = vendedorIds
    .map((id) => vendedoras.find((v) => v.user_id === id)?.nome)
    .filter((x): x is string => x != null)
  const nomeFiltrada = nomesFiltrados.length > 0 ? nomesFiltrados.join(', ') : null

  // ─── Indicadores do período ──────────────────────────────────────────────
  // O recorte de carteira acontece UMA VEZ, nas listas. Filtrar dentro de cada
  // indicador seriam 12 lugares para errar, e o dia em que alguém esquecesse um,
  // a vendedora veria o número da empresa achando que era o dela.
  const d = recortarPorVendedora(bruto, vendedorIds)
  const periodo = periodoDoIntervalo(range)
  const antes = periodoAnterior(periodo)

  // ⚠️ Se `toledo_etapas_funil` falhar ao carregar, `bruto.etapas` vem vazio e a
  // tela desenharia funil zerado, zero abertos e zero avanços — tudo com cara de
  // dado válido. O CRM já se protege disso com o mesmo fallback.
  const etapasCarregadas = bruto.etapas.length > 0
  // Mesmo recorte do painel de funil da parede da fábrica (domain/etapas-funil).
  const etapasAbertas = etapasAbertasDoFunil(bruto.etapas).map((e) => e.chave)
  const rotuloEtapa = new Map(bruto.etapas.map((e) => [e.chave, e.rotulo]))
  const ordemEtapas = [...bruto.etapas].sort((a, b) => a.ordem - b.ordem).map((e) => e.chave)

  const fat = faturamentoDoPeriodo(d.pedidos, periodo.iniMs, periodo.fimMs)
  const ativ = atividadesDoPeriodo(d.atividades, d.ligacoes, periodo.iniMs, periodo.fimMs)
  const porAtividade = valorPorAtividadeGlobal(fat.total, ativ.totalRealizado)
  const ciclo = cicloDeVenda(d.negocios, periodo.iniMs, periodo.fimMs)
  // 🔴 Conversão pela DATA do ganho (decisão do Rodrigo, 11/08/2026). A conta
  // antiga exigia que o negócio estivesse na etapa Ganho AGORA — negócio ganho e
  // depois movido sumia do histórico. Data é fato; etapa atual é estado que muda.
  const conversao = taxaConversao(d.negocios, periodo.iniMs, periodo.fimMs)
  const funil = saudeDoFunil(d.negocios, etapasAbertas)
  const situacao = negociosPorSituacao(d.negocios, etapasAbertas, periodo.iniMs, periodo.fimMs)

  // Mesmo cálculo no período anterior — é o "vs." dos KPIs.
  const fatAntes = faturamentoDoPeriodo(d.pedidos, antes.iniMs, antes.fimMs)
  const ativAntes = atividadesDoPeriodo(d.atividades, d.ligacoes, antes.iniMs, antes.fimMs)
  const porAtividadeAntes = valorPorAtividadeGlobal(fatAntes.total, ativAntes.totalRealizado)
  const cicloAntes = cicloDeVenda(d.negocios, antes.iniMs, antes.fimMs)

  const vFat = variacao(fat.total, fatAntes.total)
  const vTicket = variacao(fat.ticketMedio, fatAntes.ticketMedio)
  // ⚠️ MEDIANA, não média: é a mediana que está estampada no card. Um negócio
  // parado 180 dias move a média sozinho, e a seta descreveria um número que
  // não está na tela.
  const vCiclo = variacao(ciclo.medianaDias, cicloAntes.medianaDias)
  const vAtiv = variacao(porAtividade ?? 0, porAtividadeAntes ?? 0)

  const desempenho = desempenhoPorVendedora(d.negocios, d.pedidos, d.atividades, periodo.iniMs, periodo.fimMs)
  const perdas = perdasPorMotivo(d.negocios, periodo.iniMs, periodo.fimMs)
  const progressao = progressaoDeNegocios(d.eventos, periodo.iniMs, periodo.fimMs)
  const avancaram = negociosQueAvancaram(d.eventos, ordemEtapas, periodo.iniMs, periodo.fimMs)
  const porFunil = atividadesPorUsuarioEFunil(d.atividades, d.negocios, periodo.iniMs, periodo.fimMs)

  return (
    <div>
      <PageHeader
        titulo="Painel Comercial"
        sub={
          forcado
            ? 'Seu funil — leads, negociações e fechamento do período'
            : nomeFiltrada
              ? `Funil de ${nomeFiltrada} — leads, negociações e fechamento do período`
              : 'Visão do funil de vendas — leads, negociações e fechamento do período'
        }
        acoes={
          <Link
            href="/painel/crm"
            className="inline-block rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
          >
            Ver funil
          </Link>
        }
      />

      {/* Filtros: período + vendedora (a vendedora não recebe o segundo) */}
      <Card className="mb-6 p-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <FiltroPeriodoPills intervaloRotulo={dash.periodoRotulo} />
          {vePessoas && <FiltroVendedora vendedoras={vendedoras} />}
        </div>
        <p className="mt-3 text-xs text-gray-400">
          Período: {dash.periodoRotulo}
          {!podeFiltrar
            ? ' · Sua carteira'
            : ` · ${nomeFiltrada ? `${nomesFiltrados.length > 1 ? `${nomesFiltrados.length} vendedoras` : 'Vendedora'}: ${nomeFiltrada}` : 'Todas as vendedoras'}`}
          {' · comparado com '}
          {antes.de} a {antes.ate}
        </p>
      </Card>

      {/* KPIs da foto do funil (leads abertos, valor, vendidos, conversão) */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {/* 🔴 Só "Leads abertos" e "Valor no funil". "Vendidos" e "Conversão"
            saíram daqui: `dashboardComercial` os calcula com OUTRA regra (exige
            etapa VENDIDO hoje, e compara data em texto UTC), e a tela já mostra
            os dois vindos do domínio, logo abaixo. Dois números para a mesma
            pergunta na mesma tela foi o motivo da fusão. */}
        {dash.kpis
          .filter((k) => k.titulo !== 'Vendidos' && k.titulo !== 'Conversão')
          .map((k, i) => (
            <Kpi key={i} titulo={k.titulo} valor={k.valor} sub={k.sub} v={k.tom} />
          ))}
      </div>

      {/* KPIs do PERÍODO, com a variação contra o período anterior — formato dos
          prints do Pipedrive que o Kaique mandou em 10/08/2026. */}
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <KpiDelta
            titulo="Faturamento do período"
            valor={reais2(fat.total)}
            sub={`${fat.pedidos} pedido(s) liberado(s)`}
            delta={comSinal(vFat.delta, reais2(Math.abs(vFat.delta)))}
            pct={vFat.pct}
            sentido={vFat.sentido}
          />
        </Card>
        <Card className="p-4">
          <KpiDelta
            titulo="Ticket médio"
            valor={fat.pedidos > 0 ? reais2(fat.ticketMedio) : '—'}
            sub={fat.pedidos > 0 ? 'por pedido liberado' : 'ainda sem histórico'}
            delta={fat.pedidos > 0 ? comSinal(vTicket.delta, reais2(Math.abs(vTicket.delta))) : null}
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
            /* `duracaoLegivel` devolve '—' para zero e para menos de meia hora,
               então sem esta guarda o card estampa um literal "+—". Sem
               movimento, a linha de variação não aparece. */
            delta={
              ciclo.amostra > 0 && duracaoLegivel(Math.abs(vCiclo.delta)) !== '—'
                ? comSinal(vCiclo.delta, duracaoLegivel(Math.abs(vCiclo.delta)))
                : null
            }
            pct={vCiclo.pct}
            sentido={vCiclo.sentido}
            melhorQuando="desce"
          />
        </Card>
        <Card className="p-4">
          {/* "Valor faturamento / tarefas realizadas" — pedido do Rodrigo em
              07 e 11/08. O `sub` mostra a DIVISÃO inteira de propósito: sem ver
              o divisor, ninguém confere o número nem entende por que ele cai
              quando o time trabalha mais. */}
          <KpiDelta
            titulo="Valor por tarefa realizada"
            valor={porAtividade != null ? reais2(porAtividade) : '—'}
            sub={
              porAtividade != null
                ? `${reais2(fat.total)} ÷ ${ativ.totalRealizado} tarefa(s)`
                : 'sem tarefa realizada no período'
            }
            delta={porAtividade != null && porAtividadeAntes != null ? comSinal(vAtiv.delta, reais2(Math.abs(vAtiv.delta))) : null}
            pct={vAtiv.pct}
            sentido={vAtiv.sentido}
          />
        </Card>
      </div>

      {/* RELATÓRIO DE AVANÇO — a safra que entrou no período.
          Pedido do Kaique: "quantos leads chegou e quanto fechou". Fica ANTES
          da foto do funil porque é a pergunta que se faz primeiro; o gráfico de
          baixo responde outra coisa (onde a carteira está parada agora). */}
      <Card className="mt-6 p-5">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xs font-bold uppercase tracking-wide text-gray-500">
            Avanço do funil — quem entrou {dash.periodoRotulo ? `· ${dash.periodoRotulo}` : ''}
          </h2>
          <span className="text-sm text-gray-600">
            Taxa de ganho: <strong className="text-verde-escuro">{fmtNum(avanco.taxaGanhoPct, 1)}%</strong>
          </span>
        </div>
        <FunilAvanco etapas={avanco.etapas.map((e) => ({ rotulo: e.rotulo, valor: e.alcancaram, conversaoPct: e.conversaoPct }))} />
        <p className="mt-4 text-xs text-gray-500">
          {avanco.total} lead(s) entraram no período · {avanco.ganhos} ganho(s) · {avanco.perdidos} perdido(s) ·{' '}
          {avanco.emAberto} ainda em aberto. A porcentagem entre as barras é quanto passou de uma etapa para a
          seguinte.
        </p>
      </Card>

      {/* Blocos do período. Os que COMPARAM pessoas só existem para gestão. */}
      {!etapasCarregadas && (
        <Card className="mt-6 border-l-4 border-l-red-500 p-4 text-sm text-red-700">
          Não foi possível carregar as etapas do funil. Os blocos abaixo estão sem base de comparação — o que aparece
          como zero pode ser falha de leitura, não ausência de venda. Recarregue antes de tirar conclusão.
        </Card>
      )}

      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <BlocoSituacao dados={situacao} conversao={conversao} />
        <BlocoProgressao linhas={progressao} avancaram={avancaram} etapas={rotuloEtapa} />
        <BlocoFunil linhas={funil} etapas={rotuloEtapa} />
        <BlocoPerdas linhas={perdas} />
        <BlocoAtividades dados={ativ} />
        {vePessoas && <BlocoStatusPorUsuario linhas={porFunil} nomes={bruto.nomePorUsuario} />}
        {vePessoas && <BlocoDesempenho linhas={desempenho} nomes={bruto.nomePorUsuario} />}
        {vePessoas && <BlocoAtividadesPorFunil linhas={porFunil} nomes={bruto.nomePorUsuario} />}
      </div>

      <Card className="mt-4 p-3 text-xs leading-relaxed text-gray-500">
        <strong className="text-gray-700">Como ler:</strong> faturamento é <strong>pedido liberado</strong> — orçamento
        ganho e ainda não liberado não conta, então ganhos e faturamento vão divergir, e isso está certo. Avanço conta
        NEGÓCIO; progressão conta PASSAGEM — um negócio que percorreu quatro etapas aparece uma vez no avanço e quatro
        na progressão. O valor por tarefa inclui tarefa marcada à mão ({ativ.concluidas}) além das ligações com duração
        registrada ({ativ.verificaveis}); só a segunda o sistema consegue confirmar, e se alguém ligar pelo discador{' '}
        <em>e também</em> abrir uma atividade do tipo Ligação, o mesmo telefonema conta nos dois lados.
      </Card>

      {/* Detalhe: funil + fechamento do período */}
      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        {/* Fechamento do período + tarefas */}
        <div className="grid gap-4 content-start">
          <Card className="p-5">
            <h2 className="font-bold text-grafite">Fechamento do período</h2>
            <div className="mt-1 h-0.5 w-9 rounded-full bg-verde" />

            <div className="mt-4 flex items-baseline gap-2">
              <span className="text-3xl font-extrabold text-verde-escuro tnum">
                {conversao != null ? `${fmtNum(conversao, 0)}%` : '—'}
              </span>
              <span className="text-sm text-gray-500">de conversão</span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-lg bg-verde-claro px-3 py-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wide text-verde-escuro">Vendidos</p>
                <p className="text-xl font-extrabold text-verde-escuro tnum">{fmtNum(situacao.ganhos, 0)}</p>
              </div>
              <div className="rounded-lg bg-gray-100 px-3 py-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500">Perdidos</p>
                <p className="text-xl font-extrabold text-grafite tnum">{fmtNum(situacao.perdidos, 0)}</p>
              </div>
            </div>

            <p className="mt-3 text-xs text-gray-400">{dash.periodoRotulo}</p>
          </Card>

          <Card className="p-5">
            <h2 className="font-bold text-grafite">Tarefas</h2>
            <div className="mt-1 h-0.5 w-9 rounded-full bg-verde" />
            <div className="mt-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-600">Atrasadas</span>
                <Badge v={dash.tarefas.atrasadas > 0 ? 'vermelho' : 'cinza'}>
                  {fmtNum(dash.tarefas.atrasadas, 0)}
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-600">Para hoje</span>
                <Badge v={dash.tarefas.hoje > 0 ? 'amarelo' : 'cinza'}>
                  {fmtNum(dash.tarefas.hoje, 0)}
                </Badge>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}
