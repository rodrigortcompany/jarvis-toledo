/**
 * PRODUÇÃO AGREGADA — a conta ÚNICA de "em produção", "na fila", m² produzido e
 * máquinas fora.
 *
 * Mora aqui, pura, porque duas leituras diferentes precisam da MESMA conta: o
 * dashboard de produção e a home (`dashboardProducao`, que tolera falha de
 * leitura como lista vazia) e a parede da fábrica (`lerLinhasProducao`, que não
 * tolera). Com a conta copiada nos dois lugares, o dia em que "máquina fora"
 * mudasse de regra a TV e o dashboard mostrariam números diferentes.
 *
 * Extraída de `dashboardProducao` (`app/painel/dashboards/metricas.ts`) sem
 * mudar nenhuma regra.
 */

import { contarPor, dentroDoIntervalo, type Intervalo } from '@/domain/dashboard'

export interface LinhaOp {
  status: string
}

export interface LinhaMaquina {
  nome: string
  status_operacional: string
  status_motivo: string | null
}

export interface LinhaOpItem {
  op: { status: string; finalizado_ts: string | null } | null
  item: { area_m2: number | string | null } | null
}

/** As três listas cruas que a produção agrega, como vêm do banco. */
export interface LinhasProducao {
  ops: LinhaOp[]
  maquinas: LinhaMaquina[]
  opItens: LinhaOpItem[]
}

export interface ProducaoAgregada {
  ops: { pendente: number; em_producao: number; finalizado: number }
  producaoM2: number
  maquinas: { operando: number; fora: number; lista: { nome: string; status: string; motivo: string | null }[] }
}

/**
 * Ordens e máquinas são FOTO de agora (não olham o período); só o m² é do
 * período — de ordem FINALIZADA com `finalizado_ts` dentro de `[inicio, fim)`.
 */
export function agregarProducao(linhas: LinhasProducao, r: Intervalo): ProducaoAgregada {
  const porStatus = contarPor(linhas.ops, (o) => o.status)

  let producaoM2 = 0
  for (const oi of linhas.opItens) {
    const op = oi.op
    if (!op || op.status !== 'FINALIZADO' || !dentroDoIntervalo(op.finalizado_ts, r)) continue
    producaoM2 += Number(oi.item?.area_m2 ?? 0)
  }
  producaoM2 = Math.round(producaoM2 * 100) / 100

  const fora = linhas.maquinas.filter((m) => m.status_operacional !== 'OPERANDO')

  return {
    ops: { pendente: porStatus.PENDENTE ?? 0, em_producao: porStatus.EM_PRODUCAO ?? 0, finalizado: porStatus.FINALIZADO ?? 0 },
    producaoM2,
    maquinas: {
      operando: linhas.maquinas.length - fora.length,
      fora: fora.length,
      lista: fora.map((m) => ({ nome: m.nome, status: m.status_operacional, motivo: m.status_motivo })),
    },
  }
}
