// Financeiro (Onda 1) — helpers de servidor. NÃO é 'use server'; importado por
// pages e actions. Regras puras vivem em src/domain/{conta-pagar,plano-contas,
// fornecedor}.ts. Guard = admin + papel 'financeiro' (o dono e o financeiro).

import { redirect } from 'next/navigation'
import { exigirPapel, exigirTelaDaRota } from '@/lib/data'
import type { Perfil } from '@/lib/supabase/server'

/** Financeiro = gestão do dinheiro: admin + papel 'financeiro'. Redireciona senão. */
export async function guardFinanceiro(): Promise<{ email: string; perfil: Perfil }> {
  try {
    return await exigirTelaDaRota('financeiro') // admin sempre passa
  } catch {
    redirect('/sem-acesso')
  }
}
