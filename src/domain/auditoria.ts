/**
 * LOG DE AUDITORIA — "LOG DE TUDO, QUEM ALTEROU, QUEM FEZ, ETC" (mapa mental 9.1).
 *
 * A tabela `toledo_auditoria` já gravava desde a migration 001; o que faltava era
 * poder CONSULTAR. Este módulo traduz o registro cru (acao/entidade/antes/depois)
 * em frase legível — quem lê o log não deve precisar decorar nome de coluna.
 */

export interface RegistroAuditoria {
  id: string
  usuario_id: string | null
  acao: string
  entidade: string
  entidade_id: string | null
  antes: unknown
  depois: unknown
  ts: string
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * A linha que vai para `toledo_auditoria`.
 *
 * 🔴 `entidade_id` é uuid no banco. As telas de configuração (margens, pintura,
 * condições do orçamento, encargos, Painel TV, integrações, notificações, plano
 * de contas) mandavam '1' ou 'ELETROSTATICA': o Postgres recusava a linha
 * INTEIRA e, como a auditoria não derruba a ação, a mudança acontecia sem deixar
 * rastro (achado em 15/09/2026). Registro singular não precisa de id — a
 * entidade já diz qual é.
 */
export function linhaDeAuditoria(args: {
  usuario_id: string
  acao: string
  entidade: string
  entidade_id?: string | null
  antes?: unknown
  depois?: unknown
}) {
  const id = args.entidade_id ?? null
  return {
    usuario_id: args.usuario_id,
    acao: args.acao,
    entidade: args.entidade,
    entidade_id: id != null && UUID.test(id) ? id : null,
    antes: args.antes ?? null,
    depois: args.depois ?? null,
  }
}

/**
 * Rótulo humano de cada ação. Toda ação nova deve entrar aqui — o fallback
 * mostra o código cru, o que é feio mas honesto (melhor que inventar um nome).
 */
const ROTULOS: Record<string, string> = {
  'pedido.criar': 'criou o pedido',
  'pedido.marcar_pagamento': 'alterou o pagamento do pedido',
  'pedido.registrar_pagamento': 'registrou um pagamento',
  'pedido.liberar': 'liberou o pedido para produção',
  'pedido.prioridade': 'mudou a prioridade do pedido',
  'pedido.programar_producao': 'programou a produção (data e caminhão)',
  'op.transicao_status': 'moveu a ordem de produção',
  'op.cancelar': 'cancelou a ordem de produção',
  'op.atribuir_maquina': 'trocou a máquina da ordem',
  'gerar_pdf_producao': 'imprimiu a folha de produção',
  'orcamento.imprimir': 'gerou o orçamento do cliente',
  'negocio.criar': 'criou o lead no funil',
  'negocio.editar': 'editou o negócio',
  'negocio.mover_etapa': 'moveu o negócio de etapa',
  'crm.produto_add': 'anexou um produto ao orçamento',
  'crm.produto_editar': 'editou um produto do orçamento',
  'crm.produto_remover': 'removeu um produto do orçamento',
  'crm.tarefa_toggle': 'concluiu/reabriu uma tarefa',
  'crm.tarefa_reagendar': 'reagendou uma tarefa',
  'cliente.criar': 'cadastrou um cliente',
  'romaneio.status': 'mudou o status do romaneio',
  'romaneio.otimizar_rota': 'otimizou a rota do romaneio',
  'romaneio.reordenar': 'mudou a ordem de entrega',
  'estoque.movimentar': 'movimentou o estoque',
  // Faltavam: o log imprimia o nome cru da ação para o dono ler.
  'pedido.enviar_producao': 'enviou o pedido para produção',
  'pedido.folha_valores': 'abriu a folha do pedido com valores',
  'pedido.definir_preco_item': 'definiu o preço de um item',
  'pedido.importar_pdf': 'importou o pedido do PDF do ERP',
  'negocio.vendido': 'fechou a venda (gerou o orçamento)',
  'crm.atividade': 'registrou uma atividade no negócio',
  'crm.tarefa_editar': 'editou uma tarefa',
  'crm.tarefa_excluir': 'excluiu uma tarefa',
  'romaneio.criar': 'criou a carga',
  'romaneio.add_pedido': 'adicionou um pedido à carga',
  'romaneio.remover_pedido': 'removeu um pedido da carga',
  'romaneio.veiculo': 'trocou o caminhão da carga',
  'veiculo.salvar': 'salvou um veículo',
  'veiculo.excluir': 'excluiu um veículo',
  'veiculo.toggle': 'ativou/desativou um veículo',
  MOVIMENTAR_ESTOQUE_ENTRADA: 'deu entrada no estoque',
  MOVIMENTAR_ESTOQUE_AJUSTE: 'ajustou o estoque',
  MOVIMENTAR_ESTOQUE_CONSUMO: 'baixou consumo do estoque',
  APLICAR_CONSUMO_TEORICO: 'aplicou o consumo teórico da produção',
  estornar_baixa: 'estornou uma baixa',
  gerar_cobranca: 'gerou a cobrança do pedido',
  ajuste_caixa: 'ajustou o caixa da conta',
  baixar: 'registrou a baixa',
  'equipe.criar_pessoa': 'cadastrou uma pessoa na equipe',
  'equipe.mudar_papel': 'mudou o papel de alguém',
  'equipe.alternar_ativo': 'ativou/desativou alguém',
  'pessoa.cargo': 'mudou o cargo de alguém',
  'pessoa.telas': 'mudou as telas de alguém',
  'cargo.criar': 'criou um cargo',
  'cargo.editar': 'editou um cargo',
  'cargo.ativo': 'ativou/desativou um cargo',
}

/** Área do sistema a que a ação pertence — dá o filtro por assunto. */
export type AreaAuditoria = 'COMERCIAL' | 'PEDIDOS' | 'PRODUCAO' | 'LOGISTICA' | 'ESTOQUE' | 'FINANCEIRO' | 'OUTRO'

export function areaDaAcao(acao: string, entidade?: string | null): AreaAuditoria {
  // ⚠️ Metade das ações gravadas é VERBO SOLTO ('criar', 'baixar', 'cancelar',
  // 'atualizar'): sozinhas não dizem de que assunto são. Por isso a entidade
  // entra na conta. Sem ela, "criar" de um título a pagar caía em OUTRO junto
  // com "criar" de um produto, e o filtro do log virava enfeite.
  const ent = String(entidade ?? '')

  if (acao.startsWith('negocio.') || acao.startsWith('crm.') || acao.startsWith('orcamento.')) return 'COMERCIAL'
  if (acao.startsWith('op.') || acao.startsWith('gerar_pdf')) return 'PRODUCAO'
  if (acao.startsWith('romaneio.') || acao.startsWith('veiculo.')) return 'LOGISTICA'
  // Estoque grava MOVIMENTAR_ESTOQUE_<TIPO> e APLICAR_CONSUMO_TEORICO — nenhum
  // dos dois começa com 'estoque.', então filtrar por Estoque não trazia NADA.
  if (
    acao.startsWith('estoque.') ||
    acao.startsWith('MOVIMENTAR_ESTOQUE') ||
    acao === 'APLICAR_CONSUMO_TEORICO' ||
    ent === 'toledo_movimentacao_estoque' ||
    ent === 'toledo_materiais'
  ) {
    return 'ESTOQUE'
  }
  if (acao.includes('pagamento') || acao.startsWith('fin.') || ent.startsWith('toledo_fin_')) return 'FINANCEIRO'
  if (acao.startsWith('pedido.') || acao.startsWith('cliente.') || ent === 'toledo_pedidos') return 'PEDIDOS'
  return 'OUTRO'
}

export const AREAS: { valor: AreaAuditoria; rotulo: string }[] = [
  { valor: 'COMERCIAL', rotulo: 'Comercial' },
  { valor: 'PEDIDOS', rotulo: 'Pedidos' },
  { valor: 'FINANCEIRO', rotulo: 'Financeiro' },
  { valor: 'PRODUCAO', rotulo: 'Produção' },
  { valor: 'LOGISTICA', rotulo: 'Logística' },
  { valor: 'ESTOQUE', rotulo: 'Estoque' },
  { valor: 'OUTRO', rotulo: 'Outros' },
]

export function rotuloAcao(acao: string): string {
  return ROTULOS[acao] ?? acao
}

/**
 * O que mudou, em texto: compara `antes` e `depois` campo a campo e devolve só
 * as diferenças. Registro de criação (sem `antes`) não vira diff — vira resumo.
 */
export function descreverMudanca(antes: unknown, depois: unknown): string[] {
  const a = (antes ?? {}) as Record<string, unknown>
  const d = (depois ?? {}) as Record<string, unknown>
  const ehObj = (v: unknown) => v != null && typeof v === 'object' && !Array.isArray(v)

  if (!ehObj(antes) && !ehObj(depois)) return []

  // Sem "antes": é criação — lista o que foi gravado, sem fingir comparação.
  if (!ehObj(antes)) {
    return Object.entries(d)
      .filter(([, v]) => v != null && v !== '')
      .slice(0, 8)
      .map(([k, v]) => `${humanizarCampo(k)}: ${valorLegivel(v)}`)
  }

  const chaves = [...new Set([...Object.keys(a), ...Object.keys(d)])]
  const mudou: string[] = []
  for (const k of chaves) {
    const va = a[k]
    const vd = d[k]
    if (JSON.stringify(va) === JSON.stringify(vd)) continue
    mudou.push(`${humanizarCampo(k)}: ${valorLegivel(va)} → ${valorLegivel(vd)}`)
  }
  return mudou.slice(0, 10)
}

function humanizarCampo(k: string): string {
  const mapa: Record<string, string> = {
    status: 'status',
    status_pagamento: 'pagamento',
    liberado_em: 'liberação',
    data_prevista_pcp: 'data prevista',
    veiculo_previsto_id: 'caminhão',
    retirada_cliente: 'retirada pelo cliente',
    etapa: 'etapa do funil',
    prioridade: 'prioridade',
    numero: 'número',
  }
  return mapa[k] ?? k.replace(/_/g, ' ')
}

function valorLegivel(v: unknown): string {
  if (v == null || v === '') return '—'
  if (typeof v === 'boolean') return v ? 'sim' : 'não'
  if (typeof v === 'number') return String(v)
  if (typeof v === 'string') {
    // ISO de data/hora → só o que interessa ler
    if (/^\d{4}-\d{2}-\d{2}T/.test(v)) return v.slice(0, 16).replace('T', ' ')
    return v.length > 60 ? `${v.slice(0, 60)}…` : v
  }
  if (Array.isArray(v)) return `${v.length} item(ns)`
  return JSON.stringify(v).slice(0, 60)
}

/** Frase pronta: "Fulano moveu a ordem de produção". Sem usuário = "Sistema". */
export function frase(r: { usuarioNome?: string | null; acao: string }): string {
  return `${r.usuarioNome?.trim() || 'Sistema'} ${rotuloAcao(r.acao)}`
}
