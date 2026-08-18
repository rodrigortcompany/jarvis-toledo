// Ferramentas do Luizinho (ADENDO A5) — consulta curada ao banco.
// Cada ferramenta é uma query parametrizada: NÃO existe SQL livre. Uma única
// grava (criar_lead), e ela reusa as funções da tela, com as travas delas.
// Escopo v1 = dados que já existem (Fase 1 + Fase 2 CRM). Logística/rota/veículos
// entram como novas ferramentas quando a Fase 3 chegar (ver docs/LUIS.md).
import 'server-only'
import { db } from '@/lib/data'
import { areaDaAcao, descreverMudanca, rotuloAcao } from '@/domain/auditoria'
import { ETAPAS } from '@/domain/crm'
import { casaMaterial, montarPlanoInterno, type ConsumoDeOP } from '@/domain/producao-interna'
import { dataPorExtenso } from '@/domain/entrega'
import { montarRascunho, type RascunhoOrcamento } from '@/domain/rascunho-orcamento'
import { criarNegocio, adicionarProdutoNegocio } from '@/app/painel/crm/actions'
import { donoObrigatorio, podeUsarFerramenta, TELAS_DA_FERRAMENTA } from '@/domain/luis-permissoes'

// ── Tipos do protocolo (formato da Messages API da Anthropic) ─────────────
export interface FerramentaDef {
  name: string
  description: string
  input_schema: {
    type: 'object'
    properties: Record<string, unknown>
    required?: string[]
  }
}

/**
 * Quem está perguntando. Vem SEMPRE da sessão do servidor — nunca do corpo da
 * requisição nem do histórico da conversa.
 *
 * Precisa do `user_id`, não só do papel: autorizar por papel responde "esta
 * pessoa pode ver funil?", mas não responde "QUAL funil". Sem o id, o Luís
 * virava atalho pra ler a carteira das colegas — exatamente o que a regra no
 * topo de domain/luis-permissoes.ts proíbe.
 */
export interface EscopoLuis {
  papel: string
  user_id: string
  /** Telas resolvidas da pessoa (usuário > cargo > papel). */
  telas: string[]
}

type Handler = (input: Record<string, unknown>, escopo: EscopoLuis) => Promise<unknown>



// Data de "hoje" no fuso da fábrica (sem aritmética manual — CONVENTIONS 8).
function hojeSP(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
}

const s = (v: unknown): string | undefined => {
  const t = typeof v === 'string' ? v.trim() : ''
  return t ? t : undefined
}
const n = (v: unknown): number | undefined => {
  const x = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN
  return Number.isFinite(x) ? x : undefined
}
const CAP = 40 // teto de linhas por lista (transparente: devolve `truncado`)

/**
 * Carimba ORÇAMENTO ou PEDIDO na linha antes de entregar ao modelo.
 *
 * Mandar `liberado_em` cru obriga o modelo a deduzir "null = orçamento" — e ele
 * não deduz de forma confiável: perguntado "quantos pedidos estão sem
 * pagamento?", listou dois ORÇAMENTOS chamando os dois de pedido. Dado
 * ambíguo vira resposta errada com a mesma confiança de uma certa.
 *
 * A regra do Rodrigo (30/07) é categórica: o Luizinho nunca chama de pedido o
 * que ainda não foi liberado, e nunca cria pedido — cria orçamento.
 */
function rotularDocumento<T extends { liberado_em?: string | null }>(row: T): T & { documento: 'ORÇAMENTO' | 'PEDIDO' } {
  return { ...row, documento: row.liberado_em ? 'PEDIDO' : 'ORÇAMENTO' }
}

// Resolve nomes → ids (busca aproximada), p/ filtros por "cliente"/"vendedor"/"máquina".
async function idsPorNome(tabela: string, coluna: string, id: string, busca: string): Promise<string[]> {
  const { data } = await db().from(tabela).select(id).ilike(coluna, `%${busca}%`).limit(50)
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((r) => String(r[id]))
}

/**
 * Anexa ao lead o produto que foi ditado.
 *
 * ⚠️ NÃO DEFINE PREÇO, e isso é decisão, não preguiça: na matriz o preço muda
 * por COR e por MÁQUINA — só "TELHA SEMI TERMO" tem 12 linhas, de R$ 68 a
 * R$ 91 o metro. Escolher uma delas a partir de um áudio que não disse a cor
 * seria inventar número, que é a única coisa que o Luizinho não pode fazer.
 * O produto entra com as MEDIDAS (que é o trabalho chato) e a vendedora fecha
 * o preço na tela, onde rodam a cascata, o valor mínimo e a alçada.
 */
async function anexarProdutoDitado(
  negocioId: string,
  rascunho: RascunhoOrcamento,
): Promise<{ ok: boolean; motivo?: string }> {
  const tipo = rascunho.produto.tipo
  let produtoId: string | null = null
  if (tipo) {
    const { data } = await db().from('toledo_produtos').select('id').eq('tipo', tipo).eq('ativo', true).limit(2)
    if (data?.length === 1) produtoId = data[0].id as string
  }

  const r: { ok: true; id: string } | { ok: false; erro: string } = await adicionarProdutoNegocio({
    negocio_id: negocioId,
    produto_id: produtoId,
    // Sem produto único no catálogo, guarda o que foi dito em vez de escolher
    // um parecido — a vendedora troca pelo certo em um clique.
    descricao: produtoId ? null : (tipo ?? 'Produto a definir (ditado)'),
    acabamento: null,
    medidas: rascunho.medidas.map((m) => ({
      quantidade: m.quantidade,
      comprimento_m: m.comprimento_m,
      pingadeira: false,
      tamanho_pingadeira_cm: null,
    })),
    preco_metro: null,
    desconto_pct: 0,
    tipo_telha: tipo,
    maquina: rascunho.produto.maquina ?? null,
    espessura_mm: rascunho.produto.espessura_mm ?? null,
    cor_interna: rascunho.produto.cor_interna ?? null,
    cor_externa: rascunho.produto.cor_externa ?? null,
  })
  if (!r.ok) return { ok: false, motivo: r.erro }
  return { ok: true, motivo: 'o produto entrou com as medidas, mas SEM preço — falta definir cor e máquina pra fechar o valor' }
}

// ══════════════════════════════════════════════════════════════════════════
// REGISTRO DE FERRAMENTAS
// ══════════════════════════════════════════════════════════════════════════
const REGISTRO: Record<string, { def: FerramentaDef; executar: Handler }> = {
  // ── Panorama geral (a pergunta "como estamos hoje?") ────────────────────
  resumo_operacional: {
    def: {
      name: 'resumo_operacional',
      description:
        'Panorama geral do dia: pedidos por status de pagamento, produção (OPs) por status, máquinas fora de operação, materiais com estoque baixo e funil comercial por etapa. Use quando a pergunta for ampla ("como estamos", "resumo", "situação geral").',
      input_schema: { type: 'object', properties: {} },
    },
    executar: async () => {
      const [ped, ops, maq, mat, neg] = await Promise.all([
        db().from('toledo_pedidos').select('status_pagamento, prioridade, valor_total, liberado_em').limit(1000),
        db().from('toledo_ordens_producao').select('status').limit(1000),
        db().from('toledo_maquinas').select('nome, status_operacional, status_motivo').eq('ativo', true).limit(200),
        db().from('toledo_materiais').select('nome, categoria, unidade, estoque_atual, min_kg, min_bobinas').eq('ativo', true).limit(500),
        db().from('toledo_negocios').select('etapa, valor_estimado').limit(1000),
      ])
      const pedidos = ped.data ?? []
      const porPag = { PENDENTE: 0, PARCIAL: 0, PAGO: 0 } as Record<string, number>
      // "Como estamos hoje" tem que responder sobre PEDIDO (liberado). Somar a
      // tabela inteira punha orçamento não aprovado no total e no valor em
      // aberto — número que o dono repetiria numa reunião.
      const liberados = pedidos.filter((p) => p.liberado_em != null)
      const orcamentosAbertos = pedidos.length - liberados.length
      let valorAberto = 0
      for (const p of liberados) {
        porPag[p.status_pagamento] = (porPag[p.status_pagamento] ?? 0) + 1
        if (p.status_pagamento !== 'PAGO') valorAberto += Number(p.valor_total ?? 0)
      }
      const porOp = { PENDENTE: 0, EM_PRODUCAO: 0, FINALIZADO: 0 } as Record<string, number>
      for (const o of ops.data ?? []) porOp[o.status] = (porOp[o.status] ?? 0) + 1
      const maquinasFora = (maq.data ?? [])
        .filter((m) => m.status_operacional !== 'OPERANDO')
        .map((m) => ({ nome: m.nome, status: m.status_operacional, motivo: m.status_motivo }))
      const estoqueBaixo = (mat.data ?? [])
        .filter((m) => m.min_kg != null && Number(m.estoque_atual) < Number(m.min_kg))
        .map((m) => ({ nome: m.nome, categoria: m.categoria, estoque: Number(m.estoque_atual), minimo_kg: Number(m.min_kg), unidade: m.unidade }))
      const funil: Record<string, { qtd: number; valor_estimado: number }> = {}
      for (const g of neg.data ?? []) {
        const e = g.etapa as string
        funil[e] = funil[e] ?? { qtd: 0, valor_estimado: 0 }
        funil[e].qtd++
        funil[e].valor_estimado += Number(g.valor_estimado ?? 0)
      }
      return {
        pedidos: {
          total: liberados.length,
          por_pagamento: porPag,
          prioritarios: liberados.filter((p) => p.prioridade).length,
          valor_em_aberto: valorAberto,
        },
        orcamentos_aguardando_liberacao: orcamentosAbertos,
        producao_ops: porOp,
        maquinas_fora_de_operacao: maquinasFora,
        materiais_estoque_baixo: estoqueBaixo,
        funil_comercial: funil,
        _nota:
          'Valores em R$; metragem em m². "pedidos" conta SÓ os liberados pelo financeiro; ' +
          'orçamento não aprovado está em orcamentos_aguardando_liberacao e não é pedido. ' +
          'Gate p/ produção = pedido PAGO **e** liberado pelo financeiro.',
      }
    },
  },

  // ── Pedidos ─────────────────────────────────────────────────────────────
  buscar_pedidos: {
    def: {
      name: 'buscar_pedidos',
      description:
        'Lista pedidos com filtros. Use p/ "pedidos sem pagamento", "pedidos prioritários", "pedidos do cliente X", "pedidos importados por PDF". Para o detalhe completo de UM pedido use detalhe_pedido.',
      input_schema: {
        type: 'object',
        properties: {
          status_pagamento: { type: 'string', enum: ['PENDENTE', 'PARCIAL', 'PAGO'], description: 'Filtra por status de pagamento.' },
          prioridade: { type: 'boolean', description: 'true = só pedidos marcados prioritários.' },
          origem: { type: 'string', enum: ['CRM', 'MANUAL', 'IMPORTADO_PDF'], description: 'Origem do pedido.' },
          cliente: { type: 'string', description: 'Parte do nome do cliente.' },
          limite: { type: 'number', description: 'Máx. de linhas (padrão 25, teto 40).' },
        },
      },
    },
    executar: async (i, escopo) => {
      // 🔴 A VENDEDORA FICA PRESA NA PRÓPRIA CARTEIRA (auditoria de 17/08/2026).
      // Sem isto, "lista os pedidos pendentes" devolvia a base comercial da
      // empresa inteira — cliente, telefone, endereço e valor de negócio que
      // não é dela. Mesma regra que `funil_crm` já aplicava; pedidos ficou pra
      // trás. Gestão (pcp, financeiro, admin) continua vendo tudo.
      const dono = donoObrigatorio(escopo.papel, escopo.user_id)
      let q = db()
        .from('toledo_pedidos')
        // liberado_em é o que separa ORÇAMENTO de PEDIDO. Sem trazer a coluna,
        // a instrução do system prompt ("se não foi liberado, chame de
        // orçamento") é inexequível e ele chama tudo de pedido.
        .select('numero, valor_produtos, valor_frete, valor_total, status_pagamento, prioridade, origem, previsao_producao, previsao_entrega, criado_em, liberado_em, cliente:cliente_id(nome)')
        .order('criado_em', { ascending: false })
      if (dono) q = q.eq('vendedor_id', dono)
      if (s(i.status_pagamento)) q = q.eq('status_pagamento', s(i.status_pagamento)!)
      if (typeof i.prioridade === 'boolean') q = q.eq('prioridade', i.prioridade)
      if (s(i.origem)) q = q.eq('origem', s(i.origem)!)
      if (s(i.cliente)) {
        const ids = await idsPorNome('toledo_clientes', 'nome', 'id', s(i.cliente)!)
        if (ids.length === 0) return { pedidos: [], total: 0, _nota: 'Nenhum cliente com esse nome.' }
        q = q.in('cliente_id', ids)
      }
      const limite = Math.min(n(i.limite) ?? 25, CAP)
      const { data, error } = await q.limit(limite + 1)
      if (error) return { erro: error.message }
      const rows = (data ?? []).map(rotularDocumento)
      const truncado = rows.length > limite
      return {
        registros: rows.slice(0, limite),
        total: rows.slice(0, limite).length,
        truncado,
        _nota:
          'Cada registro tem "documento": ORÇAMENTO ou PEDIDO. Chame cada um pelo que ele é — ' +
          'orçamento NÃO é pedido. Se a pessoa perguntou "pedidos" e a lista tem orçamento, diga a diferença.',
      }
    },
  },

  detalhe_pedido: {
    def: {
      name: 'detalhe_pedido',
      description: 'Detalhe completo de um pedido pelo NÚMERO: cliente, endereço, itens (produto, área m², peso, cor, isolante), status de pagamento e as ordens de produção (OP) ligadas.',
      input_schema: { type: 'object', properties: { numero: { type: 'number', description: 'Número do pedido (ex.: 10023).' } }, required: ['numero'] },
    },
    executar: async (i, escopo) => {
      const numero = n(i.numero)
      if (numero == null) return { erro: 'Informe o número do pedido.' }
      const { data: p } = await db()
        .from('toledo_pedidos')
        .select('id, numero, vendedor_id, status_pagamento, prioridade, origem, valor_produtos, valor_frete, valor_total, previsao_producao, previsao_entrega, liberado_em, cliente_retira, observacoes, cliente:cliente_id(nome, telefones), endereco:endereco_entrega_id(logradouro, numero, bairro, cidade, uf), vendedor:vendedor_id(nome)')
        .eq('numero', numero)
        .maybeSingle()
      if (!p) return { erro: `Nº ${numero} não encontrado.` }
      // 🔴 DOCUMENTO DE OUTRA CARTEIRA RESPONDE COMO INEXISTENTE, palavra por
      // palavra. "Sem permissão" seria um oráculo: já confirmaria que o número
      // existe, e daí basta varrer a numeração pra mapear a empresa.
      const dono = donoObrigatorio(escopo.papel, escopo.user_id)
      if (dono && (p as { vendedor_id?: string | null }).vendedor_id !== dono) {
        return { erro: `Nº ${numero} não encontrado.` }
      }
      const [{ data: itens }, { data: ops }] = await Promise.all([
        db().from('toledo_itens_pedido').select('cor, isolante_tipo, isolante_espessura_mm, pintura_face, pintura_cor, com_filme, area_m2, peso_kg, desconto_pct, produto:produto_id(nome, tipo)').eq('pedido_id', p.id).limit(60),
        db().from('toledo_ordens_producao').select('status, entrada_ts, finalizado_ts, maquina:maquina_id(nome, status_operacional)').eq('pedido_id', p.id).limit(20),
      ])
      const area = (itens ?? []).reduce((a, it) => a + Number(it.area_m2 ?? 0), 0)
      const peso = (itens ?? []).reduce((a, it) => a + Number(it.peso_kg ?? 0), 0)
      const doc = rotularDocumento(p as { liberado_em?: string | null })
      return {
        registro: doc,
        itens: itens ?? [],
        ordens_producao: ops ?? [],
        totais: { area_m2: area, peso_kg: peso },
        _nota: `Este registro é um ${doc.documento}. Chame-o assim — orçamento não é pedido.`,
      }
    },
  },

  // ── Produção (OPs) ────────────────────────────────────────────────────────
  producao_ops: {
    def: {
      name: 'producao_ops',
      description: 'Lista ordens de produção (OP) com status, pedido e máquina. Use p/ "o que está em produção", "OPs pendentes", "o que a máquina X está fazendo".',
      input_schema: {
        type: 'object',
        properties: {
          status: { type: 'string', enum: ['PENDENTE', 'EM_PRODUCAO', 'FINALIZADO'], description: 'Filtra por status da OP.' },
          maquina: { type: 'string', description: 'Parte do nome da máquina.' },
        },
      },
    },
    executar: async (i) => {
      let q = db()
        .from('toledo_ordens_producao')
        .select('status, entrada_ts, finalizado_ts, created_at, pedido:pedido_id(numero), maquina:maquina_id(nome, status_operacional)')
        .order('created_at', { ascending: false })
      if (s(i.status)) q = q.eq('status', s(i.status)!)
      if (s(i.maquina)) {
        const ids = await idsPorNome('toledo_maquinas', 'nome', 'id', s(i.maquina)!)
        if (ids.length === 0) return { ops: [], total: 0, _nota: 'Nenhuma máquina com esse nome.' }
        q = q.in('maquina_id', ids)
      }
      const { data, error } = await q.limit(CAP + 1)
      if (error) return { erro: error.message }
      const rows = data ?? []
      return { ops: rows.slice(0, CAP), total: Math.min(rows.length, CAP), truncado: rows.length > CAP }
    },
  },

  // ── Máquinas + status operacional (ADENDO A1) ──────────────────────────────
  maquinas: {
    def: {
      name: 'maquinas',
      description: 'Lista máquinas com status operacional (OPERANDO/PARADA/MANUTENCAO/QUEBRADA), motivo, desde quando, modelos que fabrica e capacidade. Use p/ "máquinas paradas", "que máquina faz Trapézio 40".',
      input_schema: {
        type: 'object',
        properties: { status_operacional: { type: 'string', enum: ['OPERANDO', 'PARADA', 'MANUTENCAO', 'QUEBRADA'], description: 'Filtra pelo status.' } },
      },
    },
    executar: async (i) => {
      let q = db().from('toledo_maquinas').select('nome, status_operacional, status_motivo, status_desde, tipos_produto, largura_bobina_aceita, capacidade_m2_dia, ativo').order('nome')
      if (s(i.status_operacional)) q = q.eq('status_operacional', s(i.status_operacional)!)
      const { data, error } = await q.limit(CAP + 1)
      if (error) return { erro: error.message }
      const rows = data ?? []
      return { maquinas: rows.slice(0, CAP), total: Math.min(rows.length, CAP), truncado: rows.length > CAP, _nota: 'Máquina QUEBRADA ou em MANUTENCAO não recebe OP nova.' }
    },
  },

  // ── Estoque de matéria-prima ───────────────────────────────────────────────
  estoque_materiais: {
    def: {
      name: 'estoque_materiais',
      description: 'Estoque de matéria-prima (bobinas, isolantes, cola, filme). Use p/ "estoque de bobina", "o que está acabando", "quanto de cola temos". Marca `baixo` quando abaixo do mínimo.',
      input_schema: {
        type: 'object',
        properties: {
          categoria: { type: 'string', enum: ['BOBINA', 'ISOLANTE', 'COLA', 'FILME', 'OUTRO'], description: 'Filtra por categoria.' },
          busca: { type: 'string', description: 'Parte do nome do material.' },
          apenas_baixo: { type: 'boolean', description: 'true = só os que estão abaixo do estoque mínimo.' },
        },
      },
    },
    executar: async (i) => {
      let q = db().from('toledo_materiais').select('nome, categoria, unidade, estoque_atual, min_kg, min_bobinas, custo_medio').eq('ativo', true).order('categoria')
      if (s(i.categoria)) q = q.eq('categoria', s(i.categoria)!)
      if (s(i.busca)) q = q.ilike('nome', `%${s(i.busca)}%`)
      const { data, error } = await q.limit(200)
      if (error) return { erro: error.message }
      let rows = (data ?? []).map((m) => ({
        nome: m.nome,
        categoria: m.categoria,
        unidade: m.unidade,
        estoque_atual: Number(m.estoque_atual),
        minimo_kg: m.min_kg != null ? Number(m.min_kg) : null,
        minimo_bobinas: m.min_bobinas != null ? Number(m.min_bobinas) : null,
        baixo: m.min_kg != null && Number(m.estoque_atual) < Number(m.min_kg),
      }))
      if (i.apenas_baixo === true) rows = rows.filter((m) => m.baixo)
      return { materiais: rows.slice(0, CAP), total: Math.min(rows.length, CAP), truncado: rows.length > CAP, _nota: 'Peso da carga depende de peso_kg por unidade da bobina.' }
    },
  },

  // ── Catálogo de produtos + preço vigente ──────────────────────────────────
  catalogo_produtos: {
    def: {
      name: 'catalogo_produtos',
      description: 'Catálogo de produtos (telhas/painéis) com tipo, largura útil, comprimento máximo e o preço/m² vigente. Use p/ "quanto custa o Sanduíche", "qual a largura do Trapézio 40".',
      input_schema: { type: 'object', properties: { busca: { type: 'string', description: 'Parte do nome do produto.' } } },
    },
    executar: async (i) => {
      let q = db()
        .from('toledo_produtos')
        .select('nome, tipo, largura_util_m, comprimento_max_m, ativo, precos:toledo_tabela_preco(preco_m2, vigencia_inicio, vigencia_fim)')
        .eq('ativo', true)
        .order('nome')
      if (s(i.busca)) q = q.ilike('nome', `%${s(i.busca)}%`)
      const { data, error } = await q.limit(CAP)
      if (error) return { erro: error.message }
      const hoje = hojeSP()
      const produtos = (data ?? []).map((p) => {
        const vigentes = ((p.precos as { preco_m2: number; vigencia_inicio: string; vigencia_fim: string | null }[]) ?? [])
          .filter((v) => v.vigencia_inicio <= hoje && (v.vigencia_fim == null || v.vigencia_fim >= hoje))
          .sort((a, b) => (a.vigencia_inicio < b.vigencia_inicio ? 1 : -1))
        return {
          nome: p.nome,
          tipo: p.tipo,
          largura_util_m: Number(p.largura_util_m),
          comprimento_max_m: Number(p.comprimento_max_m),
          preco_m2_vigente: vigentes[0]?.preco_m2 ?? null,
        }
      })
      return { produtos }
    },
  },

  // ── Funil comercial / CRM ──────────────────────────────────────────────────
  funil_crm: {
    def: {
      name: 'funil_crm',
      description: 'Funil comercial: negócios por etapa e por vendedora, e as TAREFAS em atraso/para hoje. Use p/ "quantos negócios em negociação", "funil da Maria", "quais tarefas estão para hoje".',
      input_schema: {
        type: 'object',
        properties: {
          vendedor: { type: 'string', description: 'Parte do nome da vendedora.' },
          etapa: { type: 'string', enum: ETAPAS.map((e) => e.valor), description: 'Filtra por etapa.' },
          tarefas_hoje: { type: 'boolean', description: 'true = retorna as tarefas em aberto com prazo até hoje.' },
        },
      },
    },
    executar: async (i, escopo) => {
      // Vendedora fica presa na própria carteira, e o parâmetro `vendedor`
      // é IGNORADO — senão bastava pedir "o funil da Maria". Gestão (pcp,
      // financeiro, admin) continua vendo tudo e podendo filtrar por nome.
      const dono = donoObrigatorio(escopo.papel, escopo.user_id)
      let vendedorIds: string[] | null = dono ? [dono] : null
      if (!dono && s(i.vendedor)) {
        vendedorIds = await idsPorNome('toledo_profiles', 'nome', 'user_id', s(i.vendedor)!)
        if (vendedorIds.length === 0) return { _nota: 'Nenhuma vendedora com esse nome.' }
      }
      if (i.tarefas_hoje === true) {
        // `!inner` é obrigatório pra poder filtrar por coluna do negócio
        // embutido — mesmo padrão da tela em painel/crm/tarefas.
        let tq = db()
          .from('toledo_atividades_crm')
          .select('texto, data_tarefa, tipo, negocio:negocio_id!inner(contato_nome, etapa, vendedor_id, vendedor:vendedor_id(nome), cliente:cliente_id(nome))')
          .eq('tipo', 'TAREFA')
          .eq('concluida', false)
          .lte('data_tarefa', hojeSP())
          .order('data_tarefa', { ascending: true })
        // Antes o filtro por vendedora era CALCULADO e jogado fora neste ramo:
        // "quais tarefas pra hoje" devolvia a agenda da equipe inteira, com o
        // texto livre da anotação de negociação junto.
        if (vendedorIds) tq = tq.in('negocio.vendedor_id', vendedorIds)
        const { data, error } = await tq.limit(CAP + 1)
        if (error) return { erro: error.message }
        return { tarefas: (data ?? []).slice(0, CAP), total: Math.min((data ?? []).length, CAP), truncado: (data ?? []).length > CAP }
      }
      let q = db().from('toledo_negocios').select('etapa, tipo_funil, valor_estimado, contato_nome, cidade, atualizado_em, vendedor:vendedor_id(nome), cliente:cliente_id(nome)').order('atualizado_em', { ascending: false })
      if (s(i.etapa)) q = q.eq('etapa', s(i.etapa)!)
      if (vendedorIds) q = q.in('vendedor_id', vendedorIds)
      const { data, error } = await q.limit(200)
      if (error) return { erro: error.message }
      const rows = data ?? []
      const porEtapa: Record<string, { qtd: number; valor_estimado: number }> = {}
      for (const g of rows) {
        porEtapa[g.etapa] = porEtapa[g.etapa] ?? { qtd: 0, valor_estimado: 0 }
        porEtapa[g.etapa].qtd++
        porEtapa[g.etapa].valor_estimado += Number(g.valor_estimado ?? 0)
      }
      return { por_etapa: porEtapa, negocios: rows.slice(0, CAP), truncado: rows.length > CAP }
    },
  },

  // ── Equipe / perfis ────────────────────────────────────────────────────────
  equipe: {
    def: {
      name: 'equipe',
      description: 'Lista as pessoas cadastradas no sistema e seus papéis (admin, vendedor, pcp, producao, logistica, motorista, financeiro). Use p/ "quem são as vendedoras", "quem é o PCP".',
      input_schema: {
        type: 'object',
        properties: { papel: { type: 'string', enum: ['admin', 'vendedor', 'pcp', 'producao', 'logistica', 'motorista', 'financeiro'], description: 'Filtra por papel.' } },
      },
    },
    executar: async (i) => {
      let q = db().from('toledo_profiles').select('nome, papel, ativo').order('nome')
      if (s(i.papel)) q = q.eq('papel', s(i.papel)!)
      const { data, error } = await q.limit(100)
      if (error) return { erro: error.message }
      return { pessoas: data ?? [] }
    },
  },

  // ── Criar o LEAD no funil (ÚNICA ferramenta que GRAVA) ──────────────────
  //
  // Rodrigo (29/07/2026): "o orçamento deveria → CRIAR LEAD no kanban leads
  // Comercial → adicionar produtos, nome cliente, whatsapp e só isso".
  // Antes o Luizinho só montava um rascunho e a pessoa clicava pra criar; ele
  // pediu o caminho direto.
  //
  // ⚠️ É o único ponto de ESCRITA do Luizinho, e é de propósito o mais barato
  // possível: cria um LEAD na primeira coluna e anexa produto. Não move etapa,
  // não fecha venda, não gera pedido, não toca em dinheiro recebido. Se um dia
  // um texto malicioso vindo do banco convencer o modelo a chamar isto sem
  // motivo, o estrago é um card a mais no funil — não um pedido em produção.
  //
  // As travas continuam valendo porque quem grava são as MESMAS funções da
  // tela (criarNegocio / adicionarProdutoNegocio): alçada de desconto, valor
  // mínimo e escopo por vendedora rodam lá dentro, não aqui.
  criar_lead: {
    def: {
      name: 'criar_lead',
      description:
        'CRIA um lead no funil comercial com os produtos ditados. Use quando pedirem "crie um orçamento", "monta um orçamento pra fulano", "cadastra um lead", "faz um orçamento de X telhas". Passe o que a pessoa falou, SEM converter medida. Exige o nome do cliente.',
      input_schema: {
        type: 'object',
        properties: {
          nome_cliente: { type: 'string', description: 'Nome do cliente ou do lead, como foi dito. Obrigatório.' },
          telefone: { type: 'string', description: 'WhatsApp/telefone em qualquer formato.' },
          cidade: { type: 'string' },
          descricao_produto: {
            type: 'string',
            description: 'O produto como foi dito, ex.: "sanduíche termoacústica sem pintura", "telha simples".',
          },
          espessura_mm: { type: 'number', description: 'EPS em mm (30 ou 50), se disser.' },
          itens: {
            type: 'array',
            description: 'Medidas ditadas. Passe EXATAMENTE como falado, sem converter — a conversão é feita aqui.',
            items: {
              type: 'object',
              properties: {
                quantidade: { type: 'string', description: 'Ex.: "10", "dez telhas".' },
                comprimento: { type: 'string', description: 'Ex.: "2,23", "2.23 cm", "seis metros".' },
              },
            },
          },
        },
        required: ['nome_cliente'],
      },
    },
    executar: async (i, escopo) => {
      const nome = s(i.nome_cliente)
      if (!nome) return { erro: 'Preciso do nome do cliente pra criar o lead. Pergunte e tente de novo.' }

      // Interpreta o ditado com o MESMO domínio testado que alimentava o
      // rascunho (medidas, unidade, telefone, o que faltou).
      let clienteId: string | null = null
      let clienteAchado: string | null = null
      const { data: achados } = await db().from('toledo_clientes').select('id, nome').ilike('nome', `%${nome}%`).limit(2)
      if (achados?.length === 1) {
        clienteId = achados[0].id as string
        clienteAchado = achados[0].nome as string
      }

      const rascunho = montarRascunho({
        nome,
        telefone: s(i.telefone),
        cidade: s(i.cidade),
        cliente_id: clienteId,
        descricaoProduto: s(i.descricao_produto),
        espessura_mm: n(i.espessura_mm) ?? null,
        itens: Array.isArray(i.itens) ? (i.itens as { quantidade?: unknown; comprimento?: unknown }[]) : [],
      })

      // ANTI-DUPLICATA: ditar duas vezes não pode virar dois cards. Procura um
      // negócio ABERTO do mesmo telefone antes de criar.
      const tel = rascunho.cliente.telefone
      if (tel) {
        const { data: jaTem } = await db()
          .from('toledo_negocios')
          .select('id, contato_nome, etapa')
          .eq('contato_telefone', tel)
          .not('etapa', 'in', '(VENDIDO,PERDIDO)')
          .limit(1)
        if (jaTem && jaTem.length > 0) {
          return {
            ja_existe: true,
            negocio_id: jaTem[0].id,
            etapa: jaTem[0].etapa,
            instrucao_para_voce: `Já existe um lead aberto para esse telefone (${jaTem[0].contato_nome ?? 'sem nome'}, etapa ${jaTem[0].etapa}). NÃO criei outro. Diga isso e pergunte se é pra abrir o que já existe.`,
          }
        }
      }

      const criado = await criarNegocio({
        cliente: clienteId
          ? { id: clienteId }
          : { contato: { nome, telefone: rascunho.cliente.telefone } },
        vendedor_id: escopo.papel === 'vendedor' ? escopo.user_id : null,
        tipo_funil: 'NOVO',
        origem: 'Luizinho (ditado)',
        cidade: rascunho.cliente.cidade,
      })
      if (!criado.ok) return { erro: criado.erro }

      // Produto: só anexa se houver medida. Sem medida não existe orçamento —
      // e inventar quantidade seria pior que deixar em branco.
      const problemasProduto: string[] = []
      let produtoAnexado = false
      if (rascunho.medidas.length > 0) {
        const r = await anexarProdutoDitado(criado.id, rascunho)
        produtoAnexado = r.ok
        if (!r.ok && r.motivo) problemasProduto.push(r.motivo)
      } else {
        problemasProduto.push('nenhuma medida foi entendida, então o lead ficou sem produto')
      }

      const interpretadas = rascunho.medidas.filter((m) => m.interpretado).map((m) => m.dito).filter(Boolean)

      return {
        criado: true,
        negocio_id: criado.id,
        link: `/painel/crm/${criado.id}`,
        cliente: { nome, telefone: rascunho.cliente.telefone, cidade: rascunho.cliente.cidade },
        ...(clienteAchado ? { vinculado_a_cliente_existente: clienteAchado } : {}),
        medidas: rascunho.medidas.map((m) => ({ quantidade: m.quantidade, comprimento_m: m.comprimento_m })),
        produto_anexado: produtoAnexado,
        ...(interpretadas.length ? { medidas_interpretadas: interpretadas } : {}),
        ...(problemasProduto.length ? { pendencias: problemasProduto } : {}),
        ...(rascunho.faltando.length ? { faltando: rascunho.faltando } : {}),
        instrucao_para_voce:
          'CONFIRME em voz o que foi criado: nome do cliente, telefone e as medidas. Se alguma medida veio em "medidas_interpretadas", avise que você deduziu a unidade e peça conferência. Liste o que está em "pendencias" e "faltando" dizendo em que tela se completa. Diga que o lead JÁ está no funil, na coluna Lead.',
      }
    },
  },

  // ── Cores e preço de pintura ───────────────────────────────────────────
  // Buraco achado testando em produção: as cores foram importadas na v3.9 mas
  // NENHUMA ferramenta lia elas. O Luís respondia "não encontrei preço" para uma
  // cor que está cadastrada — errado e confiante.
  cores_precos: {
    def: {
      name: 'cores_precos',
      description:
        'Cores disponíveis e o preço da pintura. Use para "quanto custa pintura eletrostática amarelo", "quais cores tem", "qual cor é mais barata", "tem azul?". Cobre as pré-pintadas (bobina colorida de fábrica) e as eletrostáticas (pintura aplicada, cobrada por m² de face).',
      input_schema: {
        type: 'object',
        properties: {
          cor: { type: 'string', description: 'Nome ou parte do nome da cor, ex.: "amarelo", "cinza".' },
          tipo: {
            type: 'string',
            enum: ['PP', 'NATURAL', 'ELETROSTATICA'],
            description: 'PP = pré-pintada · NATURAL = galvalume sem pintura · ELETROSTATICA = pintura aplicada.',
          },
        },
      },
    },
    executar: async (i) => {
      let q = db()
        .from('toledo_cores')
        .select('nome, tipo, espessura_mm, preco_adicional_m2, codigo_fornecedor, ral, observacao')
        .eq('ativo', true)
        .order('ordem')
      if (s(i.tipo)) q = q.eq('tipo', s(i.tipo)!)
      const { data, error } = await q.limit(100)
      if (error) return { erro: error.message }

      type Cor = {
        nome: string
        tipo: string
        espessura_mm: number | null
        preco_adicional_m2: number | null
        codigo_fornecedor: string | null
        ral: string | null
        observacao: string | null
      }
      let cores = (data ?? []) as unknown as Cor[]
      const busca = s(i.cor)
      if (busca) cores = cores.filter((c) => casaMaterial(c.nome, busca))
      if (cores.length === 0) {
        return { cores: [], nota: busca ? `Nenhuma cor cadastrada com "${busca}".` : 'Nenhuma cor cadastrada.' }
      }

      return {
        cores: cores.map((c) => ({
          cor: c.nome,
          tipo:
            c.tipo === 'ELETROSTATICA'
              ? 'pintura eletrostática (aplicada)'
              : c.tipo === 'PP'
                ? 'pré-pintada (bobina de fábrica)'
                : 'galvalume natural (sem pintura)',
          ...(c.tipo === 'ELETROSTATICA'
            ? {
                preco_por_m2_de_face: c.preco_adicional_m2 != null ? Number(c.preco_adicional_m2) : null,
                como_cobra:
                  'Adicional por m² de face pintada, somado ao preço da telha. Pintar os dois lados cobra as duas áreas.',
              }
            : { espessura_da_bobina_mm: c.espessura_mm }),
          ...(c.codigo_fornecedor ? { codigo_fornecedor: c.codigo_fornecedor } : {}),
          ...(c.ral ? { ral: c.ral } : {}),
          ...(c.observacao ? { ressalva: c.observacao } : {}),
        })),
      }
    },
  },

  // ── Logística (existe desde a v2.8 — o prompt dizia que não) ────────────
  logistica_cargas: {
    def: {
      name: 'logistica_cargas',
      description:
        'Cargas/romaneios de entrega: quais pedidos estão em cada carga, o caminhão, o motorista, a data prevista e o status (MONTANDO, CARREGANDO, EM_ROTA, ENTREGUE). Use para "o que sai hoje", "qual caminhão leva o pedido X", "cadê a entrega do fulano", "quantas cargas em rota".',
      input_schema: {
        type: 'object',
        properties: {
          status: {
            type: 'string',
            enum: ['MONTANDO', 'CARREGANDO', 'EM_ROTA', 'ENTREGUE', 'CANCELADO'],
            description: 'Filtra por status da carga.',
          },
          numero_pedido: { type: 'number', description: 'Acha a carga que leva este pedido.' },
        },
      },
    },
    executar: async (i) => {
      let q = db()
        .from('toledo_romaneios')
        .select(
          'id, status, data_prevista, created_at, veiculo:veiculo_id(identificacao, placa), motorista:motorista_id(nome)',
        )
        .order('data_prevista', { ascending: true, nullsFirst: false })

      if (s(i.status)) q = q.eq('status', s(i.status)!)

      // Por pedido: descobre em qual carga ele está.
      const num = n(i.numero_pedido)
      if (num != null) {
        const { data: ped } = await db().from('toledo_pedidos').select('id').eq('numero', num).maybeSingle()
        if (!ped) return { erro: `Pedido ${num} não encontrado.` }
        const { data: vinc } = await db()
          .from('toledo_romaneio_pedidos')
          .select('romaneio_id')
          .eq('pedido_id', ped.id as string)
        const ids = (vinc ?? []).map((v) => v.romaneio_id as string)
        if (ids.length === 0) {
          return { pedido: num, em_carga: false, nota: `O pedido ${num} ainda não está em nenhuma carga.` }
        }
        q = q.in('id', ids)
      }

      const { data, error } = await q.limit(CAP)
      if (error) return { erro: error.message }
      type Rom = {
        id: string
        status: string
        data_prevista: string | null
        created_at: string
        veiculo: { identificacao: string; placa: string | null } | null
        motorista: { nome: string } | null
      }
      const cargas = (data ?? []) as unknown as Rom[]
      if (cargas.length === 0) return { cargas: [], nota: 'Nenhuma carga com esse filtro.' }

      // Pedidos de cada carga (uma query só).
      const { data: vincs } = await db()
        .from('toledo_romaneio_pedidos')
        .select('romaneio_id, ordem, pedido:pedido_id(numero, cliente:cliente_id(nome), endereco:endereco_entrega_id(cidade))')
        .in('romaneio_id', cargas.map((c) => c.id))
        .order('ordem')
      type Vinc = {
        romaneio_id: string
        ordem: number | null
        pedido: { numero: number; cliente: { nome: string } | null; endereco: { cidade: string } | null } | null
      }
      const porCarga = new Map<string, string[]>()
      for (const v of (vincs ?? []) as unknown as Vinc[]) {
        const lista = porCarga.get(v.romaneio_id) ?? []
        lista.push(
          `nº ${v.pedido?.numero ?? '?'} · ${v.pedido?.cliente?.nome ?? 'sem cliente'}${v.pedido?.endereco?.cidade ? ` (${v.pedido.endereco.cidade})` : ''}`,
        )
        porCarga.set(v.romaneio_id, lista)
      }

      return {
        cargas: cargas.map((c) => ({
          status: c.status,
          data_prevista: c.data_prevista ? dataPorExtenso(c.data_prevista) : 'sem data',
          caminhao: c.veiculo ? `${c.veiculo.identificacao}${c.veiculo.placa ? ` (${c.veiculo.placa})` : ''}` : 'sem veículo',
          motorista: c.motorista?.nome ?? 'sem motorista',
          entregas_na_ordem: porCarga.get(c.id) ?? [],
        })),
        truncado: cargas.length >= CAP,
      }
    },
  },

  // ── Necessidade de produção interna (§8) ───────────────────────────────
  // Exemplo do Rodrigo: "quanto de isopor EPS 30 precisamos ter para a produção
  // da semana que vem?". Reusa o MESMO motor da tela (domain/producao-interna),
  // então chat e tela nunca divergem.
  necessidade_producao: {
    def: {
      name: 'necessidade_producao',
      description:
        'Quanto de material interno (EPS/isopor, PIR) a fábrica precisa para dar conta da produção programada, comparado com o estoque atual. Use para "quanto de EPS 30 preciso semana que vem", "quanto falta comprar", "o que precisa cortar".',
      input_schema: {
        type: 'object',
        properties: {
          dias: { type: 'number', description: 'Janela em dias a partir de hoje. Padrão 7 (semana que vem).' },
          material: { type: 'string', description: 'Filtra por nome do material, ex.: "EPS 30", "isopor", "PIR".' },
        },
      },
    },
    executar: async (i) => {
      const dias = n(i.dias) ?? 7
      const hoje = hojeSP()
      const [a, m, d] = hoje.split('-').map(Number)
      const ate = new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10)

      const [rOps, rMat, rMov] = await Promise.all([
        db()
          .from('toledo_ordens_producao')
          .select(
            'id, consumo_calculado, pedido:pedido_id!inner(numero, data_prevista_pcp), op_itens:toledo_op_itens(item:toledo_itens_pedido(produto:toledo_produtos(nome)))',
          )
          .in('status', ['PENDENTE', 'EM_PRODUCAO'])
          .not('pedido.data_prevista_pcp', 'is', null)
          .lte('pedido.data_prevista_pcp', ate),
        db().from('toledo_materiais').select('id, nome, unidade').eq('categoria', 'ISOLANTE'),
        db().from('toledo_movimentacao_estoque').select('material_id, tipo, qtd').limit(10000),
      ])

      const mats = (rMat.data ?? []) as { id: string; nome: string; unidade: string }[]
      const info = new Map(mats.map((x) => [x.id, x]))

      const saldos = new Map<string, number>()
      for (const mv of (rMov.data ?? []) as { material_id: string; tipo: string; qtd: number }[]) {
        if (!info.has(mv.material_id)) continue
        const sinal = mv.tipo === 'CONSUMO' ? -1 : 1
        saldos.set(mv.material_id, (saldos.get(mv.material_id) ?? 0) + sinal * Number(mv.qtd))
      }

      type OpLinha = {
        consumo_calculado: { material_id: string; qtd: number }[] | null
        op_itens: { item: { produto: { nome: string } | null } | null }[]
      }
      const consumos: ConsumoDeOP[] = []
      let semReceita = 0
      for (const op of (rOps.data ?? []) as unknown as OpLinha[]) {
        if (!op.consumo_calculado?.length) {
          semReceita += 1
          continue
        }
        const modelo = op.op_itens?.[0]?.item?.produto?.nome ?? 'Sem modelo'
        for (const c of op.consumo_calculado) {
          const mi = info.get(c.material_id)
          if (!mi) continue
          consumos.push({ modelo, material_id: c.material_id, material: mi.nome, qtd: Number(c.qtd) })
        }
      }

      const plano = montarPlanoInterno(
        consumos,
        [...saldos.entries()].map(([material_id, saldo]) => ({ material_id, saldo })),
      )

      // casaMaterial (não `includes`): a pessoa fala "EPS 30" e o cadastro é
      // "EPS (isopor) Trapézio de 30". Substring não casaria e o Luís responderia
      // "não precisa de nada" com toda a confiança.
      const filtro = s(i.material)
      const linhas = filtro ? plano.linhas.filter((l) => casaMaterial(l.material, filtro)) : plano.linhas

      return {
        periodo: { de: hoje, ate, dias },
        materiais: linhas.map((l) => ({
          material: l.material,
          unidade: info.get(l.material_id)?.unidade ?? 'un',
          necessario: l.necessario,
          em_estoque: l.em_estoque,
          falta_comprar_ou_cortar: l.falta,
        })),
        ordem_de_corte_por_modelo: plano.grupos.map((g) => ({ modelo: g.modelo, total: g.total })),
        // Transparência: OP sem receita não entrou na conta, então o número pode
        // estar por baixo. O Luís precisa AVISAR isso, não esconder.
        ordens_sem_receita_ignoradas: semReceita,
      }
    },
  },

  // ── Log de auditoria (mapa mental 9.1) ─────────────────────────────────
  // Exemplo do Rodrigo: "abre o Luisinho e pergunta quem criou o pedido XXXXX".
  // ADMIN-ONLY, igual à tela: auditoria mostra o que cada pessoa fez.
  buscar_log: {
    def: {
      name: 'buscar_log',
      description:
        'Log de auditoria: quem fez o quê e quando. Use para perguntas do tipo "quem criou o pedido 10007", "quem liberou", "quem mexeu no estoque ontem", "o que a Celeste fez hoje". Pode filtrar por número de pedido, por pessoa (nome) e por período.',
      input_schema: {
        type: 'object',
        properties: {
          numero_pedido: { type: 'number', description: 'Número do pedido — resolve o registro daquele pedido específico.' },
          pessoa: { type: 'string', description: 'Nome (ou parte) de quem fez a ação.' },
          acao: { type: 'string', description: 'Filtro por ação, ex.: "criar", "pagamento", "liberar", "status".' },
          desde: { type: 'string', description: 'Data inicial YYYY-MM-DD.' },
          ate: { type: 'string', description: 'Data final YYYY-MM-DD.' },
        },
      },
    },
    executar: async (i) => {
      let q = db()
        .from('toledo_auditoria')
        .select('usuario_id, acao, entidade, entidade_id, antes, depois, ts')
        .order('ts', { ascending: false })

      // Pedido por NÚMERO: resolve o id primeiro (o log guarda o uuid).
      const num = n(i.numero_pedido)
      let pedidoCriadoEm: string | null = null
      if (num != null) {
        const { data: ped } = await db().from('toledo_pedidos').select('id, criado_em').eq('numero', num).maybeSingle()
        if (!ped) return { erro: `Pedido ${num} não encontrado.` }
        pedidoCriadoEm = (ped.criado_em as string | null) ?? null
        q = q.eq('entidade_id', ped.id as string)
      }
      if (s(i.pessoa)) {
        const ids = await idsPorNome('toledo_profiles', 'nome', 'user_id', s(i.pessoa)!)
        if (ids.length === 0) return { erro: `Ninguém encontrado com o nome "${s(i.pessoa)}".` }
        q = q.in('usuario_id', ids)
      }
      if (s(i.acao)) q = q.ilike('acao', `%${s(i.acao)}%`)
      if (s(i.desde)) q = q.gte('ts', `${s(i.desde)}T00:00:00-03:00`)
      if (s(i.ate)) q = q.lte('ts', `${s(i.ate)}T23:59:59-03:00`)

      const { data, error } = await q.limit(CAP)
      if (error) return { erro: error.message }
      const linhas = (data ?? []) as Record<string, unknown>[]

      // Traduz usuario_id → nome e a ação para linguagem de gente.
      const ids = [...new Set(linhas.map((l) => l.usuario_id).filter(Boolean))] as string[]
      const nomes = new Map<string, string>()
      if (ids.length) {
        const { data: ps } = await db().from('toledo_profiles').select('user_id, nome').in('user_id', ids)
        for (const p of ps ?? []) nomes.set(p.user_id as string, p.nome as string)
      }

      // dd/mm/aaaa hh:mm — o Luís repete o que recebe, então a data já sai formatada
      // daqui. Devolver ISO fazia ele responder "2026-07-23", que ninguém fala.
      const brDataHora = (iso: string): string => {
        const [d, h] = String(iso).slice(0, 16).split('T')
        const [a, m, dia] = d.split('-')
        return `${dia}/${m}/${a} ${h ?? ''}`.trim()
      }
      const registros = linhas.map((l) => ({
        quando: brDataHora(String(l.ts)),
        quem: l.usuario_id ? (nomes.get(l.usuario_id as string) ?? 'desconhecido') : 'Sistema (automático)',
        o_que: rotuloAcao(String(l.acao)),
        area: areaDaAcao(String(l.acao)),
        entidade: l.entidade,
        mudanca: descreverMudanca(l.antes, l.depois),
      }))

      // Quando perguntam por um pedido e NÃO existe registro de criação, o motivo
      // costuma ser origem: pedido carregado direto no banco (seed/migração) nunca
      // passou pela ação que grava auditoria. Dizer isso é mais útil que só negar —
      // e evita o Luís responder "não encontrei" tendo registros na mão.
      const temCriacao = linhas.some((l) => String(l.acao) === 'pedido.criar')
      return {
        registros,
        total_encontrado: registros.length,
        ...(num != null
          ? {
              pedido_numero: num,
              pedido_criado_em: pedidoCriadoEm ? brDataHora(pedidoCriadoEm) : null,
              tem_registro_de_criacao: temCriacao,
              ...(temCriacao
                ? {}
                : {
                    nota_sobre_criacao:
                      'Não há registro de QUEM criou este pedido: ele foi carregado direto no banco (carga inicial), sem passar pela tela. Use a data de criação acima e conte o que existe no log.',
                  }),
            }
          : {}),
        truncado: linhas.length >= CAP,
      }
    },
  },
}

// ── API pública do módulo ──────────────────────────────────────────────────

// Trava anti-deriva: ferramenta registrada sem escopo declarado quebra o boot,
// em vez de ficar silenciosamente inacessível (ou, pior, acessível demais).
for (const nome of Object.keys(REGISTRO)) {
  const telas = TELAS_DA_FERRAMENTA[nome]
  if (!telas || telas.length === 0) {
    throw new Error(`[luis] Ferramenta "${nome}" sem tela declarada em domain/luis-permissoes.ts`)
  }
}

/**
 * Definições que ESTE papel pode usar (enviadas ao modelo).
 * O modelo só enxerga o que a pessoa veria navegando — primeira barreira.
 */
export function ferramentasDoEscopo(escopo: EscopoLuis): FerramentaDef[] {
  return Object.entries(REGISTRO)
    .filter(([nome]) => podeUsarFerramenta(escopo, nome))
    .map(([, r]) => r.def)
}

/**
 * Executa uma ferramenta em nome de um papel.
 *
 * SEGUNDA barreira, de propósito: mesmo que o modelo invente o nome de uma
 * ferramenta que não recebeu, a execução recusa. Filtrar só a lista seria
 * confiar no modelo — e modelo não é mecanismo de autorização.
 */
export async function executarFerramenta(
  nome: string,
  input: Record<string, unknown>,
  escopo: EscopoLuis,
): Promise<unknown> {
  const t = REGISTRO[nome]
  if (!t) throw new Error(`Ferramenta desconhecida: ${nome}`)
  if (!podeUsarFerramenta(escopo, nome)) return { erro: 'Você não tem acesso a essa informação no sistema.' }
  return t.executar(input ?? {}, escopo)
}

/** Nomes de todas as ferramentas (para testes e diagnóstico). */
export const NOMES_FERRAMENTAS: string[] = Object.keys(REGISTRO)
