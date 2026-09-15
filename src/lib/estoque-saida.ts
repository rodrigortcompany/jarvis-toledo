// SAÍDA DAS PEÇAS DE REVENDA — parafuso baixa do estoque quando o pedido sai
// (Rodrigo, 15/09/2026: "Parafusos e cumieira devem baixar do estoque quando o
// pedido sai?" → "Sim, baixar do estoque").
//
// A cumieira NÃO passa por aqui: é fabricada, e o estoque dela baixa pelo
// consumo da ordem de produção, como o da telha (`aplicarConsumoTeorico`).
//
// "O pedido sai" tem duas portas, e as duas chamam esta função:
//   · a carga do romaneio entra EM_ROTA (`moverStatusRomaneio`);
//   · o cliente retira no galpão (`confirmarRetirada`, RETIRADO).
//
// Grava como CONSUMO, o mesmo tipo da baixa de produção: é o que o DRE e o
// financeiro somam como custo da mercadoria vendida, com o custo do dia
// (`custo_unit_snapshot`). A ref `SAIDA:<pedido>` separa esta baixa da de OP.

import { auditar, db } from '@/lib/data'
import { custoEfetivo } from '@/app/painel/estoque/apoio'
import { consumoDeRevenda } from '@/domain/unidade-de-venda'

export const refSaidaDoPedido = (pedidoId: string) => `SAIDA:${pedidoId}`

/**
 * Dá baixa nas peças de revenda do pedido. IDEMPOTENTE pela ref: a carga que
 * volta de EM_ROTA e sai de novo não baixa duas vezes.
 *
 * Nunca lança — quem chama está movendo uma carga ou registrando uma retirada, e
 * falhar a baixa não pode travar a mercadoria no pátio. Falha fica no log do
 * servidor e na auditoria.
 */
export async function baixarPecasDeRevenda(pedidoId: string, usuarioId: string): Promise<{ lancamentos: number; erro?: string }> {
  const ref = refSaidaDoPedido(pedidoId)
  try {
    const { data: ja, error: eJa } = await db().from('toledo_movimentacao_estoque').select('id').eq('ref', ref).eq('tipo', 'CONSUMO').limit(1)
    if (eJa) throw new Error(`verificar baixa anterior: ${eJa.message}`)
    if (ja && ja.length > 0) return { lancamentos: 0 }

    const { data: itens, error: eItens } = await db()
      .from('toledo_itens_pedido')
      .select('produto_id, unidade, quantidade_un')
      .eq('pedido_id', pedidoId)
      .eq('unidade', 'UN')
    if (eItens) throw new Error(`ler itens: ${eItens.message}`)
    if (!itens || itens.length === 0) return { lancamentos: 0 }

    const ids = [...new Set(itens.map((i) => i.produto_id as string))]
    const { data: prods, error: eProds } = await db().from('toledo_produtos').select('id, material_revenda_id').in('id', ids)
    if (eProds) throw new Error(`ler produtos: ${eProds.message}`)
    const produtos = new Map((prods ?? []).map((p) => [p.id as string, { material_revenda_id: (p.material_revenda_id as string | null) ?? null }]))

    const consumos = consumoDeRevenda(itens as { produto_id: string; unidade: string; quantidade_un: number | null }[], produtos)
    if (consumos.length === 0) return { lancamentos: 0 }

    const { data: mats, error: eMats } = await db()
      .from('toledo_materiais')
      .select('id, estoque_atual, custo_medio, custo_referencia')
      .in('id', consumos.map((c) => c.material_id))
    if (eMats) throw new Error(`ler materiais: ${eMats.message}`)
    const porId = new Map((mats ?? []).map((m) => [m.id as string, m]))

    const { error: eIns } = await db()
      .from('toledo_movimentacao_estoque')
      .insert(
        consumos.map((c) => {
          const m = porId.get(c.material_id)
          const custo = m
            ? custoEfetivo({
                custo_medio: m.custo_medio != null ? Number(m.custo_medio) : null,
                custo_referencia: m.custo_referencia != null ? Number(m.custo_referencia) : null,
              }).valor
            : null
          return { material_id: c.material_id, tipo: 'CONSUMO', qtd: c.qtd, ref, usuario_id: usuarioId, custo_unit_snapshot: custo }
        }),
      )
    if (eIns) throw new Error(`gravar movimentação: ${eIns.message}`)

    // Saldo pode ficar negativo, como na baixa de produção: o estoque de parafuso
    // nasce em zero e a entrada é do Kaique. Negativo aparece; bloquear a carga
    // por isso deixaria o caminhão parado por um cadastro.
    for (const c of consumos) {
      const m = porId.get(c.material_id)
      if (!m) continue
      const { error: eUpd } = await db()
        .from('toledo_materiais')
        .update({ estoque_atual: Number(m.estoque_atual) - c.qtd })
        .eq('id', c.material_id)
      if (eUpd) throw new Error(`atualizar saldo: ${eUpd.message}`)
    }

    await auditar({
      usuario_id: usuarioId,
      acao: 'estoque.saida_revenda',
      entidade: 'toledo_pedidos',
      entidade_id: pedidoId,
      depois: { ref, consumos },
    })
    return { lancamentos: consumos.length }
  } catch (e) {
    const motivo = e instanceof Error ? e.message : String(e)
    console.error(`[estoque] baixa das peças de revenda falhou no pedido ${pedidoId}: ${motivo}`)
    await auditar({ usuario_id: usuarioId, acao: 'estoque.saida_revenda_falhou', entidade: 'toledo_pedidos', entidade_id: pedidoId, depois: { erro: motivo } }).catch(() => {})
    return { lancamentos: 0, erro: motivo }
  }
}
