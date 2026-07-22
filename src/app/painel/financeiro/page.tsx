// Raiz do Financeiro. O Cockpit do Dono (Onda 1, passo final) assume aqui depois;
// por ora encaminha para Contas a Pagar.
import { redirect } from 'next/navigation'
import { guardFinanceiro } from '@/app/painel/financeiro/shared'

export default async function FinanceiroHome() {
  await guardFinanceiro()
  redirect('/painel/financeiro/a-pagar')
}
