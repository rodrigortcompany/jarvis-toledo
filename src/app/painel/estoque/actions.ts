'use server'

// Server actions do Estoque MP — PLANO 3.6 (Fase 1).
// Movimentação manual (ENTRADA/AJUSTE) + baixa de consumo teórico chamada pelo
// Kanban do PCP ao finalizar a OP (idempotente por ref 'OP:<id>').
// Obs.: sem transação via PostgREST — movimentação e saldo são 2 writes
// app-level; RPC transacional anotado em IDEIAS_FUTURAS.md.

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { auditar, db, exigirPapel } from '@/lib/data'
import {
  custoEfetivo,
  custoMedioPonderado,
  deltaEstoque,
  normalizarConsumoCalculado,
  numeroForm,
} from '@/app/painel/estoque/apoio'
import { origemFiscalValida, type OrigemFiscal } from '@/domain/origem-fiscal'

/** Volta pro form com a mensagem de erro em português no topo (CONVENTIONS). */
function falhar(msg: string): never {
  redirect(`/painel/estoque?erro=${encodeURIComponent(msg)}`)
}

/**
 * Movimentação manual de estoque — ENTRADA (com custo unitário opcional →
 * recalcula custo médio ponderado) ou AJUSTE (delta ±, motivo obrigatório).
 * CONSUMO nunca é manual: é gerado por `aplicarConsumoTeorico` quando a OP finaliza.
 */
export async function registrarMovimentacao(formData: FormData): Promise<void> {
  const { perfil } = await exigirPapel('pcp')

  const material_id = String(formData.get('material_id') ?? '').trim()
  const tipo = String(formData.get('tipo') ?? '').trim()
  const qtd = numeroForm(formData.get('qtd'))
  const custoUnitario = numeroForm(formData.get('custo_unitario'))
  const ref = String(formData.get('ref') ?? '').trim()

  if (!material_id) falhar('Escolha o material.')
  if (tipo !== 'ENTRADA' && tipo !== 'AJUSTE') falhar('Tipo de movimentação inválido — use ENTRADA ou AJUSTE.')
  if (qtd == null) falhar('Informe a quantidade.')
  if (tipo === 'ENTRADA' && qtd <= 0) falhar('ENTRADA precisa de quantidade maior que zero.')
  if (tipo === 'AJUSTE' && qtd === 0) falhar('AJUSTE precisa de quantidade diferente de zero (negativo reduz o saldo).')
  if (tipo === 'AJUSTE' && !ref) falhar('AJUSTE exige o motivo no campo Ref.')
  if (custoUnitario != null && custoUnitario < 0) falhar('Custo unitário não pode ser negativo.')

  // Origem fiscal só existe para ENTRADA — é a compra da bobina que tem (ou
  // não) nota. AJUSTE é correção de saldo (recontagem, perda), sem documento
  // fiscal por trás; não faz sentido pedir "com nota ou sem nota" para ele.
  // ⚠️ Não assume COM_NOTA quando vem vazio. Assumir errado aqui contamina o
  // DRE inteiro, e ninguém revisa entrada de estoque antiga (Kaique, 18/08/2026).
  let origemFiscal: OrigemFiscal | null = null
  if (tipo === 'ENTRADA') {
    const origemBruta = formData.get('origem_fiscal')
    if (!origemFiscalValida(origemBruta)) falhar('Informe se a compra foi com nota ou sem nota.')
    origemFiscal = origemBruta
  }

  const { data: mat, error: eMat } = await db()
    .from('toledo_materiais')
    .select('id, nome, unidade, estoque_atual, custo_medio')
    .eq('id', material_id)
    .maybeSingle()
  if (eMat) falhar(`Erro ao buscar material: ${eMat.message}`)
  if (!mat) falhar('Material não encontrado.')

  const estoqueAntes = Number(mat.estoque_atual)
  const novoEstoque = estoqueAntes + deltaEstoque(tipo, qtd)
  if (novoEstoque < -1e-9) {
    falhar(`Estoque de ${mat.nome} ficaria negativo (${novoEstoque.toFixed(3)} ${mat.unidade}). Confira a quantidade.`)
  }

  const custoAntes = mat.custo_medio == null ? null : Number(mat.custo_medio)
  const novoCustoMedio =
    tipo === 'ENTRADA' && custoUnitario != null
      ? custoMedioPonderado(estoqueAntes, custoAntes, qtd, custoUnitario)
      : null

  const { error: eMov } = await db().from('toledo_movimentacao_estoque').insert({
    material_id,
    tipo,
    qtd,
    ref: ref || null,
    usuario_id: perfil.user_id,
    origem_fiscal: origemFiscal,
  })
  if (eMov) falhar(`Erro ao gravar movimentação: ${eMov.message}`)

  const patch: { estoque_atual: number; custo_medio?: number } = { estoque_atual: novoEstoque }
  if (novoCustoMedio != null) patch.custo_medio = Math.round(novoCustoMedio * 10000) / 10000
  const { error: eUpd } = await db().from('toledo_materiais').update(patch).eq('id', material_id)
  if (eUpd) falhar(`Movimentação gravada, mas o saldo não atualizou (${eUpd.message}) — confira o material ${mat.nome}.`)

  await auditar({
    usuario_id: perfil.user_id,
    acao: `MOVIMENTAR_ESTOQUE_${tipo}`,
    entidade: 'toledo_materiais',
    entidade_id: material_id,
    antes: { estoque_atual: estoqueAntes, custo_medio: custoAntes },
    depois: { estoque_atual: novoEstoque, custo_medio: patch.custo_medio ?? custoAntes, tipo, qtd, ref: ref || null },
  })

  revalidatePath('/painel/estoque')
  redirect(
    `/painel/estoque?ok=${encodeURIComponent(
      `${tipo === 'ENTRADA' ? 'Entrada' : 'Ajuste'} de ${qtd} ${mat.unidade} em ${mat.nome} lançado.`,
    )}`,
  )
}

export interface ResultadoConsumo {
  ok: boolean
  mensagem: string
  lancamentos: number
}

/**
 * Baixa de estoque do CONSUMO TEÓRICO de uma OP — PLANO 3.6.
 * Chamada pelo Kanban do PCP ao finalizar a OP (depois de gravar
 * `consumo_calculado` na toledo_ordens_producao):
 *
 *   import { aplicarConsumoTeorico } from '@/app/painel/estoque/actions'
 *   await aplicarConsumoTeorico(op.id)
 *
 * IDEMPOTENTE por op_id: as movimentações CONSUMO levam ref 'OP:<id>' — se já
 * existir qualquer CONSUMO com essa ref, não faz nada (chamar 2× é seguro).
 * Não exige status FINALIZADO (a ordem update-status × chamada fica livre pro
 * Kanban); exige apenas consumo_calculado preenchido.
 * CONSUMO pode deixar saldo negativo de propósito: teórico ≠ real — o acerto
 * vem por AJUSTE (Fase 4 traz o consumo real por bobina).
 */
export async function aplicarConsumoTeorico(op_id: string): Promise<ResultadoConsumo> {
  const { perfil } = await exigirPapel('pcp', 'producao')

  if (!op_id) return { ok: false, mensagem: 'OP inválida.', lancamentos: 0 }
  const ref = `OP:${op_id}`

  // Idempotência: já baixou? (janela de corrida mínima aceita na F1 — sem RPC)
  const { data: existentes, error: eExist } = await db()
    .from('toledo_movimentacao_estoque')
    .select('id')
    .eq('ref', ref)
    .eq('tipo', 'CONSUMO')
    .limit(1)
  if (eExist) return { ok: false, mensagem: `Erro ao verificar consumo: ${eExist.message}`, lancamentos: 0 }
  if (existentes && existentes.length > 0) {
    return { ok: true, mensagem: 'Consumo desta OP já estava baixado (idempotente).', lancamentos: 0 }
  }

  const { data: op, error: eOp } = await db()
    .from('toledo_ordens_producao')
    .select('id, status, consumo_calculado')
    .eq('id', op_id)
    .maybeSingle()
  if (eOp) return { ok: false, mensagem: `Erro ao buscar OP: ${eOp.message}`, lancamentos: 0 }
  if (!op) return { ok: false, mensagem: 'OP não encontrada.', lancamentos: 0 }

  const consumos = normalizarConsumoCalculado(op.consumo_calculado)
  if (consumos.length === 0) {
    return { ok: false, mensagem: 'OP sem consumo_calculado — nada para baixar do estoque.', lancamentos: 0 }
  }

  // Custo ATUAL dos materiais → snapshot no momento do consumo (CMV histórico
  // fiel; o custo_medio pode driftar depois com novas entradas — capturar aqui é
  // a única janela).
  const { data: mats, error: eMats } = await db()
    .from('toledo_materiais')
    .select('id, estoque_atual, custo_medio, custo_referencia')
    .in('id', consumos.map((c) => c.material_id))
  if (eMats) return { ok: false, mensagem: `Falha ao ler materiais: ${eMats.message}`, lancamentos: 0 }
  const matById = new Map((mats ?? []).map((m) => [m.id as string, m]))

  const { error: eIns } = await db()
    .from('toledo_movimentacao_estoque')
    .insert(
      consumos.map((c) => {
        const m = matById.get(c.material_id)
        const custo = m
          ? custoEfetivo({ custo_medio: (m.custo_medio as number | null) ?? null, custo_referencia: (m.custo_referencia as number | null) ?? null }).valor
          : null
        return { material_id: c.material_id, tipo: 'CONSUMO', qtd: c.qtd, ref, usuario_id: perfil.user_id, custo_unit_snapshot: custo }
      }),
    )
  if (eIns) return { ok: false, mensagem: `Erro ao gravar consumo: ${eIns.message}`, lancamentos: 0 }

  // Baixa nos saldos (reusa mats já lidos)
  const saldo = new Map((mats ?? []).map((m) => [m.id as string, Number(m.estoque_atual)]))
  for (const c of consumos) {
    const atual = saldo.get(c.material_id)
    if (atual == null) continue
    const { error: eUpd } = await db()
      .from('toledo_materiais')
      .update({ estoque_atual: atual - c.qtd })
      .eq('id', c.material_id)
    if (eUpd) {
      return { ok: false, mensagem: `Consumo gravado, mas saldo do material falhou: ${eUpd.message}`, lancamentos: consumos.length }
    }
  }

  await auditar({
    usuario_id: perfil.user_id,
    acao: 'APLICAR_CONSUMO_TEORICO',
    entidade: 'toledo_ordens_producao',
    entidade_id: op_id,
    depois: { ref, consumos },
  })

  revalidatePath('/painel/estoque')
  revalidatePath('/painel/relatorios')
  return { ok: true, mensagem: `Baixa de estoque aplicada (${consumos.length} materiais).`, lancamentos: consumos.length }
}
