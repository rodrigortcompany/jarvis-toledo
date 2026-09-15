import 'server-only'
import { db } from '@/lib/data'
import { faltaParaMeta, progressoMeta } from '@/domain/meta'
import { intervaloPeriodo } from '@/domain/dashboard'
import { hojeSP } from '@/domain/kanban'
import { telasDaConfig, type ChavePainelTv, type ConfigTv } from '@/domain/painel-tv'
import { agregarProducao, type LinhasProducao } from '@/domain/producao-agregada'
import { linhasOuFalha, type Leitura } from '@/domain/leitura'
import { agregarEntregas, type LinhaRomaneio, type LinhasEntregas, type PedidoEmAberto } from '@/domain/entregas-agregadas'
import { comPedidosSemProducao, type OpDoPedido, type VinculoDeCarga } from '@/domain/carga'
import { funilAberto } from '@/domain/funil-agregado'
import { agingDaCarteira, carteiraAReceber, recebidoNoPeriodo, totalAReceber } from '@/domain/financeiro-agregado'
import { totalVencido } from '@/domain/recebivel'
import { maisUrgentesPrimeiro, materiaisAbaixoDoMinimo, materiaisComMinimo, type LinhaMaterial } from '@/domain/estoque-agregado'
import {
  agregarVisaoGeral,
  visaoGeralParaParede,
  inicioDoMesSP,
  type ApelidoDeVendedor,
  type LinhasVisaoGeral,
  type MaterialEmEstoque,
  type NomeDePerfil,
  type ProdutoDaVenda,
  type ProdutoDoCatalogo,
  type VendaDoMes,
  type VisaoGeralDaParede,
} from '@/domain/visao-geral'
import {
  lerLinhasEstoque,
  lerLinhasFinanceiro,
  lerLinhasFunil,
  lerLinhasProducao,
  type LinhasFinanceiro,
  type LinhasFunil,
} from '@/app/painel/dashboards/metricas'

/**
 * O PACOTE DA PAREDE — o que viaja do servidor para a TV.
 *
 * 🔴 SÓ OS PAINÉIS LIGADOS VIAJAM. Painel desligado não tem a chave no pacote,
 * nem com `null`: esconder o bloco no client deixaria o número no JSON, visível
 * para quem abrir a aba de rede de uma rota pública (a auditoria de
 * `dashboards/shared.ts` já pegou esse erro uma vez — "esconder o menu não é
 * esconder o dado").
 *
 * 🔴 CHAVE AUSENTE DE PAINEL LIGADO = LEITURA FALHOU. Cada painel é lido
 * isolado; se um cai, os outros seguem e a parede diz "não consegui ler" no
 * lugar dele. O que NUNCA acontece é um erro de banco virar R$ 0 na parede —
 * zero é afirmação ("não vendemos nada"), e a fábrica decide em cima dela.
 */
export interface DadosTv {
  empresa: string
  /** ISO — quando o servidor leu. É a hora que a parede mostra como "lido". */
  lidoEm: string
  segundosPorTela: number
  telas: ChavePainelTv[]
  /**
   * A primeira tela: vendas do mês da empresa toda, por vendedor e por produto, e
   * o estoque de agora (`domain/visao-geral`). As listas viajam CORTADAS no que a
   * tela desenha, com a contagem do resto.
   */
  visaoGeral?: VisaoGeralDaParede
  /**
   * `ritmoPct`: quanto do mês já passou, de 0 a 100 — onde a barra DEVERIA estar
   * hoje. `falta`: quanto falta para a meta, nunca negativo. Sem meta, `meta`,
   * `percentual`, `noRitmo`, `ritmoPct` e `falta` são `null` juntos — nunca 0.
   */
  vendasMes?: {
    realizado: number
    meta: number | null
    percentual: number | null
    noRitmo: boolean | null
    ritmoPct: number | null
    falta: number | null
    /**
     * Com meta, o realizado é só de quem tem meta individual (a barra do time).
     * `true` quando isso DIFERE do vendido pela empresa toda — aí a tela diz "por
     * quem tem meta", senão a visão geral (empresa toda) e esta tela mostrariam
     * dois "vendido no mês" diferentes girando lado a lado.
     */
    soQuemTemMeta?: boolean
  }
  producao?: { emProducao: number; naFila: number; produzidoM2: number; maquinasFora: number; maquinas: { nome: string; operando: boolean }[] }
  entregas?: { emRota: number; entreguesNoMes: number; prontosParaCarregar: number; previstasHoje: number }
  funil?: { etapa: string; valor: number; quantidade: number }[]
  financeiro?: { aReceber: number; vencido: number; recebidoNoMes: number }
  /** `comMinimo`: quantos materiais têm mínimo cadastrado — zero abaixo com zero réguas não é "tudo em dia". */
  estoque?: { abaixoDoMinimo: number; comMinimo: number; itens: { nome: string; atual: number; minimo: number }[] }
}

const EMPRESA = 'Toledo Metais'

/**
 * VENDAS DO MÊS contra a meta do time — ESPELHO da home executiva
 * (`src/app/painel/page.tsx:89-123`) e do cartão do time no CRM
 * (`src/app/painel/crm/page.tsx:412-416`).
 *
 * 🔴 O REALIZADO É O GANHO NO FUNIL, NÃO O FATURAMENTO LIBERADO. As duas telas
 * que já mostram "meta do mês" medem `toledo_negocios` VENDIDO com `ganho_em`
 * no mês. `faturamentoDoPeriodo` (pedido liberado pelo financeiro) responde
 * outra pergunta e diverge de propósito (ver o topo de
 * `domain/painel-comercial.ts`). Se a parede usasse faturamento, a TV diria
 * "30%" e a home "55%" para a MESMA meta no mesmo dia — é o bug das duas
 * verdades que `fraseTime` documenta (05/08/2026).
 *
 * 🔴 A META SEGUE A MESMA REGRA DAS DUAS TELAS: a da empresa manda; sem ela, a
 * soma das metas individuais. Só quando as duas são zero a parede diz "sem
 * meta" — e aí `meta`, `percentual` e `noRitmo` são `null`, nunca 0.
 *
 * ⚠️ Com meta, o realizado é o da home: soma só de quem TEM meta individual
 * (é a barra do time). Sem meta nenhuma, esse recorte daria R$ 0 por
 * construção — e a home nem mostra o bloco nesse caso, então não há número com
 * que divergir. Aí a parede mostra o ganho do mês da empresa inteira, que é o
 * que "Vendido no mês" afirma.
 */
async function lerVendasMes(hoje: string): Promise<NonNullable<DadosTv['vendasMes']>> {
  const mesAtual = hoje.slice(0, 7)
  const [metasCfg, metaEmp, ganhosMes] = await Promise.all([
    db().from('toledo_vendedores').select('user_id, meta_mensal_valor').eq('ativo', true),
    db().from('toledo_metas_empresa').select('valor').eq('mes', mesAtual).maybeSingle(),
    db()
      .from('toledo_negocios')
      .select('vendedor_id, valor_estimado')
      .eq('etapa', 'VENDIDO')
      // O MESMO recorte da visão geral (`inicioDoMesSP`): as duas telas contam as mesmas vendas.
      .gte('ganho_em', inicioDoMesSP(hoje)),
  ])
  // 🔴 A home trata erro como lista vazia — lá o número some junto com o resto
  // da tela e alguém recarrega. Na parede ninguém recarrega: erro lido como
  // vazio viraria "R$ 0 vendido" no ar por três minutos.
  const erro = metasCfg.error ?? metaEmp.error ?? ganhosMes.error
  if (erro) throw new Error(`vendas do mês: ${erro.message}`)

  const realizadoPor = new Map<string, number>()
  let ganhoDaEmpresa = 0
  for (const g of (ganhosMes.data ?? []) as { vendedor_id: string | null; valor_estimado: number | string | null }[]) {
    const valor = Number(g.valor_estimado ?? 0) || 0
    ganhoDaEmpresa += valor
    if (!g.vendedor_id) continue
    realizadoPor.set(g.vendedor_id, (realizadoPor.get(g.vendedor_id) ?? 0) + valor)
  }
  // Mesmo recorte da home: só quem tem meta entra na barra do time.
  const doTime = ((metasCfg.data ?? []) as { user_id: string; meta_mensal_valor: number | string | null }[])
    .map((m) => {
      const meta = Number(m.meta_mensal_valor) || 0
      return { meta, feito: realizadoPor.get(m.user_id) ?? 0 }
    })
    .filter((v) => v.meta > 0)

  const metaEmpresa = Number((metaEmp.data as { valor: number | string } | null)?.valor ?? 0) || 0
  const metaTime = metaEmpresa > 0 ? metaEmpresa : doTime.reduce((a, v) => a + v.meta, 0)
  const realizado = doTime.reduce((a, v) => a + v.feito, 0)

  if (!(metaTime > 0)) {
    return { realizado: Math.round(ganhoDaEmpresa * 100) / 100, meta: null, percentual: null, noRitmo: null, ritmoPct: null, falta: null }
  }

  // 🔴 FATO, NÃO FRASE MOTIVACIONAL (crítica de 13/09, B3). A parede usava o
  // título de `fraseTime` — "O time precisa de você hoje" — que é para o Kaique e
  // o Jefferson na home, não para quem passa de empilhadeira. O pacote leva o
  // que a frase escondia: onde a barra deveria estar hoje e quanto falta.
  const prog = progressoMeta(metaTime, realizado, hoje)
  return {
    realizado: prog.realizado,
    meta: metaTime,
    percentual: prog.percentual,
    noRitmo: prog.noRitmo,
    ritmoPct: Math.round(prog.ritmoEsperado * 1000) / 10,
    falta: faltaParaMeta(prog),
    // Comparado em centavos: somas em ponto flutuante de listas diferentes não batem por 0,000001.
    soQuemTemMeta: Math.round(realizado * 100) !== Math.round(ganhoDaEmpresa * 100),
  }
}

/**
 * PRODUÇÃO — a MESMA conta do dashboard de produção (`agregarProducao`), com o
 * período do MÊS CORRENTE (preset `mes_atual` de `PERIODOS`).
 *
 * 🔴 NÃO usa `dashboardProducao`. Aquela função lê consulta com erro como lista
 * vazia (as telas logadas toleram), e aqui isso virava "0 ordens rodando", "0 m²"
 * e — pior — "Nenhuma máquina parada" em verde, a afirmação de segurança, numa
 * tela que ninguém recarrega. `lerLinhasProducao` lança; `lerIsolado` captura e
 * o painel sai do pacote, e a parede diz "não consegui ler".
 *
 * Em produção, na fila e máquinas são FOTO de agora; só o m² é do período. O
 * painel escreve isso na tela ("agora" / "no mês").
 *
 * ⚠️ A agregação só guarda o NOME das máquinas que estão fora de operação, por
 * isso a lista aqui é só delas.
 */
function producaoDaParede(linhas: LinhasProducao, hoje: string): NonNullable<DadosTv['producao']> {
  const p = agregarProducao(linhas, intervaloPeriodo('mes_atual', hoje))
  return {
    emProducao: p.ops.em_producao,
    naFila: p.ops.pendente,
    produzidoM2: p.producaoM2,
    maquinasFora: p.maquinas.fora,
    maquinas: p.maquinas.lista.map((m) => ({ nome: m.nome, operando: false })),
  }
}

// ─── Entregas ───────────────────────────────────────────────────────────────

/**
 * As cinco consultas das entregas: cargas ativas, cargas entregues no mês,
 * pedidos em aberto, as OPs deles e os vínculos deles com cargas.
 */
export type LeiturasEntregas = [
  Leitura<LinhaRomaneio>,
  Leitura<LinhaRomaneio>,
  Leitura<PedidoEmAberto>,
  Leitura<OpDoPedido>,
  Leitura<VinculoDeCarga>,
]

const NADA_LIDO = { data: [], error: null }

/**
 * Não há dashboard de entregas para compartilhar consulta: ela nasce aqui.
 *
 * ⚠️ As cargas vêm em DUAS consultas recortadas (as ativas; as entregues no mês)
 * em vez de "todas": a tabela só cresce, e o teto de linhas do PostgREST
 * cortaria em silêncio justamente as mais novas. O recorte do banco é só um
 * filtro grosso — quem decide o que conta é `agregarEntregas`, com o dia em SP.
 *
 * 🔴 "PRONTOS PARA CARREGAR" LÊ SÓ PEDIDO EM ABERTO — liberado, sem carga
 * ENTREGUE e não retirado —, e depois só as OPs e os vínculos DESSES pedidos.
 * Antes lia todo pedido liberado e todo vínculo da história: passando de mil
 * linhas, o teto do PostgREST corta sem erro, e o corte cai justo nos mais
 * novos. O anti-join (`entregas` filtrado por ENTREGUE + `is null`) é do
 * PostgREST, conferido com a leitura de produção em 13/09/2026 (0 vínculos na
 * data — a semântica com carga entregue real ainda não teve dado para provar).
 *
 * ⚠️ Recorte do banco é filtro grosso: a decisão continua em
 * `pedidosProntosParaCarregar`, a MESMA conta da tela de Carregamento.
 */
async function consultarEntregas(hoje: string): Promise<LeiturasEntregas> {
  const { inicio, fim } = intervaloPeriodo('mes_atual', hoje)
  const [ativas, entreguesNoMes, abertos] = await Promise.all([
    db().from('toledo_romaneios').select('id, status, data_prevista, entregue_em').in('status', ['MONTANDO', 'CARREGANDO', 'EM_ROTA']).limit(1000),
    db()
      .from('toledo_romaneios')
      .select('id, status, data_prevista, entregue_em')
      .eq('status', 'ENTREGUE')
      .gte('entregue_em', `${inicio}T00:00:00-03:00`)
      .lt('entregue_em', `${fim}T00:00:00-03:00`)
      .limit(1000),
    db()
      .from('toledo_pedidos')
      .select('id, cliente_retira, retirada_cliente, sem_producao, entregas:toledo_romaneio_pedidos(romaneio:romaneio_id!inner(status))')
      .not('liberado_em', 'is', null)
      .is('retirado_em', null)
      .eq('entregas.romaneio.status', 'ENTREGUE')
      .is('entregas', null)
      .limit(1000),
  ])

  const pedidos = abertos as unknown as Leitura<PedidoEmAberto>
  const ids = (pedidos.data ?? []).map((p) => p.id)
  // Sem pedido em aberto (ou com a leitura deles falhando) não há o que
  // perguntar: `lerLinhasEntregas` lança pelo erro de `pedidos`, se houver.
  if (pedidos.error || ids.length === 0) {
    return [ativas as Leitura<LinhaRomaneio>, entreguesNoMes as Leitura<LinhaRomaneio>, pedidos, NADA_LIDO, NADA_LIDO]
  }

  const [ops, vinculos] = await Promise.all([
    db().from('toledo_ordens_producao').select('pedido_id, status').in('pedido_id', ids).limit(5000),
    db().from('toledo_romaneio_pedidos').select('pedido_id, romaneio:romaneio_id(status)').in('pedido_id', ids).limit(5000),
  ])
  // Pedido só de parafuso não tem OP e está pronto desde a liberação (15/09/2026) —
  // a mesma regra da tela de Carregamento.
  const semProducao = ((pedidos.data ?? []) as (PedidoEmAberto & { sem_producao?: boolean | null })[]).filter((p) => p.sem_producao).map((p) => p.id)
  const opsComSemProducao = ops.error ? (ops as Leitura<OpDoPedido>) : ({ ...ops, data: comPedidosSemProducao((ops.data ?? []) as OpDoPedido[], semProducao) } as Leitura<OpDoPedido>)
  return [
    ativas as Leitura<LinhaRomaneio>,
    entreguesNoMes as Leitura<LinhaRomaneio>,
    pedidos,
    opsComSemProducao,
    // O PostgREST tipa o embed `romaneio:romaneio_id(...)` como lista; na prática é um objeto.
    vinculos as unknown as Leitura<VinculoDeCarga>,
  ]
}

/**
 * Leitura das entregas que LANÇA quando qualquer consulta volta com erro.
 *
 * 🔴 Pedidos, OPs ou vínculos lidos como lista vazia virariam "0 prontos para
 * carregar" (ou, pior, OP sumida faria pedido na máquina parecer pronto);
 * cargas lidas como vazio, "Nenhuma prevista para hoje" — a parede afirmando
 * que o pátio está em dia porque o banco não respondeu.
 */
export async function lerLinhasEntregas(
  hoje: string,
  consultar: (hoje: string) => Promise<LeiturasEntregas> = consultarEntregas,
): Promise<LinhasEntregas> {
  const [ativas, entreguesNoMes, pedidos, ops, vinculos] = await consultar(hoje)
  return {
    romaneios: [...linhasOuFalha(ativas, 'as cargas ativas'), ...linhasOuFalha(entreguesNoMes, 'as cargas entregues no mês')],
    pedidos: linhasOuFalha(pedidos, 'os pedidos em aberto'),
    ops: linhasOuFalha(ops, 'as ordens de produção dos pedidos em aberto'),
    vinculos: linhasOuFalha(vinculos, 'os pedidos das cargas'),
  }
}

// ─── Visão geral ────────────────────────────────────────────────────────────

/**
 * As seis consultas da visão geral: vendas do mês, os itens delas, apelidos e
 * nomes dos vendedores, o catálogo ativo e se existe alguma movimentação de
 * estoque.
 */
export type LeiturasVisaoGeral = [
  Leitura<VendaDoMes>,
  Leitura<ProdutoDaVenda>,
  Leitura<ApelidoDeVendedor>,
  Leitura<NomeDePerfil>,
  Leitura<ProdutoDoCatalogo>,
  Leitura<{ id: string }>,
]

/**
 * O teto de linhas do PostgREST neste projeto. Passando dele o banco corta SEM
 * erro — e uma soma de vendas cortada é número errado com cara de certo. A
 * leitura que chega no teto lança (`lerLinhasVisaoGeral`).
 */
const TETO_DE_LINHAS = 1000

/**
 * As vendas do mês com o MESMO recorte de `lerVendasMes` (VENDIDO, `ganho_em` a
 * partir de `inicioDoMesSP`), e depois só os itens e os nomes DESSAS vendas —
 * nada de ler o histórico inteiro de itens e esbarrar no teto de linhas do
 * PostgREST.
 *
 * O nome vem do perfil de TODO vendedor que vendeu, ativo ou não: quem saiu no
 * meio do mês continua dono das vendas que fechou.
 *
 * O catálogo ativo e a existência de movimentação são lidos SEMPRE, com ou sem
 * venda: mês sem venda ainda precisa saber se o estoque foi lançado.
 */
async function consultarVisaoGeral(hoje: string): Promise<LeiturasVisaoGeral> {
  const [vendasLidas, catalogoLido, movimentacaoLida] = await Promise.all([
    db().from('toledo_negocios').select('id, vendedor_id, valor_estimado').eq('etapa', 'VENDIDO').gte('ganho_em', inicioDoMesSP(hoje)).limit(TETO_DE_LINHAS),
    db().from('toledo_produtos').select('id, nome').eq('ativo', true).limit(TETO_DE_LINHAS),
    // Só "existe alguma?": uma linha basta, sem contar a tabela inteira.
    db().from('toledo_movimentacao_estoque').select('id').limit(1),
  ])
  const vendas = vendasLidas as Leitura<VendaDoMes>
  const catalogo = catalogoLido as Leitura<ProdutoDoCatalogo>
  const movimentacao = movimentacaoLida as Leitura<{ id: string }>
  const linhas = vendas.data ?? []
  // Sem venda no mês (ou com a leitura delas falhando, ou passando do teto) não
  // há o que perguntar: `lerLinhasVisaoGeral` lança pelo erro ou pelo teto.
  if (vendas.error || linhas.length === 0 || linhas.length >= TETO_DE_LINHAS) {
    return [vendas, NADA_LIDO, NADA_LIDO, NADA_LIDO, catalogo, movimentacao]
  }

  const ids = linhas.map((v) => v.id)
  const vendedorIds = [...new Set(linhas.map((v) => v.vendedor_id).filter((id): id is string => Boolean(id)))]
  const [produtos, apelidos, perfis] = await Promise.all([
    // 🔴 SEM `descricao`: é texto livre do orçamento e a rota é pública (ver
    // ITEM_FORA_DO_CATALOGO em domain/visao-geral.ts). O que não é lido não vaza.
    db().from('toledo_negocio_produtos').select('negocio_id, produto_id, quantidade_m, unidade, subtotal, produto:produto_id(nome)').in('negocio_id', ids).limit(TETO_DE_LINHAS),
    // `.in()` com lista vazia devolveria ZERO linhas sem erro — aqui isso até
    // seria o certo, mas não pergunta ao banco o que já se sabe.
    vendedorIds.length > 0 ? db().from('toledo_vendedores').select('user_id, apelido').in('user_id', vendedorIds) : Promise.resolve(NADA_LIDO),
    vendedorIds.length > 0 ? db().from('toledo_profiles').select('user_id, nome').in('user_id', vendedorIds) : Promise.resolve(NADA_LIDO),
  ])
  return [
    vendas,
    // O PostgREST tipa o embed `produto:produto_id(nome)` como lista; na prática
    // é um objeto — o domínio aceita os dois (`nomeDoEmbed`).
    produtos as unknown as Leitura<ProdutoDaVenda>,
    apelidos as Leitura<ApelidoDeVendedor>,
    perfis as Leitura<NomeDePerfil>,
    catalogo,
    movimentacao,
  ]
}

/**
 * Leitura da visão geral que LANÇA quando qualquer consulta volta com erro.
 *
 * 🔴 Cada falha lida como vazio vira uma afirmação falsa na primeira tela:
 * vendas → "Nenhuma venda fechada no mês"; itens → "Nenhum produto vendido"
 * com vendas na tela ao lado; nomes → o ranking inteiro como "Vendedor sem
 * cadastro"; catálogo → produto que não vendeu sumindo da ponta "menos vendido"
 * da lista; movimentação → estoque nunca lançado parecendo lançado (ou o
 * contrário); estoque → "0 kg" de bobina, num dia em que só o banco não
 * respondeu. E leitura que CHEGA NO TETO de linhas também lança: o banco cortou
 * sem avisar, e a soma estaria pela metade.
 */
export async function lerLinhasVisaoGeral(
  hoje: string,
  consultar: (hoje: string) => Promise<LeiturasVisaoGeral> = consultarVisaoGeral,
  lerMateriais: () => Promise<MaterialEmEstoque[]> = () => lerLinhasEstoque(),
): Promise<LinhasVisaoGeral> {
  const [[vendas, produtos, apelidos, perfis, catalogo, movimentacao], materiais] = await Promise.all([consultar(hoje), lerMateriais()])
  const abaixoDoTeto = <T>(lidas: T[], oQue: string): T[] => {
    if (lidas.length >= TETO_DE_LINHAS) throw new Error(`Não consegui ler ${oQue}: chegou no teto de ${TETO_DE_LINHAS} linhas`)
    return lidas
  }
  return {
    vendas: abaixoDoTeto(linhasOuFalha(vendas, 'as vendas do mês'), 'as vendas do mês'),
    produtos: abaixoDoTeto(linhasOuFalha(produtos, 'os produtos das vendas do mês'), 'os produtos das vendas do mês'),
    vendedores: linhasOuFalha(apelidos, 'os apelidos dos vendedores'),
    perfis: linhasOuFalha(perfis, 'os nomes dos vendedores'),
    catalogo: abaixoDoTeto(linhasOuFalha(catalogo, 'o catálogo de produtos'), 'o catálogo de produtos'),
    materiais,
    temMovimentacao: linhasOuFalha(movimentacao, 'as movimentações de estoque').length > 0,
  }
}

// ─── Funil, financeiro e estoque ────────────────────────────────────────────

/**
 * FUNIL — a MESMA conta do funil de `dashboardComercial` e do bloco de funil do
 * dashboard comercial (`domain/funil-agregado`), com as etapas ABERTAS como a
 * equipe configurou. É foto de agora: o mês não entra.
 */
function funilDaParede(linhas: LinhasFunil): NonNullable<DadosTv['funil']> {
  return funilAberto(linhas.negocios, linhas.etapas).map((e) => ({ etapa: e.etapa, valor: e.valor, quantidade: e.n }))
}

/**
 * FINANCEIRO — a mesma conta do cockpit do financeiro (`financeiro/page.tsx`):
 * "A receber" e "vencido" são a carteira de agora; "Recebido no mês" é caixa do
 * mês corrente. Os três nomes são os do cockpit, então os números têm que ser
 * os dele.
 */
function financeiroDaParede(linhas: LinhasFinanceiro, hoje: string): NonNullable<DadosTv['financeiro']> {
  const carteira = carteiraAReceber(linhas.pedidos, linhas.pagamentos, linhas.recebiveis)
  return {
    aReceber: totalAReceber(carteira),
    vencido: totalVencido(agingDaCarteira(carteira, hoje)),
    recebidoNoMes: recebidoNoPeriodo(linhas.pagamentos, intervaloPeriodo('mes_atual', hoje)),
  }
}

/**
 * ESTOQUE — os mesmos "abaixo do mínimo" do dashboard de estoque, com os mais
 * urgentes primeiro: a parede só tem espaço para alguns nomes, e são esses que
 * têm que estar lá.
 */
function estoqueDaParede(mats: LinhaMaterial[]): NonNullable<DadosTv['estoque']> {
  const baixos = materiaisAbaixoDoMinimo(mats)
  return {
    abaixoDoMinimo: baixos.length,
    comMinimo: materiaisComMinimo(mats),
    itens: maisUrgentesPrimeiro(baixos).map((m) => ({ nome: m.nome, atual: m.estoque, minimo: m.minimo })),
  }
}

/**
 * De onde a parede lê cada painel. Injetável só para teste: é assim que se
 * prova, sem banco, que uma leitura que falha não vira número na TV.
 */
export interface LeitoresTv {
  vendasMes: (hoje: string) => Promise<NonNullable<DadosTv['vendasMes']>>
  linhasProducao: () => Promise<LinhasProducao>
  linhasEntregas: (hoje: string) => Promise<LinhasEntregas>
  linhasFunil: () => Promise<LinhasFunil>
  linhasFinanceiro: () => Promise<LinhasFinanceiro>
  linhasEstoque: () => Promise<LinhaMaterial[]>
  linhasVisaoGeral: (hoje: string) => Promise<LinhasVisaoGeral>
}

const LEITORES: LeitoresTv = {
  vendasMes: lerVendasMes,
  linhasProducao: () => lerLinhasProducao(),
  linhasEntregas: (hoje) => lerLinhasEntregas(hoje),
  linhasFunil: () => lerLinhasFunil(),
  linhasFinanceiro: () => lerLinhasFinanceiro(),
  linhasEstoque: () => lerLinhasEstoque(),
  linhasVisaoGeral: (hoje) => lerLinhasVisaoGeral(hoje),
}

/** Lê um painel sem deixar a falha dele derrubar a parede inteira — ver o topo do arquivo. */
async function lerIsolado<T>(chave: ChavePainelTv, ler: () => Promise<T>): Promise<T | undefined> {
  try {
    return await ler()
  } catch (e) {
    console.error(`[painel-tv] leitura do painel ${chave} falhou:`, e)
    return undefined
  }
}

/**
 * Monta o pacote a partir de uma configuração JÁ RESOLVIDA pelo código
 * (`resolverCodigoTv`). Quem chama é responsável por ter conferido o código e o
 * rate limit antes — esta função não sabe que existe internet.
 */
export async function montarDadosTv(config: ConfigTv, leitores: LeitoresTv = LEITORES): Promise<DadosTv> {
  const telas = telasDaConfig(config)
  const hoje = hojeSP()
  const ligado = (chave: ChavePainelTv) => telas.includes(chave)

  const [visaoGeral, vendasMes, producao, entregas, funil, financeiro, estoque] = await Promise.all([
    ligado('VISAO_GERAL')
      ? lerIsolado('VISAO_GERAL', async () => visaoGeralParaParede(agregarVisaoGeral(await leitores.linhasVisaoGeral(hoje))))
      : Promise.resolve(undefined),
    ligado('VENDAS_MES') ? lerIsolado('VENDAS_MES', () => leitores.vendasMes(hoje)) : Promise.resolve(undefined),
    ligado('PRODUCAO')
      ? lerIsolado('PRODUCAO', async () => producaoDaParede(await leitores.linhasProducao(), hoje))
      : Promise.resolve(undefined),
    ligado('ENTREGAS')
      ? lerIsolado('ENTREGAS', async () => agregarEntregas(await leitores.linhasEntregas(hoje), hoje))
      : Promise.resolve(undefined),
    ligado('FUNIL') ? lerIsolado('FUNIL', async () => funilDaParede(await leitores.linhasFunil())) : Promise.resolve(undefined),
    ligado('FINANCEIRO')
      ? lerIsolado('FINANCEIRO', async () => financeiroDaParede(await leitores.linhasFinanceiro(), hoje))
      : Promise.resolve(undefined),
    ligado('ESTOQUE') ? lerIsolado('ESTOQUE', async () => estoqueDaParede(await leitores.linhasEstoque())) : Promise.resolve(undefined),
  ])

  const dados: DadosTv = {
    empresa: EMPRESA,
    lidoEm: new Date().toISOString(),
    segundosPorTela: config.segundosPorTela,
    telas,
  }
  if (visaoGeral) dados.visaoGeral = visaoGeral
  if (vendasMes) dados.vendasMes = vendasMes
  if (producao) dados.producao = producao
  if (entregas) dados.entregas = entregas
  if (funil) dados.funil = funil
  if (financeiro) dados.financeiro = financeiro
  if (estoque) dados.estoque = estoque
  return dados
}
