// Leitura do Painel Comercial — UMA passada nas sete tabelas que alimentam os
// onze indicadores. Sem cálculo: converte linha de banco em tipo de domínio e
// entrega. Quem faz conta é `src/domain/painel-comercial`.

import { db } from '@/lib/data'
import { diaDaFabrica } from '@/domain/periodo'
import type {
  AtividadeBI,
  EventoEtapaBI,
  LigacaoBI,
  NegocioBI,
  PedidoBI,
} from '@/domain/painel-comercial'

export interface EtapaDoPainel {
  chave: string
  rotulo: string
  ordem: number
  ativo: boolean
  sistema: boolean
}

export interface DadosPainel {
  negocios: NegocioBI[]
  pedidos: PedidoBI[]
  atividades: AtividadeBI[]
  ligacoes: LigacaoBI[]
  eventos: EventoEtapaBI[]
  /** user_id → nome, para a tabela de desempenho não mostrar uuid. */
  nomePorUsuario: Map<string, string>
  etapas: EtapaDoPainel[]
}

/** `numeric` do Postgres chega como string; nunca confiar no tipo do driver. */
const num = (v: unknown): number | null => {
  if (v == null) return null
  const x = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(x) ? x : null
}

/**
 * ⚠️ LÊ TUDO, FILTRA DEPOIS. O período é aplicado pelas funções de domínio, não
 * pela query: o ciclo de venda precisa do negócio criado ANTES do recorte para
 * medir a duração, e filtrar no banco esconderia justamente esses.
 *
 * Com o volume atual (8 negócios, 53 atividades) é irrelevante. Se um dia
 * passar de alguns milhares, o corte entra aqui — e aí tem que entrar com a
 * mesma regra em todas as sete leituras, senão os blocos divergem entre si.
 */
export async function carregarPainelComercial(): Promise<DadosPainel> {
  // Consulta que falha devolve `data: null` → `?? []` → o bloco daquele
  // indicador aparece vazio, e o resto da tela continua de pé. Relatório é
  // leitura: uma tabela indisponível não pode derrubar as outras dez.
  const svc = db()
  const [negRes, pedRes, ativRes, ligRes, evtRes, perfRes, etapaRes] = await Promise.all([
    svc.from('toledo_negocios').select('id, etapa, vendedor_id, valor_estimado, criado_em, ganho_em, perdido_em, motivo_perda, tipo_funil, pedido_id').limit(5000),
    svc.from('toledo_pedidos').select('id, valor_total, liberado_em, vendido_em, criado_em, vendedor_id').limit(5000),
    svc.from('toledo_atividades_crm').select('usuario_id, tipo, concluida, concluida_em, data_tarefa, ts, negocio_id').limit(20000),
    svc.from('toledo_ligacoes').select('usuario_id, duracao_seg, encerrada_em, criado_em').limit(20000),
    svc.from('toledo_eventos_status').select('entidade_id, de, para, ts').eq('entidade', 'negocio').limit(20000),
    svc.from('toledo_profiles').select('user_id, nome'),
    svc.from('toledo_etapas_funil').select('chave, rotulo, ordem, ativo, sistema').order('ordem'),
  ])

  // `?? []` mantém a tela de pé, mas erro silencioso já custou caro aqui: o bloco
  // apareceria vazio e ninguém saberia que foi falha de leitura, não falta de dado.
  for (const [nome, res] of [
    ['toledo_negocios', negRes], ['toledo_pedidos', pedRes], ['toledo_atividades_crm', ativRes],
    ['toledo_ligacoes', ligRes], ['toledo_eventos_status', evtRes], ['toledo_profiles', perfRes],
    ['toledo_etapas_funil', etapaRes],
  ] as const) {
    if (res.error) console.error(`[painel-comercial] falha lendo ${nome}:`, res.error.message)
  }

  type L = Record<string, unknown>

  return {
    negocios: ((negRes.data ?? []) as L[]).map((r) => ({
      id: String(r.id),
      etapa: String(r.etapa),
      vendedor_id: (r.vendedor_id as string | null) ?? null,
      valor_estimado: num(r.valor_estimado),
      criado_em: String(r.criado_em),
      ganho_em: (r.ganho_em as string | null) ?? null,
      perdido_em: (r.perdido_em as string | null) ?? null,
      motivo_perda: (r.motivo_perda as string | null) ?? null,
      tipo_funil: (r.tipo_funil as string | null) ?? null,
      pedido_id: (r.pedido_id as string | null) ?? null,
    })),
    pedidos: ((pedRes.data ?? []) as L[]).map((r) => ({
      id: String(r.id),
      valor_total: num(r.valor_total),
      liberado_em: (r.liberado_em as string | null) ?? null,
      vendido_em: (r.vendido_em as string | null) ?? null,
      criado_em: (r.criado_em as string | null) ?? null,
      vendedor_id: (r.vendedor_id as string | null) ?? null,
    })),
    // A atividade entra no período pela data que ela REPRESENTA: concluída usa
    // a conclusão; pendente usa a data agendada. `ts` (criação) é o último
    // recurso — sem isso, tarefa criada em julho para agosto cairia em julho.
    //
    // `data_tarefa` é `date` no Postgres (não timestamptz): passa por
    // `diaDaFabrica` para ancorar ao meio-dia -03:00, senão `Date.parse`
    // ancora em UTC e a tarefa do dia 1º cai no mês anterior (Adendo 1).
    atividades: ((ativRes.data ?? []) as L[]).map((r) => ({
      usuario_id: (r.usuario_id as string | null) ?? null,
      tipo: String(r.tipo),
      concluida: Boolean(r.concluida),
      ts: String(r.concluida_em ?? diaDaFabrica(r.data_tarefa) ?? r.ts),
      negocio_id: (r.negocio_id as string | null) ?? null,
    })),
    ligacoes: ((ligRes.data ?? []) as L[]).map((r) => ({
      usuario_id: (r.usuario_id as string | null) ?? null,
      duracao_seg: num(r.duracao_seg),
      ts: String(r.encerrada_em ?? r.criado_em),
    })),
    eventos: ((evtRes.data ?? []) as L[]).map((r) => ({
      entidade_id: String(r.entidade_id),
      de: (r.de as string | null) ?? null,
      para: String(r.para),
      ts: String(r.ts),
    })),
    nomePorUsuario: new Map(((perfRes.data ?? []) as L[]).map((r) => [String(r.user_id), String(r.nome ?? '—')])),
    etapas: ((etapaRes.data ?? []) as L[]).map((r) => ({
      chave: String(r.chave),
      rotulo: String(r.rotulo),
      ordem: Number(r.ordem) || 0,
      ativo: r.ativo !== false,
      sistema: Boolean(r.sistema),
    })),
  }
}
