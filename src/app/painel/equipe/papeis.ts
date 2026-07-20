// Equipe — catálogo de papéis (fonte única de rótulos/dicas/cores). Módulo puro
// (sem Next/Supabase), importável tanto pelo Server Component da lista quanto pelo
// Client Component do formulário. Os 6 papéis são os aceitos por NovaVendedoraPayload
// (crm/tipos). O check do banco também aceita 'motorista' (legado): a lista trata
// papéis fora desta tabela com fallback, sem quebrar.

import type { BadgeVariante } from '@/components/ui'
import type { NovaVendedoraPayload } from '@/app/painel/crm/tipos'

export type PapelValor = NovaVendedoraPayload['papel']

export interface PapelInfo {
  valor: PapelValor
  rotulo: string
  badge: BadgeVariante
  dica: string
}

/** Ordem de exibição no select (gestão → comercial → chão de fábrica → apoio). */
export const PAPEIS: readonly PapelInfo[] = [
  { valor: 'admin', rotulo: 'Administrador', badge: 'ouro', dica: 'Acesso total: gerencia a equipe e todos os módulos.' },
  { valor: 'vendedor', rotulo: 'Vendedor', badge: 'verde', dica: 'Entra no funil do CRM e enxerga só a própria carteira.' },
  { valor: 'pcp', rotulo: 'PCP', badge: 'azul', dica: 'Planeja e organiza a produção (kanban do PCP).' },
  { valor: 'producao', rotulo: 'Produção', badge: 'laranja', dica: 'Chão de fábrica: movimenta o status das ordens.' },
  { valor: 'logistica', rotulo: 'Logística', badge: 'roxo', dica: 'Expedição, carregamento e entregas.' },
  { valor: 'financeiro', rotulo: 'Financeiro', badge: 'amarelo', dica: 'Faturamento, recebimentos e visão financeira.' },
] as const

/** Rótulo amigável de um papel (fallback = o próprio valor cru, ex.: 'motorista' legado). */
export function rotuloPapel(papel: string): string {
  return PAPEIS.find((p) => p.valor === papel)?.rotulo ?? papel
}

/** Variante de Badge do papel (fallback cinza para papéis fora do catálogo). */
export function badgePapel(papel: string): BadgeVariante {
  return PAPEIS.find((p) => p.valor === papel)?.badge ?? 'cinza'
}

/** true se o valor é um dos 6 papéis criáveis/atribuíveis pela tela de equipe. */
export function papelValido(papel: string): papel is PapelValor {
  return PAPEIS.some((p) => p.valor === papel)
}
