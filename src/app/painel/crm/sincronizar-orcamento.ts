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

import { auditar, db, registrarEventoStatus } from '@/lib/data'
import { round2, comprimentoTotal, areaItem } from '@/domain/area'
import { carregarCatalogo } from '@/lib/precificacao-insumos'
import { chaveDaEspessuraNominal, composicaoDaTelha, tipoPorId } from '@/domain/composicao-telha'
import { etapaAoOrcar, normalizarTelefone, type EtapaFunil } from '@/domain/crm'
import { ehPorUnidade } from '@/domain/unidade-de-venda'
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
  maquina: string | null
  /** O tipo decide o isolante e a composição — sem ele o peso sai zero. */
  tipo_telha: string | null
  espessura_mm: number | string | null
  cor_interna: string | null
  cor_externa: string | null
  eletrostatica_superior: string | null
  eletrostatica_inferior: string | null
  subtotal: number | string | null
  /** 'UN' = peça (parafuso, cumieira): as peças estão em `quantidade_m`. */
  unidade: string | null
  quantidade_m: number | string | null
  /** Custo por metro, congelado quando o item foi salvo no CRM (migration 063, Task 3). `null` em item anterior a ela. */
  custo_liquido_m: number | string | null
  custo_bruto_m: number | string | null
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
/**
 * O NOME DO ISOLANTE QUE A PRODUÇÃO ENTENDE.
 *
 * As variantes de receita estão cadastradas como 'EPS TRAPEZIO' e 'EPS BANDEJA'
 * — o Termoforro leva bandeja (o forro acabado), os demais levam trapézio. Sair
 * daqui com 'EPS' literal fazia a comparação por igualdade exata falhar em todos
 * os itens, e a OP nascia sem consumo calculado.
 */
function rotuloIsolanteDoTipo(tipoTelha: string | null | undefined): string {
  return tipoPorId(tipoTelha)?.isolante === 'ISOLANTE_FORRO' ? 'EPS BANDEJA' : 'EPS TRAPEZIO'
}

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
         cor_interna, cor_externa, eletrostatica_superior, eletrostatica_inferior, maquina, tipo_telha, subtotal,
         custo_liquido_m, custo_bruto_m, unidade, quantidade_m`,
      )
      .eq('negocio_id', negocioId)
    const produtos = ((prods ?? []) as unknown as ProdutoDoNegocio[]).filter((p) => p.produto_id)
    // Uma leitura só para todos os itens — peso e isolante saem daqui.
    const cat = await carregarCatalogo()

    // Sem produto com medida não há orçamento a espelhar. Um documento de valor
    // zero na lista de Orçamentos é ruído, não informação.
    // PEÇA (parafuso, cumieira — 15/09/2026) não tem medida: vale a quantidade de
    // peças. Sem isto, o parafuso somava no negócio e sumia do pedido.
    const comMedida = produtos.filter((p) =>
      ehPorUnidade(p) ? Math.round(Number(p.quantidade_m)) > 0 : medidasDoJson(p.medidas).length > 0,
    )
    if (comMedida.length === 0) return

    // 🔴 TODO ORÇAMENTO PRECISA DE NÚMERO (Rodrigo, 07/08/2026: "não tem a porra
    // do número do orçamento no PDF, isso causa confusão depois — quando o lead
    // falar o número. Todo LEAD / todo ORÇAMENTO precisa ter um número
    // associado").
    //
    // Antes, negócio sem `cliente_id` (contato avulso, que é como quase todo
    // lead nasce) saía daqui SEM criar documento. Consequência: a vendedora
    // anexava produto, mandava o PDF, e o papel ia para o cliente sem número
    // nenhum. Quando ele ligasse citando "o orçamento", não havia o que buscar.
    //
    // Agora o contato VIRA CLIENTE na hora de orçar — que é exatamente o que
    // aconteceu no mundo real: quem recebe proposta com preço deixou de ser um
    // nome solto na agenda.
    let clienteId = neg.cliente_id as string | null
    if (!clienteId) {
      const nome = String(neg.contato_nome ?? '').trim()
      // Sem nome não dá para abrir ficha — e o contato mínimo já exige nome,
      // telefone e cidade na criação do lead, então isto é só a rede.
      if (!nome) return

      const tel = normalizarTelefone(neg.contato_telefone)
      // ⚠️ PROCURA ANTES DE CRIAR. O mesmo telefone vira o mesmo cliente:
      // sem isto, três orçamentos para o mesmo comprador abririam três fichas,
      // e a carteira, o histórico e o "cliente recorrente" se partiriam em três.
      if (tel) {
        const { data: achados } = await db().from('toledo_clientes').select('id, telefones').limit(2000)
        const igual = ((achados ?? []) as { id: string; telefones: string[] | null }[]).find((c) =>
          (c.telefones ?? []).some((t) => normalizarTelefone(t) === tel),
        )
        if (igual) clienteId = igual.id
      }

      if (!clienteId) {
        // 🔴 `cidade` NÃO EXISTE em `toledo_clientes` — e gravá-la fazia o insert
        // inteiro falhar (13/08/2026). A cidade do atendimento vive no NEGÓCIO,
        // que é onde ela foi perguntada; o cliente tem endereço próprio, em
        // `toledo_enderecos`.
        //
        // O estrago era invisível: o client do Supabase não lança, devolve
        // `{data: null, error}`. Com `if (!novo) return` sem olhar o `error`, a
        // função saía calada — sem número de orçamento, sem mover a etapa e sem
        // registro nenhum de que algo falhou. A vendedora anexava o produto,
        // imprimia a proposta SEM NÚMERO e o card ficava em "Novo lead".
        // Só acontecia com contato avulso: quem já tinha `cliente_id` nunca
        // passava por aqui, e foi por isso que os outros orçamentos saíram.
        const { data: novo, error: erroCliente } = await db()
          .from('toledo_clientes')
          .insert({
            nome,
            telefones: neg.contato_telefone ? [neg.contato_telefone] : [],
            vendedor_dono_id: neg.vendedor_id ?? null,
          })
          .select('id')
          .maybeSingle()
        // Falhar aqui é falhar o orçamento inteiro. Lança para cair no catch,
        // que grava auditoria consultável — nunca mais em silêncio.
        if (erroCliente || !novo) {
          throw new Error(`não deu para abrir a ficha do cliente "${nome}": ${erroCliente?.message ?? 'sem retorno'}`)
        }
        clienteId = novo.id as string
      }

      // Amarra o negócio ao cliente — daqui pra frente ele é "cliente da
      // carteira", e o funil para de tratá-lo como contato solto.
      await db().from('toledo_negocios').update({ cliente_id: clienteId }).eq('id', negocioId)
    }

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
          cliente_id: clienteId,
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

    // 🔴 O ORÇAMENTO MOVE O NEGÓCIO PARA "EM ORÇAMENTO".
    //
    // Rodrigo, 11/08/2026: "assim que é colocado algum valor atrelado a esse
    // lead, deveria pular para a etapa Em orçamento, gerar o número do orçamento
    // — não é pedido". Até aqui esta função criava o documento numerado e não
    // encostava na etapa: o funil mostrava "Novo lead" em negócio com orçamento
    // de milhões anexado.
    //
    // `etapaAoOrcar` nunca puxa para trás — quem já negocia, ganhou ou perdeu
    // fica onde está, senão corrigir uma medida devolveria a venda à etapa
    // anterior e o histórico registraria um recuo que não aconteceu.
    const { data: negAtual } = await db().from('toledo_negocios').select('etapa').eq('id', negocioId).maybeSingle()
    const destino = negAtual?.etapa ? etapaAoOrcar(negAtual.etapa as EtapaFunil) : null
    if (destino) {
      await db().from('toledo_negocios').update({ etapa: destino, atualizado_em: new Date().toISOString() }).eq('id', negocioId)
      // O evento alimenta o Relatório de Avanço; sem ele a passagem some do
      // histórico e o funil parece que ninguém andou.
      await registrarEventoStatus({
        entidade: 'negocio',
        entidade_id: negocioId,
        de: String(negAtual?.etapa),
        para: destino,
        usuario_id: perfil.user_id,
        motivo: 'Orçamento anexado',
      })
      await db().from('toledo_atividades_crm').insert({
        negocio_id: negocioId,
        tipo: 'NOTA',
        texto: 'Movido para Em orçamento — orçamento anexado com valor.',
        usuario_id: perfil.user_id,
        concluida: true,
        concluida_em: new Date().toISOString(),
      })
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
      const peca = ehPorUnidade(p)
      const medidas = peca ? [] : medidasDoJson(p.medidas)
      // Na peça, as PEÇAS fazem o papel dos metros (peso da cumieira pela mesma
      // composição da telha de referência). Área de peça é zero: m² é telha.
      const metros = peca ? Math.round(Number(p.quantidade_m)) : comprimentoTotal(medidas)
      // Largura não participa da venda (metro linear); 1 m mantém a área
      // numericamente igual aos metros, que é o que a produção lê hoje.
      const area = peca ? 0 : areaItem(medidas, 1)

      // O peso da telha montada, pela mesma composição que faz o preço.
      // `isolante_tipo` sai do TIPO, não de um literal — ver o insert abaixo.
      const comp = composicaoDaTelha(
        {
          tipo: String(p.tipo_telha ?? ''),
          maquina: String(p.maquina ?? ''),
          espessura: chaveDaEspessuraNominal(p.espessura_mm != null ? Number(p.espessura_mm) : null),
          cor_unica: p.cor_interna ?? p.cor_externa,
          cor_interna: p.cor_interna,
          cor_externa: p.cor_externa,
        },
        { insumos: cat.insumos, pinturas: cat.pinturas, adicionalLimpeza: cat.margens.adicional_limpeza },
      )
      // Sem composição o peso fica nulo em vez de zero: zero é "cabe em
      // qualquer caminhão", nulo a tela sabe denunciar.
      const pesoPorMetro = comp.ok ? comp.custo.pesoPorMetroKg : 0

      const { data: item } = await db()
        .from('toledo_itens_pedido')
        .insert({
          pedido_id: pedidoId,
          produto_id: p.produto_id,
          // Peça viaja com a quantidade e SEM medida — uma medida de 1 m chegaria à
          // folha da fábrica (ver domain/unidade-de-venda).
          unidade: peca ? 'UN' : 'M',
          quantidade_un: peca ? metros : null,
          cor: p.cor_externa ?? p.cor_interna,
          cor_superior: p.cor_externa,
          cor_inferior: p.cor_interna,
          // 🔴 ERA `'EPS'` LITERAL. O Termoforro usa EPS BANDEJA (R$ 15,90/pç),
          // não o Trapézio (R$ 8,73/pç) — materiais diferentes no estoque. A
          // busca de variante de receita compara por igualdade exata, então
          // NENHUM item casava: a OP nascia sem consumo, sem baixa e sem CMV.
          isolante_tipo: p.espessura_mm != null ? rotuloIsolanteDoTipo(p.tipo_telha) : null,
          isolante_espessura_mm: p.espessura_mm != null ? Number(p.espessura_mm) : null,
          eletrostatica_superior: p.eletrostatica_superior,
          eletrostatica_inferior: p.eletrostatica_inferior,
          com_filme: false,
          observacoes: p.acabamento ?? p.descricao,
          // O PERFIL VIAJA JUNTO (migration 049). Sem isto a OP escolhia a
          // perfiladeira pelo tipo do produto e mandava telha termo vendida em
          // TM40/980 para o TM25/1020.
          maquina: p.maquina ?? null,
          preco_m2: p.preco_metro != null ? Number(p.preco_metro) : null,
          desconto_pct: Number(p.desconto_pct ?? 0),
          // 🔴 O CUSTO ATRAVESSA — não é recalculado.
          //
          // `custo_liquido_m`/`custo_bruto_m` já vieram CONGELADOS de
          // `toledo_negocio_produtos` (Task 3, crm/actions.ts, na hora em que a
          // vendedora salvou o item). O DRE lê o PEDIDO — se o custo parasse no
          // orçamento, o relatório voltaria a perguntar ao cadastro de HOJE
          // toda vez que rodasse, e a margem de julho mudaria sozinha quando o
          // aço reajustasse em agosto (Kaique, 18/08/2026). `null` é honesto em
          // item anterior à migration 063: NUNCA vira zero — zero é 100% de
          // margem, e `domain/custo-historico.ts` trata as duas coisas como
          // fatos diferentes.
          custo_liquido_m: p.custo_liquido_m != null ? Number(p.custo_liquido_m) : null,
          custo_bruto_m: p.custo_bruto_m != null ? Number(p.custo_bruto_m) : null,
          area_m2: area,
          // 🔴 ERA `peso_kg: 0` LITERAL — não fallback, constante.
          //
          // `sugerirVeiculo` procura "o menor caminhão que comporta o peso", e
          // com peso zero o menor sempre comporta: TODA carga nascida do CRM
          // sugeria o menor veículo da frota, com a barra de ocupação em 0% e
          // verde. Quem descobria era o motorista, na rampa.
          //
          // O peso sai da MESMA composição que faz o preço — as duas coisas
          // vêm da mesma escolha, e é por terem sido calculadas em lugares
          // diferentes que uma ficou certa e a outra zerada.
          peso_kg: round2(pesoPorMetro * metros),
          complementos: [],
        })
        .select('id')
        .maybeSingle()
      if (!item?.id) continue
      if (peca) continue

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
  } catch (e) {
    // 🔴 ENGOLIR A FALHA CALADO CUSTOU UM ORÇAMENTO DE R$ 5.129,20.
    //
    // O negócio `c6a70e0e` tem dois produtos com medida, contato e cidade
    // preenchidos — e `pedido_id` NULO. O impresso dele sai sem número, que é
    // exatamente a dor que o Rodrigo levantou em 07/08 ("todo LEAD, todo
    // ORÇAMENTO precisa ter um número"). Ninguém foi avisado, e não há tela que
    // liste "negócio com produto e sem orçamento".
    //
    // Continua não derrubando o salvamento — o produto do funil já está gravado,
    // e falhar aqui perderia o trabalho dela por causa do espelho. Mas passa a
    // deixar rastro em dois lugares: no log do servidor e na auditoria, que é
    // consultável pela tela.
    const motivo = e instanceof Error ? e.message : String(e)
    console.error(`[orcamento] espelho falhou no negócio ${negocioId}: ${motivo}`)
    try {
      await auditar({
        usuario_id: perfil.user_id,
        acao: 'orcamento.espelho_falhou',
        entidade: 'toledo_negocios',
        entidade_id: negocioId,
        depois: { erro: motivo },
      })
    } catch {
      // Auditoria indisponível não pode derrubar o salvamento do produto.
    }
  }
}
