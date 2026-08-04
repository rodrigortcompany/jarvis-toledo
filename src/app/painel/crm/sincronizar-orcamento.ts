// ESPELHO FUNIL → ORÇAMENTO
//
// REGRA (Rodrigo, 04/08/2026): "Orçamentos e Funil de Vendas (CRM) são a mesma
// coisa. Se houve orçamento, tem que estar no funil. Se tiver no funil e fez
// orçamento, tem que estar em Orçamentos. Não pode ser coisas DISTINTAS!"
//
// O sistema tinha duas metades da mesma venda em tabelas separadas:
// toledo_negocio_produtos (o que a vendedora monta no card) e toledo_pedidos +
// itens (o documento). Resultado medido em 04/08: 4 negócios com produto e
// preço fechados no funil que NÃO apareciam em Orçamentos, e 3 orçamentos que
// não existiam no funil.
//
// Agora mexer no produto do negócio ESCREVE o orçamento. O caminho inverso
// (orçamento avulso abre o lead) já existe em pedidos/actions.criarPedidoManual.
//
// ⚠️ TRAVA: documento LIBERADO não se reescreve. Depois que o financeiro libera,
// ele virou PEDIDO — está na fila do PCP, pode estar em produção ou em rota.
// Deixar o funil sobrescrevê-lo faria a fábrica receber uma ordem diferente da
// que começou a produzir.

import { db } from '@/lib/data'
import { round2, comprimentoTotal, areaItem } from '@/domain/area'
import type { Perfil } from '@/lib/supabase/server'

interface MedidaJson {
  quantidade?: number | string
  comprimento_m?: number | string
  pingadeira?: boolean
  tamanho_pingadeira_cm?: number | string | null
}

interface ProdutoDoNegocio {
  produto_id: string | null
  descricao: string | null
  acabamento: string | null
  medidas: unknown
  preco_metro: number | string | null
  desconto_pct: number | string | null
  espessura_mm: number | string | null
  cor_interna: string | null
  cor_externa: string | null
  eletrostatica_superior: string | null
  eletrostatica_inferior: string | null
  subtotal: number | string | null
}

/** Medidas do jsonb → o formato do domínio (area.ts). */
function medidasDoJson(bruto: unknown): { quantidade: number; comprimento_m: number; largura_especial_cm: null; pingadeira: boolean; pingadeira_tamanho_cm: number | null }[] {
  if (!Array.isArray(bruto)) return []
  return (bruto as MedidaJson[])
    .map((m) => ({
      quantidade: Number(m.quantidade ?? 0),
      comprimento_m: Number(m.comprimento_m ?? 0),
      largura_especial_cm: null,
      pingadeira: Boolean(m.pingadeira),
      pingadeira_tamanho_cm: m.tamanho_pingadeira_cm != null ? Number(m.tamanho_pingadeira_cm) : null,
    }))
    .filter((m) => Number.isFinite(m.quantidade) && m.quantidade > 0 && Number.isFinite(m.comprimento_m) && m.comprimento_m > 0)
}

/**
 * Cria ou atualiza o ORÇAMENTO do negócio a partir dos produtos anexados.
 *
 * Best-effort de propósito: o produto do funil já foi salvo quando isto roda.
 * Se o espelho falhar, o trabalho da vendedora não pode ser perdido — o funil
 * continua certo e a próxima edição tenta de novo.
 */
export async function sincronizarOrcamentoDoNegocio(negocioId: string, perfil: Perfil): Promise<void> {
  try {
    const { data: neg } = await db()
      .from('toledo_negocios')
      .select('id, cliente_id, contato_nome, contato_telefone, cidade, vendedor_id, pedido_id')
      .eq('id', negocioId)
      .maybeSingle()
    if (!neg) return

    // Documento já liberado = PEDIDO. Não se reescreve (ver cabeçalho).
    if (neg.pedido_id) {
      const { data: ped } = await db().from('toledo_pedidos').select('id, liberado_em').eq('id', neg.pedido_id).maybeSingle()
      if (ped?.liberado_em) return
    }

    const { data: prods } = await db()
      .from('toledo_negocio_produtos')
      .select(
        `produto_id, descricao, acabamento, medidas, preco_metro, desconto_pct, espessura_mm,
         cor_interna, cor_externa, eletrostatica_superior, eletrostatica_inferior, subtotal`,
      )
      .eq('negocio_id', negocioId)
    const produtos = ((prods ?? []) as unknown as ProdutoDoNegocio[]).filter((p) => p.produto_id)

    // Sem produto com medida não há orçamento a espelhar. Um documento de valor
    // zero na lista de Orçamentos é ruído, não informação.
    const comMedida = produtos.filter((p) => medidasDoJson(p.medidas).length > 0)
    if (comMedida.length === 0) return

    // Sem cliente cadastrado não dá para abrir documento — o pedido exige
    // cliente_id. O negócio continua no funil até virar cliente.
    if (!neg.cliente_id) return

    const valorProdutos = round2(comMedida.reduce((a, p) => a + Number(p.subtotal ?? 0), 0))

    // ── Cabeçalho do documento ──────────────────────────────────────────────
    let pedidoId = neg.pedido_id as string | null
    if (pedidoId) {
      await db()
        .from('toledo_pedidos')
        .update({ valor_produtos: valorProdutos, valor_total: round2(valorProdutos) })
        .eq('id', pedidoId)
        .is('liberado_em', null)
    } else {
      const { data: novo } = await db()
        .from('toledo_pedidos')
        .insert({
          cliente_id: neg.cliente_id,
          vendedor_id: neg.vendedor_id ?? perfil.user_id,
          origem: 'CRM',
          valor_produtos: valorProdutos,
          valor_frete: 0,
          valor_total: valorProdutos,
        })
        .select('id')
        .maybeSingle()
      if (!novo?.id) return
      pedidoId = novo.id as string
      await db().from('toledo_negocios').update({ pedido_id: pedidoId }).eq('id', negocioId)
    }

    // ── Itens: apaga e regrava ──────────────────────────────────────────────
    // O funil é a fonte enquanto o documento não foi liberado, então espelhar é
    // substituir. Casar item a item exigiria uma chave de correspondência que
    // não existe — e errar a correspondência gravaria a telha errada.
    const { data: itensAntigos } = await db().from('toledo_itens_pedido').select('id').eq('pedido_id', pedidoId)
    const idsAntigos = (itensAntigos ?? []).map((i) => i.id as string)
    if (idsAntigos.length > 0) {
      await db().from('toledo_medidas').delete().in('item_id', idsAntigos)
      await db().from('toledo_itens_pedido').delete().eq('pedido_id', pedidoId)
    }

    for (const p of comMedida) {
      const medidas = medidasDoJson(p.medidas)
      const metros = comprimentoTotal(medidas)
      // Largura não participa da venda (metro linear); 1 m mantém a área
      // numericamente igual aos metros, que é o que a produção lê hoje.
      const area = areaItem(medidas, 1)

      const { data: item } = await db()
        .from('toledo_itens_pedido')
        .insert({
          pedido_id: pedidoId,
          produto_id: p.produto_id,
          cor: p.cor_externa ?? p.cor_interna,
          cor_superior: p.cor_externa,
          cor_inferior: p.cor_interna,
          isolante_tipo: p.espessura_mm != null ? 'EPS' : null,
          isolante_espessura_mm: p.espessura_mm != null ? Number(p.espessura_mm) : null,
          eletrostatica_superior: p.eletrostatica_superior,
          eletrostatica_inferior: p.eletrostatica_inferior,
          com_filme: false,
          observacoes: p.acabamento ?? p.descricao,
          preco_m2: p.preco_metro != null ? Number(p.preco_metro) : null,
          desconto_pct: Number(p.desconto_pct ?? 0),
          area_m2: area,
          peso_kg: 0,
          complementos: [],
        })
        .select('id')
        .maybeSingle()
      if (!item?.id) continue

      await db().from('toledo_medidas').insert(
        medidas.map((m, i) => ({
          item_id: item.id as string,
          quantidade: m.quantidade,
          comprimento_m: m.comprimento_m,
          largura_especial_cm: null,
          pingadeira: m.pingadeira,
          pingadeira_tamanho_cm: m.pingadeira_tamanho_cm,
          ordem: i,
        })),
      )
      void metros
    }
  } catch {
    // Espelho é consequência, não requisito: o produto do funil já está salvo.
  }
}
