// Apoio PURO do módulo Relatórios — sem imports de Next/Supabase (CONVENTIONS).
// Agregações sobre OPs FINALIZADAS (m² é a moeda universal — PLANO 0.3/3.7).

import { round2 } from '@/domain/area'

export const TIPO_LABEL: Record<string, string> = {
  TRAPEZIO_100: 'Trapézio 100',
  TRAPEZIO_25: 'Trapézio 25',
  TRAPEZIO_40: 'Trapézio 40',
  SANDUICHE: 'Sanduíche',
  FORRO: 'Forro',
  OUTRO: 'Outro',
}

export interface OpFinalizada {
  pedido_id: string
  finalizado_ts: string
  maquina_nome: string | null
  itens: { area_m2: number; telhas: number; tipo: string }[]
}

export interface ResumoCard {
  m2: number
  pedidos: number
  telhas: number
}

/** Card HOJE/7 DIAS/MÊS: m² finalizados + nº de pedidos (distintos) + telhas. */
export function resumo(ops: OpFinalizada[]): ResumoCard {
  const pedidos = new Set<string>()
  let m2 = 0
  let telhas = 0
  for (const op of ops) {
    pedidos.add(op.pedido_id)
    for (const i of op.itens) {
      m2 += i.area_m2
      telhas += i.telhas
    }
  }
  return { m2: round2(m2), pedidos: pedidos.size, telhas }
}

/** Filtra OPs finalizadas a partir de um instante (compara como Date — offsets podem diferir). */
export function desde(ops: OpFinalizada[], inicioISO: string): OpFinalizada[] {
  const t0 = new Date(inicioISO).getTime()
  return ops.filter((o) => new Date(o.finalizado_ts).getTime() >= t0)
}

/** Mais antiga entre duas datas ISO (para a janela única de fetch dos cards). */
export function maisAntigaISO(a: string, b: string): string {
  return new Date(a).getTime() <= new Date(b).getTime() ? a : b
}

export interface LinhaTipo {
  tipo: string
  label: string
  pedidos: number
  telhas: number
  m2: number
}

/** Produção do período por tipo de telha, ordenada por m² desc. */
export function porTipo(ops: OpFinalizada[]): LinhaTipo[] {
  const acc = new Map<string, { pedidos: Set<string>; telhas: number; m2: number }>()
  for (const op of ops) {
    for (const i of op.itens) {
      const a = acc.get(i.tipo) ?? { pedidos: new Set<string>(), telhas: 0, m2: 0 }
      a.pedidos.add(op.pedido_id)
      a.telhas += i.telhas
      a.m2 += i.area_m2
      acc.set(i.tipo, a)
    }
  }
  return [...acc.entries()]
    .map(([tipo, a]) => ({ tipo, label: TIPO_LABEL[tipo] ?? tipo, pedidos: a.pedidos.size, telhas: a.telhas, m2: round2(a.m2) }))
    .sort((x, y) => y.m2 - x.m2)
}

export interface LinhaMaquina {
  maquina: string
  ops: number
  pedidos: number
  m2: number
}

/** Produção do período por máquina (OP sem máquina agrupa em "Sem máquina"). */
export function porMaquina(ops: OpFinalizada[]): LinhaMaquina[] {
  const acc = new Map<string, { ops: number; pedidos: Set<string>; m2: number }>()
  for (const op of ops) {
    const nome = op.maquina_nome ?? 'Sem máquina'
    const a = acc.get(nome) ?? { ops: 0, pedidos: new Set<string>(), m2: 0 }
    a.ops += 1
    a.pedidos.add(op.pedido_id)
    for (const i of op.itens) a.m2 += i.area_m2
    acc.set(nome, a)
  }
  return [...acc.entries()]
    .map(([maquina, a]) => ({ maquina, ops: a.ops, pedidos: a.pedidos.size, m2: round2(a.m2) }))
    .sort((x, y) => y.m2 - x.m2)
}

// ── Período em America/Sao_Paulo (UTC-3 fixo desde 2019) ────────────────────
// Fronteiras com offset explícito — nada de setDate()/aritmética de mês
// (CONVENTIONS regra 8). Duplicado de propósito em estoque/apoio.ts para
// manter os módulos independentes no desenvolvimento paralelo.

function ymdSP(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d)
}

/** Hoje (ou hoje ± desloc dias) no fuso da fábrica, formato YYYY-MM-DD. */
export function diaSP(deslocDias = 0): string {
  return ymdSP(new Date(Date.now() + deslocDias * 86_400_000))
}

/** Primeiro dia do mês corrente em SP (YYYY-MM-01). */
export function inicioMesSP(): string {
  return `${diaSP().slice(0, 7)}-01`
}

/** 00:00:00 do dia (SP) como ISO com offset — para gte() no banco. */
export function inicioDiaSPISO(dataISO: string): string {
  return `${dataISO}T00:00:00.000-03:00`
}

/** 23:59:59.999 do dia (SP) como ISO com offset — para lte() no banco (fim inclusivo). */
export function fimDiaSPISO(dataISO: string): string {
  return `${dataISO}T23:59:59.999-03:00`
}

/** Sanitiza YYYY-MM-DD vindo da URL; inválido/ausente → fallback. */
export function dataURLValida(v: string | undefined, fallback: string): string {
  return v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : fallback
}
