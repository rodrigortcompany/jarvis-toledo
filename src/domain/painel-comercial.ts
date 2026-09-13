/**
 * PAINEL COMERCIAL — os indicadores que o Kaique pediu.
 *
 * Lista de 07/08/2026 (Rodrigo): avanço, saúde do funil, ticket médio, ciclo de
 * venda, desempenho por vendedora, progressão, motivo de perda, atividades e
 * faturamento por atividade.
 *
 * 🔴 FATURAMENTO É PEDIDO LIBERADO, não "Ganho" no funil (decisão do Rodrigo,
 * 07/08/2026). A vendedora marca Ganho quando fecha com o cliente; o financeiro
 * libera depois, e é a liberação que manda produzir. Contar o Ganho antecipa
 * receita que ainda pode não acontecer.
 *
 * ⚠️ CONSEQUÊNCIA QUE A TELA PRECISA DIZER: ganhos e faturamento VÃO divergir, e
 * isso é correto. Um orçamento ganho hoje e liberado semana que vem cai em
 * semanas diferentes. Sem explicar, viram "bug" todo mês.
 *
 * SEM I/O: tudo aqui recebe listas prontas e devolve números.
 */

import { noPeriodo } from '@/domain/competencia'

// ─── Entradas ───────────────────────────────────────────────────────────────

export interface NegocioBI {
  id: string
  etapa: string
  vendedor_id: string | null
  valor_estimado: number | null
  criado_em: string
  ganho_em?: string | null
  perdido_em?: string | null
  motivo_perda?: string | null
  /** NOVO | RECORRENCIA — separa prospecção de cliente que já compra. */
  tipo_funil?: string | null
  /**
   * Documento gerado por este negócio.
   *
   * ⚠️ É POR AQUI que o ciclo de venda acha o pedido. Casar por vendedora faria
   * qualquer pedido dela virar o pedido deste negócio, e a conta mediria a
   * distância entre coisas sem relação.
   */
  pedido_id?: string | null
}

export interface PedidoBI {
  id: string
  valor_total: number | null
  /** Liberação do financeiro — sem ela não há receita. */
  liberado_em: string | null
  vendedor_id: string | null
  /**
   * Data explícita da venda; só o importador do ERP preenche.
   *
   * 🔴 Entra aqui porque o MÊS do faturamento sai de `noPeriodo`, a mesma
   * função do DRE. Sem estes dois campos o painel atribuiria o pedido a um mês
   * e o DRE a outro, e ninguém saberia qual dos dois olhar.
   */
  vendido_em?: string | null
  criado_em?: string | null
}

export interface AtividadeBI {
  usuario_id: string | null
  tipo: string
  concluida: boolean
  /** Quando foi concluída ou agendada — o que põe a atividade no período. */
  ts: string
  /** Negócio a que pertence; é por ele que se descobre o tipo de funil. */
  negocio_id?: string | null
}

/** Ligação registrada pela central (`toledo_ligacoes`). */
export interface LigacaoBI {
  usuario_id: string | null
  /** Segundos de conversa. Zero ou nulo = não completou. */
  duracao_seg: number | null
  /** Encerramento da ligação — o que a põe no período. */
  ts: string
}

/** Mudança de etapa (`toledo_eventos_status`). */
export interface EventoEtapaBI {
  entidade_id: string
  de: string | null
  para: string
  ts: string
}

const n = (v: unknown): number => {
  const x = typeof v === 'number' ? v : Number(v ?? 0)
  return Number.isFinite(x) ? x : 0
}
const r2 = (v: number) => Math.round(v * 100) / 100

/** Está dentro do período? `fim` exclusivo — senão a virada conta duas vezes. */
export function noIntervalo(iso: string | null | undefined, iniMs: number, fimMs: number): boolean {
  const t = String(iso ?? '').trim()
  if (!t) return false
  const ms = new Date(t).getTime()
  return Number.isFinite(ms) && ms >= iniMs && ms < fimMs
}

// ─── Faturamento e ticket médio ─────────────────────────────────────────────

export interface Faturamento {
  total: number
  pedidos: number
  ticketMedio: number
}

export function faturamentoDoPeriodo(pedidos: PedidoBI[], iniMs: number, fimMs: number): Faturamento {
  // Duas condições, e as duas importam: só pedido LIBERADO é receita, e a
  // COMPETÊNCIA decide em que mês ele cai (a mesma regra do DRE).
  const liberados = pedidos.filter((p) => p.liberado_em != null && noPeriodo(p, iniMs, fimMs))
  const total = r2(liberados.reduce((a, p) => a + n(p.valor_total), 0))
  // Divisão só quando há o que dividir: ticket de um mês sem venda é 0, não NaN.
  return { total, pedidos: liberados.length, ticketMedio: liberados.length > 0 ? r2(total / liberados.length) : 0 }
}

// ─── Negócios por situação ──────────────────────────────────────────────────

export interface NegociosPorSituacao {
  /** FOTO de agora: quantos estão parados numa etapa aberta. */
  abertos: number
  ganhos: number
  perdidos: number
}

/**
 * O empilhado Aberto/Perdido/Ganho do relatório (formato do Pipedrive).
 *
 * ⚠️ As três parcelas NÃO respondem à mesma pergunta, e isso é de propósito:
 * aberto é foto de AGORA (onde o negócio está), ganho e perdido são do PERÍODO
 * (quando fechou). Somar as três não dá "total de negócios do mês" — dá a
 * leitura que o Kaique quer da barra: o que ainda está de pé, o que virou venda
 * e o que caiu.
 *
 * Negócio fechado FORA do período não vira "aberto" para tapar buraco: ele não
 * está aberto, está fechado em outro mês. Contá-lo aqui faria a barra crescer
 * sozinha a cada mês que passa.
 */
export function negociosPorSituacao(
  negocios: NegocioBI[],
  etapasAbertas: string[],
  iniMs: number,
  fimMs: number,
): NegociosPorSituacao {
  return {
    abertos: negocios.filter((x) => etapasAbertas.includes(x.etapa)).length,
    ganhos: negocios.filter((x) => noIntervalo(x.ganho_em, iniMs, fimMs)).length,
    perdidos: negocios.filter((x) => noIntervalo(x.perdido_em, iniMs, fimMs)).length,
  }
}

// ─── Ciclo de venda ─────────────────────────────────────────────────────────

export interface CicloVenda {
  /** Média de dias entre criar o negócio e ele ser marcado como GANHO. */
  mediaDias: number
  /** Mediana — resiste ao negócio que ficou seis meses parado e distorce a média. */
  medianaDias: number
  amostra: number
}

/**
 * DURAÇÃO DO NEGÓCIO — da criação até a etapa Ganho.
 *
 * 🔴 Pedido do Kaique (11/08/2026), no formato do "Duração do negócio" do
 * Pipedrive. Antes media até a LIBERAÇÃO do pedido pelo financeiro, e são
 * coisas diferentes: a vendedora fecha (Ganho) e o financeiro libera dias
 * depois. O tempo DELA acaba no Ganho — cobrar dela a espera do financeiro
 * mediria o trabalho de outra pessoa.
 *
 * De quebra resolve a amostra: há 1 pedido liberado contra vários negócios
 * ganhos, então a versão antiga vivia dizendo "ainda sem histórico".
 *
 * A fração de dia sobrevive de propósito — é dela que a tela tira as horas
 * ("7 dias, 8 horas").
 */
export function cicloDeVenda(negocios: NegocioBI[], iniMs: number, fimMs: number): CicloVenda {
  const dias: number[] = []
  for (const neg of negocios) {
    if (!noIntervalo(neg.ganho_em, iniMs, fimMs)) continue
    const ini = new Date(neg.criado_em).getTime()
    const fim = new Date(String(neg.ganho_em)).getTime()
    if (!Number.isFinite(ini) || !Number.isFinite(fim) || fim < ini) continue
    dias.push((fim - ini) / 86_400_000)
  }
  if (dias.length === 0) return { mediaDias: 0, medianaDias: 0, amostra: 0 }

  const media = dias.reduce((a, d) => a + d, 0) / dias.length
  const ord = [...dias].sort((a, b) => a - b)
  const meio = Math.floor(ord.length / 2)
  const mediana = ord.length % 2 ? ord[meio] : (ord[meio - 1] + ord[meio]) / 2
  return { mediaDias: r2(media), medianaDias: r2(mediana), amostra: dias.length }
}

// ─── Saúde do funil ─────────────────────────────────────────────────────────

export interface EtapaFunilBI {
  etapa: string
  negocios: number
  valor: number
  /** % do total de negócios abertos que está parado nesta etapa. */
  fatia: number
}

/**
 * Foto do funil ABERTO — quem já foi ganho ou perdido saiu dele.
 *
 * ⚠️ Isto é FOTO, não acumulado: mostra onde os negócios estão AGORA. Somar com
 * o que passou faria a conversão passar de 100%, que é o sintoma clássico de
 * misturar foto com histórico.
 */
export function saudeDoFunil(
  // Só o que a conta usa: a home e a parede leem negócio com menos campos que o
  // relatório, e o `valor_estimado` chega do PostgREST como número OU texto.
  negocios: { etapa: string; valor_estimado?: number | string | null }[],
  etapasAbertas: string[],
): EtapaFunilBI[] {
  const abertos = negocios.filter((x) => etapasAbertas.includes(x.etapa))
  const total = abertos.length
  return etapasAbertas.map((etapa) => {
    const desta = abertos.filter((x) => x.etapa === etapa)
    const valor = r2(desta.reduce((a, x) => a + n(x.valor_estimado), 0))
    return { etapa, negocios: desta.length, valor, fatia: total > 0 ? r2((desta.length / total) * 100) : 0 }
  })
}

/**
 * Ganhos ÷ (ganhos + perdidos) no período, em %.
 *
 * 🔴 `null` quando NADA fechou — não 0. Zero é um número e mente: lê como time
 * que trabalhou e não vendeu, quando a verdade é que não houve o que medir. O
 * comentário aqui já dizia isso desde 07/08 e o código devolvia 0 assim mesmo;
 * corrigido em 11/08. Mesmo princípio de `valorPorAtividadeGlobal` — "não dá
 * para dividir" é diferente de "deu zero".
 *
 * Perder todos continua sendo 0%, e está certo: aí houve o que medir.
 */
export function taxaConversao(negocios: NegocioBI[], iniMs: number, fimMs: number): number | null {
  const ganhos = negocios.filter((x) => noIntervalo(x.ganho_em, iniMs, fimMs)).length
  const perdidos = negocios.filter((x) => noIntervalo(x.perdido_em, iniMs, fimMs)).length
  const fechados = ganhos + perdidos
  return fechados > 0 ? r2((ganhos / fechados) * 100) : null
}

// ─── Desempenho por vendedora ───────────────────────────────────────────────

export interface DesempenhoVendedora {
  vendedor_id: string
  ganhos: number
  perdidos: number
  faturado: number
  atividades: number
  /** Faturamento ÷ atividades: quanto vale cada toque que ela deu. */
  valorPorAtividade: number
  /** `null` quando nada fechou no período — ver `taxaConversao`. */
  conversao: number | null
}

export function desempenhoPorVendedora(
  negocios: NegocioBI[],
  pedidos: PedidoBI[],
  atividades: AtividadeBI[],
  iniMs: number,
  fimMs: number,
): DesempenhoVendedora[] {
  const ids = new Set<string>()
  for (const x of negocios) if (x.vendedor_id) ids.add(x.vendedor_id)
  for (const p of pedidos) if (p.vendedor_id) ids.add(p.vendedor_id)
  for (const a of atividades) if (a.usuario_id) ids.add(a.usuario_id)

  return [...ids].map((id) => {
    const meus = negocios.filter((x) => x.vendedor_id === id)
    const ganhos = meus.filter((x) => noIntervalo(x.ganho_em, iniMs, fimMs)).length
    const perdidos = meus.filter((x) => noIntervalo(x.perdido_em, iniMs, fimMs)).length
    const faturado = r2(
      pedidos
        .filter((p) => p.vendedor_id === id && p.liberado_em != null && noPeriodo(p, iniMs, fimMs))
        .reduce((a, p) => a + n(p.valor_total), 0),
    )
    const feitas = atividades.filter((a) => a.usuario_id === id && a.concluida && noIntervalo(a.ts, iniMs, fimMs)).length
    const fechados = ganhos + perdidos
    return {
      vendedor_id: id,
      ganhos,
      perdidos,
      faturado,
      atividades: feitas,
      valorPorAtividade: feitas > 0 ? r2(faturado / feitas) : 0,
      conversao: fechados > 0 ? r2((ganhos / fechados) * 100) : null,
    }
  }).sort((a, b) => b.faturado - a.faturado)
}

// ─── Motivo de perda ────────────────────────────────────────────────────────

export interface MotivoPerdaBI {
  motivo: string
  negocios: number
  valor: number
  fatia: number
}

export function perdasPorMotivo(negocios: NegocioBI[], iniMs: number, fimMs: number): MotivoPerdaBI[] {
  const perdidos = negocios.filter((x) => noIntervalo(x.perdido_em, iniMs, fimMs))
  const total = perdidos.length
  const mapa = new Map<string, { n: number; v: number }>()
  for (const x of perdidos) {
    // Perda sem motivo registrado não some do relatório: some do MOTIVO, e é
    // justamente o buraco que o gestor precisa enxergar para cobrar.
    const k = String(x.motivo_perda ?? '').trim() || 'Sem motivo informado'
    const at = mapa.get(k) ?? { n: 0, v: 0 }
    mapa.set(k, { n: at.n + 1, v: at.v + n(x.valor_estimado) })
  }
  return [...mapa.entries()]
    .map(([motivo, x]) => ({ motivo, negocios: x.n, valor: r2(x.v), fatia: total > 0 ? r2((x.n / total) * 100) : 0 }))
    .sort((a, b) => b.negocios - a.negocios)
}

// ─── R$ por atividade ───────────────────────────────────────────────────────

/**
 * Quanto de faturamento cada atividade realizada gerou.
 *
 * PEDIDO (Rodrigo, 09/08/2026): "quanto vale cada atividade" — um número só,
 * para saber se aumentar esforço está virando dinheiro.
 *
 * ⚠️ O divisor inclui atividade marcada à mão, que o Thiago já apontou ser
 * inflada. A tela imprime a ressalva ao lado do número; usar só o verificável
 * ignoraria visita, reunião e WhatsApp de verdade.
 */
export function valorPorAtividadeGlobal(faturado: number, atividadesRealizadas: number): number | null {
  if (!Number.isFinite(atividadesRealizadas) || atividadesRealizadas <= 0) return null
  return r2(n(faturado) / atividadesRealizadas)
}

// ─── Atividades ─────────────────────────────────────────────────────────────

export interface AtividadesBI {
  /** Marcadas à mão em `toledo_atividades_crm`. Só existe o clique. */
  concluidas: number
  planejadas: number
  porTipo: { tipo: string; concluidas: number; planejadas: number }[]
  /** Ligações com duração registrada — o sistema SABE que aconteceram. */
  verificaveis: number
  /** `concluidas + verificaveis`. É o divisor do R$ por atividade. */
  totalRealizado: number
}

export function atividadesDoPeriodo(
  atividades: AtividadeBI[],
  ligacoes: LigacaoBI[],
  iniMs: number,
  fimMs: number,
): AtividadesBI {
  const doPeriodo = atividades.filter((a) => noIntervalo(a.ts, iniMs, fimMs))
  const mapa = new Map<string, { c: number; p: number }>()
  for (const a of doPeriodo) {
    const at = mapa.get(a.tipo) ?? { c: 0, p: 0 }
    if (a.concluida) at.c++
    else at.p++
    mapa.set(a.tipo, at)
  }

  const concluidas = doPeriodo.filter((a) => a.concluida).length
  // ⚠️ Duração ZERO não é ligação feita, é tentativa. Contar como verificada
  // seria repetir o vício que esta separação existe para denunciar.
  const verificaveis = ligacoes.filter((l) => noIntervalo(l.ts, iniMs, fimMs) && n(l.duracao_seg) > 0).length

  return {
    concluidas,
    planejadas: doPeriodo.filter((a) => !a.concluida).length,
    porTipo: [...mapa.entries()]
      .map(([tipo, x]) => ({ tipo, concluidas: x.c, planejadas: x.p }))
      .sort((a, b) => b.concluidas + b.planejadas - (a.concluidas + a.planejadas)),
    verificaveis,
    totalRealizado: concluidas + verificaveis,
  }
}

// ─── Atividades por usuário e funil ─────────────────────────────────────────

export interface AtividadePorUsuarioFunil {
  usuario_id: string
  /** NOVO | RECORRENCIA | SEM FUNIL */
  funil: string
  concluidas: number
  planejadas: number
}

/**
 * Quem tocou o quê, separado por tipo de funil.
 *
 * PEDIDO (Rodrigo, 09/08/2026): "atividades por usuário por funil".
 *
 * ⚠️ Atividade órfã (sem dono ou sem negócio) cai em `SEM DONO` / `SEM FUNIL`
 * em vez de ser descartada. Alguém gastou tempo nela; sumir do relatório é pior
 * do que aparecer num balde identificado — e um balde com número alto é sinal
 * de dado sujo, que é informação útil.
 */
export function atividadesPorUsuarioEFunil(
  atividades: AtividadeBI[],
  negocios: NegocioBI[],
  iniMs: number,
  fimMs: number,
): AtividadePorUsuarioFunil[] {
  const funilDoNegocio = new Map(negocios.map((x) => [x.id, x.tipo_funil ?? 'SEM FUNIL']))
  const mapa = new Map<string, AtividadePorUsuarioFunil>()

  for (const a of atividades) {
    if (!noIntervalo(a.ts, iniMs, fimMs)) continue
    const usuario_id = a.usuario_id ?? 'SEM DONO'
    const funil = (a.negocio_id ? funilDoNegocio.get(a.negocio_id) : null) ?? 'SEM FUNIL'
    const chave = `${usuario_id}|${funil}`
    const linha = mapa.get(chave) ?? { usuario_id, funil, concluidas: 0, planejadas: 0 }
    if (a.concluida) linha.concluidas++
    else linha.planejadas++
    mapa.set(chave, linha)
  }

  return [...mapa.values()].sort(
    (a, b) => a.usuario_id.localeCompare(b.usuario_id) || a.funil.localeCompare(b.funil),
  )
}

// ─── Progressão e avanço ────────────────────────────────────────────────────

export interface ProgressaoBI {
  etapa: string
  vezes: number
}

/**
 * Quantas vezes cada etapa foi ALCANÇADA no período.
 *
 * ⚠️ Conta PASSAGENS, não onde o negócio parou. Um negócio que percorreu cinco
 * etapas no mês aparece nas cinco — é assim que o número fica maior que a
 * quantidade de negócios, e é isso que o gráfico quer mostrar.
 */
export function progressaoDeNegocios(eventos: EventoEtapaBI[], iniMs: number, fimMs: number): ProgressaoBI[] {
  const doPeriodo = eventos.filter((e) => noIntervalo(e.ts, iniMs, fimMs))
  const mapa = new Map<string, number>()
  for (const e of doPeriodo) mapa.set(e.para, (mapa.get(e.para) ?? 0) + 1)
  return [...mapa.entries()].map(([etapa, vezes]) => ({ etapa, vezes })).sort((a, b) => b.vezes - a.vezes)
}

/**
 * Negócios que AVANÇARAM no período — cada um contado uma vez, por mais etapas
 * que tenha percorrido.
 *
 * ⚠️ Retroceder não é avanço, e perder muito menos. Sem filtrar a direção,
 * arrastar um card para trás inflaria o relatório de avanço.
 */
export function negociosQueAvancaram(
  eventos: EventoEtapaBI[],
  ordemDasEtapas: string[],
  iniMs: number,
  fimMs: number,
): number {
  const pos = new Map(ordemDasEtapas.map((e, i) => [e, i]))
  const avancaram = new Set<string>()
  for (const e of eventos) {
    if (!noIntervalo(e.ts, iniMs, fimMs)) continue
    if (e.para === 'PERDIDO') continue
    const de = e.de ? pos.get(e.de) : undefined
    const para = pos.get(e.para)
    if (para == null) continue
    // Sem etapa de origem conhecida, a entrada no funil já é avanço.
    if (de == null || para > de) avancaram.add(e.entidade_id)
  }
  return avancaram.size
}

// ─── Recorte por carteira ───────────────────────────────────────────────────

/** As cinco listas que alimentam os indicadores do painel — vindas prontas do banco. */
export interface DadosDoFunil {
  negocios: NegocioBI[]
  pedidos: PedidoBI[]
  atividades: AtividadeBI[]
  ligacoes: LigacaoBI[]
  eventos: EventoEtapaBI[]
}

/**
 * Recorta as cinco listas para a carteira de UMA pessoa. `vendedorId === null`
 * é o modo gestão: sem recorte, listas devolvidas como vieram.
 *
 * 🔴 POR QUE FILTRAR AQUI E NÃO DENTRO DE CADA UM DOS 12 INDICADORES: filtrar lá
 * são 12 lugares para esquecer um filtro, e no dia em que alguém esquecer, a
 * vendedora vê o número da empresa inteira achando que é o dela. Recortando as
 * LISTAS uma vez, antes de qualquer indicador rodar, existe um lugar só para
 * essa regra viver — e os 12 indicadores continuam burros e sem saber que
 * carteira existe.
 *
 * Usa `escopoCarteira` (`@/domain/carteira`) para chegar no `vendedorId`; esta
 * função recebe o resultado pronto, não o `QuemOlha`, para o domínio de BI não
 * precisar saber o que é um papel de usuário.
 */
export function recortarPorVendedora(d: DadosDoFunil, vendedores: string | string[] | null): DadosDoFunil {
  // Aceita uma pessoa ou várias: a gestão marca 1 ou mais no filtro, e a
  // vendedora entra forçada como lista de um.
  const ids = vendedores == null ? [] : Array.isArray(vendedores) ? vendedores : [vendedores]

  // 🔴 LISTA VAZIA É "TODAS", NÃO "NENHUMA". O filtro nasce sem marcação e o
  // padrão é a empresa inteira. Tratar `[]` como "nenhuma vendedora" zeraria a
  // tela no primeiro carregamento, e tela zerada lê como sistema quebrado.
  //
  // Gestão enxerga tudo, inclusive o que não tem dono — é ali que o trabalho
  // órfão aparece para alguém assumir. Sem cópia: nada mudou, não há por que
  // duplicar cinco arrays que podem chegar a milhares de linhas.
  if (ids.length === 0) return d

  // `Set` e não `Array.includes`: com 20.000 atividades e 4 vendedoras marcadas,
  // o `includes` dentro do `filter` faria 80.000 comparações à toa.
  const alvo = new Set(ids)

  // Registro com o campo de ligação NULO (negócio sem vendedor, atividade sem
  // dono) fica de fora do recorte — órfão não é de ninguém em particular. Ele só
  // reaparece no modo "todas" (acima), que é o comportamento correto: gestão
  // não pode esconder trabalho sem responsável.
  const naLista = (id: string | null) => id != null && alvo.has(id)
  const negocios = d.negocios.filter((x) => naLista(x.vendedor_id))
  const pedidos = d.pedidos.filter((x) => naLista(x.vendedor_id))
  const atividades = d.atividades.filter((x) => naLista(x.usuario_id))
  const ligacoes = d.ligacoes.filter((x) => naLista(x.usuario_id))

  // 🔴 EVENTO NÃO TEM VENDEDOR: `toledo_eventos_status` só sabe de qual NEGÓCIO
  // ele é (`entidade_id`), não de quem é o dono. A única forma correta de
  // recortar é achar quais negócios sobraram no filtro acima e manter só os
  // eventos desses negócios — senão a progressão de etapa da carteira inteira
  // vaza para a vendedora errada.
  //
  // `Set`, não `.includes` dentro do `filter`: essa lista chega a ~20.000
  // linhas, e `includes` num array por linha vira O(n²). Com o Set a checagem
  // de pertencimento é O(1), e o corte fica O(negócios + eventos).
  const idsDosNegocios = new Set(negocios.map((x) => x.id))
  const eventos = d.eventos.filter((e) => idsDosNegocios.has(e.entidade_id))

  return { negocios, pedidos, atividades, ligacoes, eventos }
}
