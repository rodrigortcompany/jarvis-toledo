// A PRIMEIRA TAREFA DA RÉGUA DA ETAPA — compartilhada entre as server actions do
// CRM e a roleta do WhatsApp (que cria lead sem sessão, pela rota do webhook).
//
// Saiu de `crm/actions.ts` em 14/09/2026 sem mudar uma linha: arquivo `'use
// server'` só exporta action, e o lead que chega pela roleta precisa nascer com a
// mesma tarefa de follow-up do lead criado à mão.

import { db } from '@/lib/data'
import { primeiroDaEtapa, proximoDaEtapa, tarefaDoPasso, type PassoEtapa } from '@/domain/cadencia'
import { hojeSP } from '@/domain/kanban'

/**
 * Cadência POR ETAPA e POR REALIZAÇÃO (migration 046 + docs/CADENCIA-PIPEDRIVE.md).
 *
 * Entrou na etapa → nasce UMA tarefa, a primeira daquela régua. Concluiu →
 * `nascerProximaDaCadencia` cria a próxima. Nunca existe fila: Thiago, 07/08 —
 * "se o vendedor vê seis atividades atrasadas, ele vai pro próximo dia".
 *
 * ⚠️ Não confundir com `aplicarCadenciaEntrada`, que roda no nascimento do lead
 * e cria a régua inteira de uma vez. As duas convivem: a de entrada usa passos
 * com `etapa` nula; esta, os passos com etapa preenchida.
 */
export async function aplicarCadenciaDaEtapa(
  negocioId: string,
  etapa: string,
  vendedorId: string | null,
  usuarioId: string,
): Promise<void> {
  const { data: passos } = await db()
    .from('toledo_cadencia_passos')
    .select('ordem, etapa, offset_dias, canal, titulo, mensagem, looping, cadencia_id')
    .eq('etapa', etapa)
    .order('ordem')
  const lista = (passos ?? []) as unknown as (PassoEtapa & { cadencia_id: string })[]
  const passo = primeiroDaEtapa(lista, etapa)
  if (!passo) return

  // Já existe tarefa aberta desta etapa? Então o negócio voltou para cá (ou
  // alguém clicou duas vezes) e criar outra faria a régua duplicar.
  const { data: jaTem } = await db()
    .from('toledo_atividades_crm')
    .select('id')
    .eq('negocio_id', negocioId)
    .eq('cadencia_etapa', etapa)
    .eq('concluida', false)
    .limit(1)
  if ((jaTem ?? []).length > 0) return

  const t = tarefaDoPasso(passo, hojeSP())
  await db().from('toledo_atividades_crm').insert({
    negocio_id: negocioId,
    tipo: 'TAREFA',
    texto: t.texto,
    data_tarefa: t.data_tarefa,
    usuario_id: vendedorId ?? usuarioId,
    cadencia_id: (passo as PassoEtapa & { cadencia_id?: string }).cadencia_id ?? null,
    cadencia_ordem: passo.ordem,
    cadencia_etapa: etapa,
    cadencia_ultima: proximoDaEtapa(lista, etapa, passo.ordem) === null,
  })
}

