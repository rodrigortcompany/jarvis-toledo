'use server'

// ENCARGOS PATRONAIS — server action. Grava os quatro percentuais que faltavam
// para `custoDaFolha` (domain/rh/custo-pessoal.ts) sair do "salário + provisões"
// e virar o número que o Kaique pediu para o DRE — hoje o custo sai subestimado
// em ~35% porque `toledo_rh_config` nasce zerada e só dava para preencher por
// SQL (task-1-brief.md, plano 09/09/2026).
//
// PADRÃO DA CASA (jornadas/actions.ts, cadastros/margens/actions.ts): guardaRh()
// no topo, quem valida de verdade é o SERVIDOR, auditar() em toda mutação,
// redirect com ?ok=/?erro=.

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { db, auditar } from '@/lib/data'
import { guardaRh } from '@/app/painel/rh/shared'

const ROTA = '/painel/rh/encargos'

function ir(tipo: 'ok' | 'erro', msg: string): never {
  redirect(`${ROTA}?${tipo}=${encodeURIComponent(msg)}`)
}

/**
 * Um percentual de encargo: 0 a 100, sem exceção.
 *
 * 🔴 NEGATIVO É ERRO, NÃO "VIRA ZERO". Um sinal de menos digitado sem querer
 * não pode silenciosamente desligar o encargo — é melhor recusar e a pessoa
 * corrigir do que o custo da folha cair por um typo que ninguém vê no formulário.
 * Acima de 100 também é recusado: nenhum dos quatro encargos chega perto disso,
 * e é exatamente onde entra o erro de digitar "20" pensando em "0,20" — 20%
 * ainda passa (é o valor real do INSS patronal), mas 2000 (de "20" faltando a
 * vírgula em outro campo) não.
 */
function pct(nome: string, v: FormDataEntryValue | null): number {
  const bruto = typeof v === 'string' ? v.trim() : ''
  if (!bruto) ir('erro', `${nome}: informe um percentual (pode ser 0).`)
  const n = Number(bruto.replace(',', '.'))
  if (!Number.isFinite(n)) ir('erro', `${nome}: "${bruto}" não é um número.`)
  if (n < 0) ir('erro', `${nome}: não pode ser negativo.`)
  if (n > 100) ir('erro', `${nome}: ${bruto}% está fora do razoável — confira antes de salvar.`)
  return n
}

export async function salvarEncargos(formData: FormData): Promise<void> {
  const { perfil } = await guardaRh()

  const campos = {
    inss_patronal_pct: pct('INSS patronal', formData.get('inss_patronal_pct')),
    rat_pct: pct('RAT/SAT', formData.get('rat_pct')),
    terceiros_pct: pct('Terceiros (Sistema S)', formData.get('terceiros_pct')),
    fgts_pct: pct('FGTS', formData.get('fgts_pct')),
  }

  const { data: antes } = await db()
    .from('toledo_rh_config')
    .select('inss_patronal_pct, rat_pct, terceiros_pct, fgts_pct')
    .eq('id', 1)
    .maybeSingle()

  const { error } = await db()
    .from('toledo_rh_config')
    .update({ ...campos, atualizado_em: new Date().toISOString() })
    .eq('id', 1)
  if (error) ir('erro', `Erro ao salvar: ${error.message}`)

  // 🔴 SÓ OS QUATRO PERCENTUAIS VÃO PARA A AUDITORIA. Percentual de encargo não
  // é sensível — salário seria (ver o mesmo cuidado em funcionarios/actions.ts)
  // — mas esta tela calcula a folha inteira para a prévia, e é fácil confundir
  // "o que mudou" com "o total que deu": nunca manda o total calculado aqui.
  await auditar({
    usuario_id: perfil.user_id,
    acao: 'rh.encargos.atualizar',
    entidade: 'toledo_rh_config',
    entidade_id: '1',
    antes: antes ?? undefined,
    depois: campos,
  })

  revalidatePath(ROTA)
  revalidatePath('/painel/rh')
  ir('ok', 'Encargos patronais salvos.')
}
