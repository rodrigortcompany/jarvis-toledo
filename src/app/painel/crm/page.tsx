// CRM Comercial (Fase 2, PLANO Parte 2) — Funil de vendas estilo Pipedrive.
// Server Component: guarda de acesso (guardCRM), busca os negócios no escopo da
// vendedora (escopoVendedor) ou de todas (gestão, com filtros por vendedora e
// funil), agrupa com src/domain/crm.ts (puro, testado) e entrega ao board client.
// KPIs no topo retratam o funil e o resultado do mês. Nada de mutação aqui —
// tudo passa pelas server actions de ./actions.ts (exigirPapel no topo).

import Link from 'next/link'
import { db, fmtNum } from '@/lib/data'
import { Btn, Card, Input, Kpi, PageHeader, Select } from '@/components/ui'
import { colunasDoBoard, type EtapaConfig } from '@/domain/etapas-funil'
import { intervaloPeriodo } from '@/domain/dashboard'
import { fracaoDoMes, fraseTime, fraseVendedora, progressoMeta } from '@/domain/meta'
import { FiltroPeriodoPills } from '@/components/filtro-periodo'
import {
  agruparFunil,
  situacaoLiberacao,
  filtrarPorLiberacao,
  contarTarefasAbertas,
  nomeNegocio,
  COLUNAS_FUNIL,
  TIPOS_FUNIL,
  funilAcumulado,
  type CardNegocio,
  type EtapaFunil,
} from '@/domain/crm'
import { hojeSP } from '@/domain/kanban'
import { tabelaDe } from '@/domain/tabela-preco'
import { entradaDaProposta } from '@/domain/taxa-cartao'
import { guardCRM, escopoVendedor, podeGerirFunil, type VendedoraRow } from './shared'
import { casaBusca } from '@/domain/busca-cliente'
import { FunilBoard } from './board'
import { FiltrosFunil } from './filtros-funil'
import { FunilConversao } from './funil-conversao'

// ── Linhas do PostgREST (embeds por FK) ─────────────────────────────────────

interface NegocioBoardRow {
  id: string
  etapa: string
  contato_nome: string | null
  contato_telefone: string | null
  cidade: string | null
  origem: string | null
  valor_estimado: number | string | null
  atualizado_em: string
  pedido_id: string | null
  com_nf: boolean | null
  tabela_preco: string | null
  orc_entrada_pct?: number | string | null
  cliente: { nome: string; telefones: string[] | null } | null
  vendedor: { nome: string } | null
}

interface TarefaRow {
  data_tarefa: string | null
  concluida: boolean
}

function paraCard(r: NegocioBoardRow): CardNegocio {
  const telCliente = Array.isArray(r.cliente?.telefones) ? r.cliente!.telefones[0] : null
  return {
    id: r.id,
    etapa: r.etapa as EtapaFunil,
    cliente: nomeNegocio({ cliente: r.cliente?.nome ?? null, contatoNome: r.contato_nome }),
    telefone: telCliente ?? r.contato_telefone ?? null,
    cidade: r.cidade,
    vendedor: r.vendedor?.nome ?? null,
    origem: r.origem,
    valorEstimado: r.valor_estimado != null ? Number(r.valor_estimado) : null,
    atualizadoISO: r.atualizado_em,
    temPedido: Boolean(r.pedido_id),
    tabela: tabelaDe(r.com_nf, r.tabela_preco),
    entradaPctProposta: entradaDaProposta({ total: 0, entradaPctDaProposta: r.orc_entrada_pct, cartaoParcelas: null, entradaValor: null }),
    pedidoId: r.pedido_id,
    liberacao: 'N_A', // preenchido depois, com a liberação do pedido vinculado
  }
}

const FUNIS_VALIDOS = new Set(TIPOS_FUNIL.map((t) => t.valor))

/** Normaliza texto para busca tolerante a acentos/caixa. */
function semAcento(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
}

export default async function CrmPage({
  searchParams,
}: {
  searchParams: Promise<{
    vendedor?: string
    funil?: string
    busca?: string
    origem?: string
    valorMin?: string
    liberacao?: string
    periodo?: string
    de?: string
    ate?: string
    /** `?novo=1` — chega de "+ Novo orçamento", que agora entra pelo funil. */
    novo?: string
  }>
}) {
  const { perfil } = await guardCRM()
  const gestao = podeGerirFunil(perfil)
  const sp = await searchParams
  const hoje = hojeSP()

  // Escopo: vendedora vê só a carteira dela; gestão vê tudo e pode fixar filtro.
  const escopoFixo = escopoVendedor(perfil) // id da vendedora, ou null (gestão)
  const filtroVendedor = escopoFixo ?? (gestao && sp.vendedor ? sp.vendedor : null)
  const filtroFunil = sp.funil && FUNIS_VALIDOS.has(sp.funil as (typeof TIPOS_FUNIL)[number]['valor']) ? sp.funil : null

  // Início do mês no fuso da fábrica (para os KPIs de resultado).
  const mesInicioISO = `${hoje.slice(0, 8)}01T00:00:00-03:00`

  // ETAPAS CONFIGURADAS (migration 038) — ordem, nome e quais entram no board
  // vêm da tabela, não mais de um array no código. É o que faz a tela de Etapas
  // do funil ter efeito aqui.
  const { data: etapasData } = await db().from('toledo_etapas_funil').select('*').order('ordem')
  const etapasCfg = (etapasData ?? []) as EtapaConfig[]
  const colunasCfg = colunasDoBoard(etapasCfg)
  // Fallback para o padrão do código enquanto a tabela não tiver linhas — o
  // funil nunca pode aparecer sem colunas.
  const chavesBoard = colunasCfg.length > 0 ? colunasCfg.map((c) => c.chave) : [...COLUNAS_FUNIL]

  // ── Board (negócios nas colunas ativas do funil) ──
  let qBoard = db()
    .from('toledo_negocios')
    .select(
      `id, etapa, contato_nome, contato_telefone, cidade, origem, valor_estimado, atualizado_em, pedido_id,
       com_nf, tabela_preco, orc_entrada_pct,
       cliente:cliente_id(nome, telefones),
       vendedor:vendedor_id(nome)`,
    )
    .in('etapa', chavesBoard)
    .order('atualizado_em', { ascending: false })
  if (filtroVendedor) qBoard = qBoard.eq('vendedor_id', filtroVendedor)

  // PERÍODO — recorta pela ENTRADA do lead (criado_em), que é o que responde
  // "quanto entrou no mês". Recortar por atualizado_em faria um lead antigo
  // reaparecer só porque alguém mexeu nele hoje.
  //
  // Padrão 'tudo': o funil é uma foto do que está ABERTO agora, e abrir a tela
  // já filtrada em 30 dias esconderia negociação viva que começou antes.
  const rangeCrm = intervaloPeriodo(sp.periodo ?? 'tudo', hoje, sp.de, sp.ate)
  if (rangeCrm.tipo !== 'tudo') {
    qBoard = qBoard
      .gte('criado_em', `${rangeCrm.inicio}T00:00:00-03:00`)
      .lt('criado_em', `${rangeCrm.fim}T00:00:00-03:00`)
  }
  if (filtroFunil) qBoard = qBoard.eq('tipo_funil', filtroFunil)

  // PERDIDOS DO MESMO RECORTE — só para a linha de rodapé do funil de conversão.
  //
  // ⚠️ NÃO reaproveita o `perdidosMes` do KPI: aquele conta o MÊS inteiro e
  // ignora busca, origem e valor mínimo. Usar um lá e outro aqui colocaria dois
  // números com o mesmo nome na mesma tela — e nenhum dos dois pareceria errado.
  let qPerdidosFunil = db()
    .from('toledo_negocios')
    .select(
      'id, etapa, contato_nome, contato_telefone, origem, valor_estimado, com_nf, tabela_preco, orc_entrada_pct, cliente:cliente_id(nome, telefones)',
    )
    .eq('etapa', 'PERDIDO')
  if (filtroVendedor) qPerdidosFunil = qPerdidosFunil.eq('vendedor_id', filtroVendedor)
  if (rangeCrm.tipo !== 'tudo') {
    qPerdidosFunil = qPerdidosFunil
      .gte('criado_em', `${rangeCrm.inicio}T00:00:00-03:00`)
      .lt('criado_em', `${rangeCrm.fim}T00:00:00-03:00`)
  }
  if (filtroFunil) qPerdidosFunil = qPerdidosFunil.eq('tipo_funil', filtroFunil)

  // ── Resultado do mês (contagens leves) ──
  let qVendidos = db()
    .from('toledo_negocios')
    .select('id', { count: 'exact', head: true })
    .eq('etapa', 'VENDIDO')
    .gte('ganho_em', mesInicioISO)
  let qPerdidos = db()
    .from('toledo_negocios')
    .select('id', { count: 'exact', head: true })
    .eq('etapa', 'PERDIDO')
    .gte('perdido_em', mesInicioISO)
  if (filtroVendedor) {
    qVendidos = qVendidos.eq('vendedor_id', filtroVendedor)
    qPerdidos = qPerdidos.eq('vendedor_id', filtroVendedor)
  }
  if (filtroFunil) {
    qVendidos = qVendidos.eq('tipo_funil', filtroFunil)
    qPerdidos = qPerdidos.eq('tipo_funil', filtroFunil)
  }

  // ── Tarefas ABERTAS por negócio: alimentam o sinal de follow-up do card
  // (Rodrigo, 07/08/2026). Uma query só para o board inteiro — buscar por card
  // seria uma consulta por linha na tela.
  const qTarefasPorNegocio = db()
    .from('toledo_atividades_crm')
    .select('negocio_id, data_tarefa, concluida')
    .eq('tipo', 'TAREFA')
    .eq('concluida', false)
    .not('data_tarefa', 'is', null)
    .limit(5000)

  // ── Fila de tarefas do dia (no escopo da vendedora) ──
  let qTarefas = db()
    .from('toledo_atividades_crm')
    .select('data_tarefa, concluida, negocio:negocio_id!inner(vendedor_id)')
    .eq('tipo', 'TAREFA')
    .eq('concluida', false)
  if (filtroVendedor) qTarefas = qTarefas.eq('negocio.vendedor_id', filtroVendedor)

  // ── Vendedoras: SÓ a gestão recebe a lista (filtro + atribuição no quick-add).
  // A vendedora não leva nomes/UUIDs dos colegas no payload do Client Component. ──
  const qVendedoras = gestao
    ? db().from('toledo_profiles').select('user_id, nome, papel, ativo').in('papel', ['vendedor', 'admin']).eq('ativo', true).order('nome')
    : Promise.resolve({ data: [] as VendedoraRow[], error: null })

  // ── Clientes (picker do quick-add "cliente existente"): gestão vê todos; a
  // vendedora só a própria carteira (vendedor_dono_id) — sem expor a base inteira. ──
  // telefones vêm junto: a busca casa por nome OU celular (mapa mental 1.1).
  let qClientes = db().from('toledo_clientes').select('id, nome, telefones').order('nome')
  if (!gestao) qClientes = qClientes.eq('vendedor_dono_id', perfil.user_id)

  // ── META DO MÊS (Rodrigo, 04/08/2026: "a meta de cada vendedora deve ficar
  //    em FUNIL DE VENDAS, superior — meta com barra de progresso + frase") ──
  //
  // REALIZADO = negócios GANHOS no mês. É o número que a vendedora reconhece
  // como "o que eu vendi"; usar pedido liberado mediria o financeiro, não ela.
  let qGanhos = db()
    .from('toledo_negocios')
    .select('vendedor_id, valor_estimado')
    .eq('etapa', 'VENDIDO')
    .gte('ganho_em', mesInicioISO)
  if (filtroVendedor) qGanhos = qGanhos.eq('vendedor_id', filtroVendedor)

  const [rBoard, rVendidos, rPerdidos, rTarefas, rTarefasCard, rVendedoras, rClientes, rMetas, rGanhos, rMetaEmpresa, rPerdidosFunil] = await Promise.all([
    qBoard,
    qVendidos,
    qPerdidos,
    qTarefas,
    qTarefasPorNegocio,
    qVendedoras,
    qClientes,
    db().from('toledo_vendedores').select('user_id, meta_mensal_valor').eq('ativo', true),
    qGanhos,
    // Meta da EMPRESA do mês: é ela que manda na barra do time quando existe.
    db().from('toledo_metas_empresa').select('valor').eq('mes', hoje.slice(0, 7)).maybeSingle(),
    qPerdidosFunil,
  ])
  if (rBoard.error) throw new Error(`Erro ao carregar o funil: ${rBoard.error.message}`)

  // Escopo já travado na query (filtroVendedor) — a busca/origem/valor abaixo só
  // ESTREITA o que já está no escopo; jamais afrouxa (anti-IDOR preservado).
  const cardsEscopo = ((rBoard.data ?? []) as unknown as NegocioBoardRow[]).map(paraCard)

  // Produto no card (destaque pedido pelo Rodrigo): 1 query sobre os negócios do
  // escopo → resumo curto ("Telha Trapézio 40 +1"). Só estreita o já carregado.
  const idsBoard = cardsEscopo.map((c) => c.id)
  if (idsBoard.length > 0) {
    const { data: prods } = await db()
      .from('toledo_negocio_produtos')
      .select('negocio_id, descricao, produto:produto_id(nome)')
      .in('negocio_id', idsBoard)
      .order('created_at')
    const porNegocio = new Map<string, string[]>()
    for (const p of (prods ?? []) as unknown as { negocio_id: string; descricao: string | null; produto: { nome: string } | null }[]) {
      const nome = p.produto?.nome ?? p.descricao
      if (!nome) continue
      const lista = porNegocio.get(p.negocio_id) ?? []
      lista.push(nome)
      porNegocio.set(p.negocio_id, lista)
    }
    for (const c of cardsEscopo) {
      const lista = porNegocio.get(c.id)
      if (lista?.length) c.produtoResumo = lista.length === 1 ? lista[0] : `${lista[0]} +${lista.length - 1}`
    }
  }

  // Sinal de follow-up: tarefas abertas de cada negócio no card.
  const tarefasPorNegocio = new Map<string, { data_tarefa: string | null; concluida: boolean }[]>()
  for (const t of (rTarefasCard.data ?? []) as { negocio_id: string; data_tarefa: string | null; concluida: boolean }[]) {
    const lista = tarefasPorNegocio.get(t.negocio_id) ?? []
    lista.push({ data_tarefa: t.data_tarefa, concluida: t.concluida })
    tarefasPorNegocio.set(t.negocio_id, lista)
  }
  for (const c of cardsEscopo) c.tarefas = tarefasPorNegocio.get(c.id) ?? []

  // LIBERAÇÃO FINANCEIRA (mapa mental 1.2): o card VENDIDO fica AMARELO com a tag
  // "Aguardando liberação" até o financeiro confirmar o recebimento, e VERDE depois.
  // Só estreita o escopo já carregado — nenhuma vendedora enxerga pedido alheio.
  const pedidoIdPorNegocio = new Map<string, string>()
  for (const r of (rBoard.data ?? []) as unknown as NegocioBoardRow[]) {
    if (r.pedido_id) pedidoIdPorNegocio.set(r.id, r.pedido_id)
  }
  if (pedidoIdPorNegocio.size > 0) {
    const { data: peds } = await db()
      .from('toledo_pedidos')
      .select('id, numero, criado_em, liberado_em')
      .in('id', [...pedidoIdPorNegocio.values()])
    const porPedido = new Map(
      ((peds ?? []) as { id: string; numero: number; criado_em: string; liberado_em: string | null }[]).map((p) => [p.id, p]),
    )
    for (const c of cardsEscopo) {
      const ped = porPedido.get(pedidoIdPorNegocio.get(c.id) ?? '')
      if (!ped) continue
      c.pedidoNumero = ped.numero
      c.pedidoCriadoEm = ped.criado_em
      c.pedidoLiberadoEm = ped.liberado_em
      c.liberacao = situacaoLiberacao({ etapa: c.etapa, temPedido: true, liberadoEm: ped.liberado_em })
    }
  }

  // Opções de origem: distintas dentro do escopo carregado (uma vendedora nunca
  // enxerga origens de carteira alheia — elas nem chegam no payload dela).
  const origensDisponiveis = Array.from(
    new Set(cardsEscopo.map((c) => c.origem).filter((o): o is string => !!o && o.trim() !== '')),
  ).sort((a, b) => a.localeCompare(b, 'pt-BR'))

  // Filtros leves aplicados em memória sobre o escopo (sem tocar nos KPIs, que
  // seguem refletindo o escopo inteiro — vendedor/funil).
  const busca = (sp.busca ?? '').trim()
  const filtroOrigem = sp.origem && origensDisponiveis.includes(sp.origem) ? sp.origem : null
  const valorMinNum = sp.valorMin != null && sp.valorMin.trim() !== '' ? Number(sp.valorMin) : NaN
  const filtroValorMin = Number.isFinite(valorMinNum) && valorMinNum > 0 ? valorMinNum : null

  const cardsFiltrados = cardsEscopo.filter((c) => {
    // casaBusca é a MESMA regra do campo do modal: casa por texto OU por
    // telefone SEM MÁSCARA. Antes comparava a string crua, então digitar
    // "999330003" não achava "34 99933-0003" — do jeito que a pessoa copia o
    // número do WhatsApp, a busca não achava ninguém.
    if (busca && !casaBusca(c.cliente, c.telefone, busca)) return false
    if (filtroOrigem && c.origem !== filtroOrigem) return false
    if (filtroValorMin != null && (c.valorEstimado ?? 0) < filtroValorMin) return false
    return true
  })
  // Filtro da tag de liberação (mapa mental 1.2): "o vendedor quer ver os que
  // estão aguardando liberação pra cobrar o financeiro pra liberar logo".
  const filtroLiberacao = sp.liberacao === 'AGUARDANDO' || sp.liberacao === 'LIBERADO' ? sp.liberacao : null
  // O MESMO conjunto alimenta o kanban e o funil de conversão. Se o gráfico
  // usasse outro recorte, ele contradiria as colunas logo abaixo dele na mesma
  // tela — e quem confere passaria a achar que o sistema erra.
  const cardsNoBoard = filtrarPorLiberacao(cardsFiltrados, filtroLiberacao)
  const colunas = agruparFunil(
    cardsNoBoard,
    hoje,
    colunasCfg.map((c) => ({ chave: c.chave, rotulo: c.rotulo, cor: c.cor })),
  )

  // ── Funil de conversão (bloco colapsável abaixo dos KPIs) ────────────────
  const linhasFunil = funilAcumulado(
    cardsNoBoard.map((c) => ({ etapa: c.etapa, valor: c.valorEstimado })),
  )
  // Os perdidos passam pelos MESMOS filtros de texto/origem/valor que os cards.
  const perdidosFunil = ((rPerdidosFunil.data ?? []) as unknown as NegocioBoardRow[])
    .map(paraCard)
    .filter((c) => {
      if (busca && !casaBusca(c.cliente, c.telefone, busca)) return false
      if (filtroOrigem && c.origem !== filtroOrigem) return false
      if (filtroValorMin != null && (c.valorEstimado ?? 0) < filtroValorMin) return false
      return true
    })
  const valorPerdidoFunil = perdidosFunil.reduce((s, c) => s + (c.valorEstimado ?? 0), 0)

  const vendedoras: VendedoraRow[] = ((rVendedoras.data ?? []) as unknown as VendedoraRow[]).map((v) => ({
    user_id: v.user_id,
    nome: v.nome,
    papel: v.papel,
    ativo: v.ativo,
  }))
  const clientes = ((rClientes.data ?? []) as unknown as { id: string; nome: string; telefones: string[] | null }[]).map(
    (c) => ({ id: c.id, nome: c.nome, telefones: c.telefones ?? [] }),
  )

  // KPIs — ativos = tudo que está no board menos os já vendidos.
  const ativos = cardsEscopo.filter((c) => c.etapa !== 'VENDIDO')
  const leadsAbertos = ativos.length
  const valorFunil = ativos.reduce((s, c) => s + (c.valorEstimado ?? 0), 0)
  const vendidosMes = rVendidos.count ?? 0
  const perdidosMes = rPerdidos.count ?? 0

  // ── Progresso da meta ────────────────────────────────────────────────────
  const metaPorVendedora = new Map<string, number>()
  for (const m of (rMetas.data ?? []) as { user_id: string; meta_mensal_valor: number | string | null }[]) {
    const v = Number(m.meta_mensal_valor)
    if (Number.isFinite(v) && v > 0) metaPorVendedora.set(m.user_id, v)
  }
  const ganhoPorVendedora = new Map<string, number>()
  for (const g of (rGanhos.data ?? []) as { vendedor_id: string | null; valor_estimado: number | string | null }[]) {
    if (!g.vendedor_id) continue
    ganhoPorVendedora.set(g.vendedor_id, (ganhoPorVendedora.get(g.vendedor_id) ?? 0) + Number(g.valor_estimado ?? 0))
  }

  // A vendedora vê A DELA; quem olha o time vê o time somado. São perguntas
  // diferentes e por isso a frase também é outra (domain/meta).
  const meuId = escopoFixo ?? perfil.user_id
  const progressoPessoal = progressoMeta(metaPorVendedora.get(meuId) ?? null, ganhoPorVendedora.get(meuId) ?? 0, hoje)
  const progressosTime = [...metaPorVendedora.keys()].map((uid) =>
    progressoMeta(metaPorVendedora.get(uid) ?? null, ganhoPorVendedora.get(uid) ?? 0, hoje),
  )
  const primeiroNome = (perfil.nome ?? '').trim().split(/\s+/)[0] ?? ''
  // ⚠️ A META SAI DAQUI ANTES DA FRASE — e a frase recebe ELA.
  // A META DA EMPRESA MANDA quando cadastrada (Rodrigo, 04/08/2026). A soma das
  // individuais é o fallback — assim o painel do time nunca fica sem barra só
  // porque ninguém definiu a meta geral ainda.
  //
  // 🔴 BUG QUE ISSO CORRIGE (Rodrigo, 05/08/2026): a frase calculava a própria
  // meta somando as individuais (R$ 750 mil) enquanto a barra usava a da
  // empresa (R$ 2 mi). O cartão dizia "3,3% da meta" no texto e "1,2%" no
  // número grande, e "faltam R$ 725.351" era contra uma meta que a tela nem
  // mostrava. Uma barra, uma meta.
  const metaEmpresaMes = Number((rMetaEmpresa.data as { valor: number | string } | null)?.valor ?? 0)
  const metaTime = metaEmpresaMes > 0 ? metaEmpresaMes : progressosTime.reduce((a, p) => a + (p.meta ?? 0), 0)
  const feitoTime = progressosTime.reduce((a, p) => a + p.realizado, 0)
  const cartaoMeta = gestao
    ? { ...fraseTime(progressosTime, hoje, metaTime), progresso: null as ReturnType<typeof progressoMeta> | null }
    : { ...fraseVendedora(progressoPessoal, primeiroNome), progresso: progressoPessoal }
  const pctBarra = gestao
    ? metaTime > 0
      ? Math.min(100, Math.round((feitoTime / metaTime) * 1000) / 10)
      : 0
    : Math.min(100, progressoPessoal.percentual)
  const temBarra = gestao ? metaTime > 0 : progressoPessoal.meta != null

  const fracaoDoMesPct = (gestao ? progressosTime[0]?.ritmoEsperado ?? fracaoDoMes(hoje) : progressoPessoal.ritmoEsperado) * 100

  const fila = contarTarefasAbertas((rTarefas.data ?? []) as unknown as TarefaRow[], hoje)
  const totalTarefas = fila.hoje + fila.atrasadas

  return (
    <div>
      {/* ── META DO MÊS, NO TOPO ─────────────────────────────────────────
          "A meta de cada vendedora deve ficar em FUNIL DE VENDAS, superior
          (meta com barra de progresso + frase motivacional) pra cima!"
          (Rodrigo, 04/08/2026).

          A vendedora vê A DELA, com o nome dela. Kaique e Jefferson veem o TIME
          somado — e a frase do time nunca aponta quem está atrás pelo nome:
          painel que expõe vira constrangimento, não gestão. */}
      <div className="mb-5 overflow-hidden rounded-2xl bg-gradient-to-br from-verde-escuro to-grafite p-5 text-white shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-lg font-extrabold leading-tight">{cartaoMeta.titulo}</p>
            <p className="mt-1 text-sm text-white/80">{cartaoMeta.sub}</p>
          </div>
          {temBarra && (
            <div className="text-right">
              <p className="text-3xl font-extrabold leading-none tnum">{fmtNum(pctBarra, 1)}%</p>
              <p className="mt-1 text-xs text-white/70">
                {gestao
                  ? `R$ ${fmtNum(feitoTime, 0)} de R$ ${fmtNum(metaTime, 0)}`
                  : `R$ ${fmtNum(progressoPessoal.realizado, 0)} de R$ ${fmtNum(progressoPessoal.meta ?? 0, 0)}`}
              </p>
            </div>
          )}
        </div>

        {temBarra && (
          <div className="mt-4">
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/20">
              <div
                className={pctBarra >= 100 ? 'h-full bg-amber-300' : 'h-full bg-white'}
                style={{ width: `${Math.min(100, Math.max(0, pctBarra))}%` }}
              />
            </div>
            {/* Marca de ritmo: onde a barra DEVERIA estar hoje. Sem ela, 40% no
                dia 5 e 40% no dia 25 parecem a mesma coisa. */}
            <p className="mt-1.5 text-[11px] text-white/60">
              {fmtNum(fracaoDoMesPct, 0)}% do mês corrido — a barra deveria estar por aí.
            </p>
          </div>
        )}
      </div>

      <PageHeader
        titulo="Funil de Vendas"
        sub={gestao ? 'CRM comercial — todas as vendedoras' : 'CRM comercial — minha carteira'}
        acoes={
          <>
            <Link
              href="/painel/crm/produtos"
              className="inline-flex items-center rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
            >
              Produtos
            </Link>
            <Link
              href="/painel/crm/tarefas"
              className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
            >
              Tarefas
              {fila.hoje > 0 && (
                <span className="inline-flex items-center rounded bg-verde-claro px-1.5 py-0.5 text-[11px] font-bold text-verde-escuro tnum">
                  {fila.hoje} hoje
                </span>
              )}
              {fila.atrasadas > 0 && (
                <span className="inline-flex items-center rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-bold text-red-700 tnum">
                  {fila.atrasadas} atrasada{fila.atrasadas === 1 ? '' : 's'}
                </span>
              )}
              {totalTarefas === 0 && <span className="text-[11px] font-bold text-gray-400">em dia</span>}
            </Link>
          </>
        }
      />

      {/* KPIs do funil (não mudam com a busca; refletem o escopo atual) */}
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi titulo="Leads abertos" valor={String(leadsAbertos)} v="azul" />
        <Kpi titulo="Valor no funil" valor={`R$ ${fmtNum(valorFunil)}`} v="ouro" />
        <Kpi titulo="Vendidos no mês" valor={String(vendidosMes)} v="verde" />
        <Kpi titulo="Perdidos no mês" valor={String(perdidosMes)} v="vermelho" />
      </div>

      {/* Funil de conversão — fechado por padrão (Rodrigo, 14/08): a tela é
          operação diária, e o gráfico aberto empurraria o kanban para baixo da
          dobra todo dia. */}
      <FunilConversao linhas={linhasFunil} perdidos={perdidosFunil.length} valorPerdido={valorPerdidoFunil} />

      {/* Filtros que aplicam SOZINHOS — ver filtros-funil.tsx. A busca/origem/
          valor é pra todos; o filtro por vendedora só aparece pra gestão
          (escopoVendedor === null): a vendedora fica travada na própria carteira
          (anti-IDOR). Continua tudo via searchParams, filtragem no servidor. */}
      <Card className="mb-6 p-4">
        {/* PERÍODO — fecha as quatro telas que o Rodrigo pediu (funil,
            orçamentos, pedidos e painel). Fica acima dos outros filtros porque
            é o recorte mais amplo: define QUAIS leads existem na tela. */}
        <div className="mb-3 border-b border-gray-100 pb-3">
          <FiltroPeriodoPills intervaloRotulo={rangeCrm.tipo === 'tudo' ? undefined : rangeCrm.rotulo} />
        </div>
        <FiltrosFunil
          inicial={{
            busca: sp.busca ?? '',
            vendedor: sp.vendedor ?? '',
            funil: sp.funil ?? '',
            origem: filtroOrigem ?? '',
            valorMin: sp.valorMin ?? '',
            liberacao: filtroLiberacao ?? '',
          }}
          vendedoras={vendedoras.map((v) => ({ user_id: v.user_id, nome: v.nome }))}
          origens={origensDisponiveis}
          gestao={gestao}
          tiposFunil={TIPOS_FUNIL.map((t) => ({ valor: t.valor, rotulo: t.rotulo }))}
        />
      </Card>

      <FunilBoard colunas={colunas} vendedoras={vendedoras} clientes={clientes} podeGerir={gestao} abrirNovo={sp.novo === '1'} />
    </div>
  )
}
