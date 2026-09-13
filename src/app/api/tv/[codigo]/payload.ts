import 'server-only'
import { db } from '@/lib/data'
import { fraseTime, progressoMeta } from '@/domain/meta'
import { intervaloPeriodo } from '@/domain/dashboard'
import { hojeSP } from '@/domain/kanban'
import { telasDaConfig, type ChavePainelTv, type ConfigTv } from '@/domain/painel-tv'
import { agregarProducao, type LinhasProducao } from '@/domain/producao-agregada'
import { lerLinhasProducao } from '@/app/painel/dashboards/metricas'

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
  vendasMes?: { realizado: number; meta: number | null; percentual: number | null; noRitmo: boolean | null; frase: string }
  producao?: { emProducao: number; naFila: number; produzidoM2: number; maquinasFora: number; maquinas: { nome: string; operando: boolean }[] }
  entregas?: { emRota: number; entreguesNoMes: number; aguardandoCarga: number; previstasHoje: number }
  funil?: { etapa: string; valor: number; quantidade: number }[]
  financeiro?: { aReceber: number; vencido: number; recebidoNoMes: number }
  estoque?: { abaixoDoMinimo: number; itens: { nome: string; atual: number; minimo: number }[] }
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
      .gte('ganho_em', `${mesAtual}-01T00:00:00-03:00`),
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
    return { realizado: Math.round(ganhoDaEmpresa * 100) / 100, meta: null, percentual: null, noRitmo: null, frase: '' }
  }

  const prog = progressoMeta(metaTime, realizado, hoje)
  const progressosTime = doTime.map((v) => progressoMeta(v.meta, v.feito, hoje))
  return {
    realizado: prog.realizado,
    meta: metaTime,
    percentual: prog.percentual,
    noRitmo: prog.noRitmo,
    frase: semEmoji(fraseTime(progressosTime, hoje, metaTime).titulo),
  }
}

/**
 * As frases de `fraseTime` terminam em emoji (💪, 🏆). Navegador de TV nem
 * sempre tem fonte de emoji, e o que sobra é um quadradinho vazio no meio da
 * frase — de longe, lê como defeito.
 */
function semEmoji(texto: string): string {
  return texto.replace(/[\p{Extended_Pictographic}\u200D\uFE0F]/gu, '').replace(/\s+/g, ' ').trim()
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

/**
 * De onde a parede lê cada painel. Injetável só para teste: é assim que se
 * prova, sem banco, que uma leitura que falha não vira número na TV.
 */
export interface LeitoresTv {
  vendasMes: (hoje: string) => Promise<NonNullable<DadosTv['vendasMes']>>
  linhasProducao: () => Promise<LinhasProducao>
}

const LEITORES: LeitoresTv = {
  vendasMes: lerVendasMes,
  linhasProducao: () => lerLinhasProducao(),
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

  const [vendasMes, producao] = await Promise.all([
    ligado('VENDAS_MES') ? lerIsolado('VENDAS_MES', () => leitores.vendasMes(hoje)) : Promise.resolve(undefined),
    ligado('PRODUCAO')
      ? lerIsolado('PRODUCAO', async () => producaoDaParede(await leitores.linhasProducao(), hoje))
      : Promise.resolve(undefined),
  ])

  const dados: DadosTv = {
    empresa: EMPRESA,
    lidoEm: new Date().toISOString(),
    segundosPorTela: config.segundosPorTela,
    telas,
  }
  if (vendasMes) dados.vendasMes = vendasMes
  if (producao) dados.producao = producao
  return dados
}
