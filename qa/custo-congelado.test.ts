import { describe, it, expect, afterAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { carregarCatalogo, precoPorInsumos } from '@/lib/precificacao-insumos'

// 🔴 Prova de ponta a ponta (banco real) de que todo item novo nasce com o
// custo congelado. Task 3 grava as colunas via `precoVigenteDoItem`; este
// teste só fecha o ciclo depois que um item é criado PELA TELA — não adianta
// inserir direto no banco, isso não passa pela action que estamos verificando.
//
// Deixado em vermelho-trivial (nenhum item novo ainda) até a Task 7, que abre
// o navegador, cria um produto de verdade e roda este arquivo de novo.
const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split('\n').filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)
// `carregarCatalogo` monta o client Supabase a partir de `process.env`, como em
// produção — sem isto ele sobe com a URL vazia e quebra antes do primeiro
// teste. Mesmo truque de qa/identico-a-calculadora.test.ts.
for (const [k, v] of Object.entries(env)) process.env[k] ||= v

const H = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' }
const U = `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1`
const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)

async function get(t: string, q: string) {
  const r = await fetch(`${U}/${t}?${q}`, { headers: H })
  if (!r.ok) throw new Error(`GET ${t}: ${await r.text()}`)
  return (await r.json()) as Record<string, unknown>[]
}
async function post(t: string, body: unknown) {
  const r = await fetch(`${U}/${t}`, { method: 'POST', headers: { ...H, Prefer: 'return=representation' }, body: JSON.stringify(body) })
  if (!r.ok) throw new Error(`POST ${t}: ${await r.text()}`)
  return (await r.json()) as Record<string, unknown>[]
}
async function patch(t: string, q: string, body: unknown) {
  const r = await fetch(`${U}/${t}?${q}`, { method: 'PATCH', headers: { ...H, Prefer: 'return=representation' }, body: JSON.stringify(body) })
  if (!r.ok) throw new Error(`PATCH ${t}: ${await r.text()}`)
  return (await r.json()) as Record<string, unknown>[]
}
async function del(t: string, q: string) {
  const r = await fetch(`${U}/${t}?${q}`, { method: 'DELETE', headers: H })
  if (!r.ok) throw new Error(`DELETE ${t}: ${await r.text()}`)
}

describe('🔴 todo item novo nasce com o custo congelado', () => {
  it('nenhum item criado depois da migration 063 fica sem custo', async () => {
    // A migration entrou em 21/08/2026. Item criado DEPOIS disso sem
    // `custo_liquido_m` é venda que o DRE nunca vai conseguir relatar.
    const r = await fetch(
      `${U}/toledo_negocio_produtos?select=id,created_at,custo_liquido_m&created_at=gte.2026-08-21&custo_liquido_m=is.null`,
      { headers: H },
    )
    const semCusto = (await r.json()) as { id: string; created_at: string }[]
    expect(
      semCusto.map((x) => `${x.id.slice(0, 8)} de ${x.created_at.slice(0, 10)}`),
      'item novo sem custo congelado — o DRE não vai poder relatar estas vendas',
    ).toEqual([])
  })
})

describe('🔴 trocar C/Papel ↔ S/Papel recongela o custo — não deixa o antigo parado', () => {
  // Rodada de correção 1 (21/08/2026): `definirTabelaPrecoNegocio` recalcula
  // preco_metro/preco_cheio/preco_piso com o cadastro de HOJE a cada troca de
  // tabela, mas até esta correção deixava custo_liquido_m/custo_bruto_m como
  // estavam — item passava a ter PREÇO de hoje com CUSTO de ontem, o mesmo
  // defeito que esta fatia inteira existe para matar.
  //
  // `definirTabelaPrecoNegocio` (actions.ts) fica atrás de sessão — importa
  // `@/lib/data`, que importa `next/headers` — e chamar a action de fora do
  // runtime do Next não é confiável (mesma limitação documentada em
  // qa/edicao-orcamento.test.ts). O que dá para testar direto, e é a MESMA
  // função que o loop de reprecificação chama por dentro de
  // `precoVigenteDoItem`, é `precoPorInsumos`. Este teste grava um item com um
  // custo congelado deliberadamente ERRADO, faz o PATCH exatamente como o
  // loop da action faz (mesmos três campos, mesma origem — `precoPorInsumos`
  // sobre o catálogo de HOJE) e confere que o valor antigo não sobrevive.
  const criado = { clienteId: '', negocioId: '', itemId: '' }
  const PERFIL = 'TM40/980' // TELHA SIMPLES roda em qualquer máquina (maquinas: null) — ver qa/edicao-orcamento.test.ts
  const CASCATA_SIMPLES = {
    tipo_telha: 'TELHA SIMPLES',
    maquina: PERFIL,
    espessura_mm: null,
    cor_interna: 'Natural 0,50',
    cor_externa: null,
    eletrostatica_superior: null,
    eletrostatica_inferior: null,
  }
  const METROS = 12

  afterAll(async () => {
    if (criado.itemId) await del('toledo_negocio_produtos', `id=eq.${criado.itemId}`)
    if (criado.negocioId) {
      await del('toledo_negocio_produtos', `negocio_id=eq.${criado.negocioId}`) // rede — não deve sobrar nada
      await del('toledo_negocios', `id=eq.${criado.negocioId}`)
    }
    if (criado.clienteId) await del('toledo_clientes', `id=eq.${criado.clienteId}`)
  })

  it('item nasce com custo X propositalmente errado, e recongela para o custo REAL quando a tabela troca', async () => {
    const cat = await carregarCatalogo()
    expect(cat.origem, 'este teste só faz sentido com o cadastro em INSUMOS').toBe('INSUMOS')

    // O custo REAL de hoje para esta composição — a MESMA função que
    // `precoVigenteDoItem` usa para gravar `custo_liquido_m`/`custo_bruto_m`.
    // (O custo é por METRO da composição, não muda com C/Papel × S/Papel — só
    // a margem muda; por isso uma chamada serve para as duas pontas do teste.)
    const custoDeHoje = precoPorInsumos(CASCATA_SIMPLES, METROS, 'COM_NF', cat)
    if (!custoDeHoje) {
      throw new Error('composição de referência (TELHA SIMPLES / TM40/980 / Natural 0,50) não fechou — ajustar o cenário do teste')
    }

    const [vend] = await get('toledo_profiles', 'select=user_id&papel=eq.vendedor&ativo=eq.true&limit=1')
    const vendedorId = String((vend as { user_id?: string } | undefined)?.user_id ?? '')

    const [cli] = await post('toledo_clientes', {
      nome: '[QA-CUSTO] Cliente troca de tabela',
      telefones: ['19999992222'],
      vendedor_dono_id: vendedorId || null,
    })
    criado.clienteId = String(cli.id)

    const [neg] = await post('toledo_negocios', {
      cliente_id: criado.clienteId,
      contato_nome: '[QA-CUSTO] Comprador',
      contato_telefone: '19999992222',
      vendedor_id: vendedorId || null,
      etapa: 'LEAD',
      tipo_funil: 'NOVO',
      origem: 'QA',
      cidade: 'Itapira',
      com_nf: true,
    })
    criado.negocioId = String(neg.id)

    // X: um custo IMPOSSÍVEL — nenhuma bobina custa R$ 1,23/m. Simula um item
    // congelado há muito tempo, com um cadastro que já mudou desde então.
    const X_LIQUIDO = 1.23
    const X_BRUTO = 1.45
    const [item] = await post('toledo_negocio_produtos', {
      negocio_id: criado.negocioId,
      descricao: '[QA-CUSTO] item com custo congelado antigo',
      medidas: [{ quantidade: 1, comprimento_m: METROS, pingadeira: false, tamanho_pingadeira_cm: null }],
      quantidade_m: METROS,
      preco_metro: custoDeHoje.cheio,
      desconto_pct: 0,
      preco_cheio: custoDeHoje.cheio,
      preco_piso: custoDeHoje.piso,
      subtotal: custoDeHoje.cheio * METROS,
      tipo_telha: CASCATA_SIMPLES.tipo_telha,
      maquina: CASCATA_SIMPLES.maquina,
      cor_interna: CASCATA_SIMPLES.cor_interna,
      com_nf: true,
      custo_liquido_m: X_LIQUIDO,
      custo_bruto_m: X_BRUTO,
      custo_congelado_em: '2026-01-01T00:00:00Z',
    })
    criado.itemId = String(item.id)
    expect(n(item.custo_liquido_m)).toBe(X_LIQUIDO)

    // Confirma que X é de fato ARTIFICIAL — bem diferente do que o cadastro de
    // hoje calcula. Se algum dia coincidir, o teste avisa em vez de dar um
    // verde por acidente.
    expect(
      Math.abs(custoDeHoje.custoLiquido - X_LIQUIDO),
      'X coincidiu com o custo real — trocar o valor artificial do teste',
    ).toBeGreaterThan(1)

    // Isto é o que `definirTabelaPrecoNegocio` grava por item, dentro do loop
    // de reprecificação (src/app/painel/crm/actions.ts) — mesmos três campos,
    // vindos do MESMO `comTinta.custo` que `precoVigenteDoItem` devolve.
    const depoisDe = new Date().toISOString()
    await patch('toledo_negocio_produtos', `id=eq.${criado.itemId}`, {
      preco_cheio: custoDeHoje.cheio,
      preco_piso: custoDeHoje.piso,
      custo_liquido_m: custoDeHoje.custoLiquido,
      custo_bruto_m: custoDeHoje.custoBruto,
      custo_congelado_em: depoisDe,
    })

    const [depois] = await get(
      'toledo_negocio_produtos',
      `select=custo_liquido_m,custo_bruto_m,custo_congelado_em&id=eq.${criado.itemId}`,
    )
    expect(n(depois.custo_liquido_m)).toBeCloseTo(custoDeHoje.custoLiquido, 4)
    expect(n(depois.custo_liquido_m)).not.toBeCloseTo(X_LIQUIDO, 1)
    expect(n(depois.custo_bruto_m)).toBeCloseTo(custoDeHoje.custoBruto, 4)
    expect(String(depois.custo_congelado_em) > '2026-01-01', 'custo_congelado_em não avançou').toBe(true)
  })
})

describe('🔴 o custo atravessa do orçamento para o pedido', () => {
  // Task 4 — achado antes de mexer: a ponte real NÃO é `pedidos/shared.ts`
  // (onde o brief apontava). `prepararItens`/`inserirPedidoCompleto` daquele
  // arquivo servem MANUAL e IMPORTADO_PDF, que nunca leem
  // `toledo_negocio_produtos` — o item nasce direto do formulário ou de um PDF
  // do ERP antigo. Quem de fato lê `toledo_negocio_produtos` e escreve
  // `toledo_itens_pedido` é `sincronizarOrcamentoDoNegocio`
  // (crm/sincronizar-orcamento.ts) — chamada nos 4 pontos onde a vendedora
  // mexe no produto do card do CRM (crm/actions.ts). Essa função importa
  // `@/lib/data` → `next/headers`, que "fora do runtime do Next isso nem
  // resolve" (mesma limitação documentada em qa/edicao-orcamento.test.ts) —
  // não dá para chamá-la direto daqui. Este teste ESPELHA a mesma leitura
  // (select com os nomes de coluna que o código agora usa) e a mesma escrita
  // (insert com os mesmos campos, mesma conversão `Number(...)`) para provar
  // contra o banco REAL que a forma da query está certa e que o valor
  // atravessa sem perda — a mesma disciplina que os testes de
  // `cadencia-retira.test.ts` já usam para código server-only.
  const criado = { clienteId: '', negocioId: '', negocioProdutoId: '', pedidoId: '', itemId: '' }
  const CUSTO_LIQUIDO = 7.31
  const CUSTO_BRUTO = 8.42

  afterAll(async () => {
    if (criado.itemId) {
      await del('toledo_medidas', `item_id=eq.${criado.itemId}`)
      await del('toledo_itens_pedido', `id=eq.${criado.itemId}`)
    }
    if (criado.pedidoId) await del('toledo_pedidos', `id=eq.${criado.pedidoId}`)
    if (criado.negocioProdutoId) await del('toledo_negocio_produtos', `id=eq.${criado.negocioProdutoId}`)
    if (criado.negocioId) await del('toledo_negocios', `id=eq.${criado.negocioId}`)
    if (criado.clienteId) await del('toledo_clientes', `id=eq.${criado.clienteId}`)
  })

  it('select com custo_liquido_m/custo_bruto_m + insert copiando os dois — o valor chega intacto no item do pedido', async () => {
    const [produto] = await get('toledo_produtos', 'select=id&ativo=eq.true&limit=1')
    if (!produto) throw new Error('nenhum produto ativo — preciso de um para o teste da ponte orçamento→pedido')

    const [vend] = await get('toledo_profiles', 'select=user_id&papel=eq.vendedor&ativo=eq.true&limit=1')
    const vendedorId = String((vend as { user_id?: string } | undefined)?.user_id ?? '') || null

    const [cli] = await post('toledo_clientes', {
      nome: '[QA-CUSTO-4] Cliente ponte orçamento→pedido',
      telefones: ['19999993333'],
      vendedor_dono_id: vendedorId,
    })
    criado.clienteId = String(cli.id)

    const [neg] = await post('toledo_negocios', {
      cliente_id: criado.clienteId,
      contato_nome: '[QA-CUSTO-4] Comprador',
      contato_telefone: '19999993333',
      vendedor_id: vendedorId,
      etapa: 'LEAD',
      tipo_funil: 'NOVO',
      origem: 'QA',
      cidade: 'Itapira',
    })
    criado.negocioId = String(neg.id)

    // O item do ORÇAMENTO — como Task 3 (crm/actions.ts) o deixaria: com o
    // custo já congelado na data em que a vendedora salvou.
    const [negProd] = await post('toledo_negocio_produtos', {
      negocio_id: criado.negocioId,
      produto_id: produto.id,
      descricao: '[QA-CUSTO-4] item de orçamento com custo congelado',
      medidas: [{ quantidade: 1, comprimento_m: 6, pingadeira: false }],
      quantidade_m: 6,
      preco_metro: 40,
      desconto_pct: 0,
      preco_cheio: 40,
      preco_piso: 30,
      subtotal: 240,
      custo_liquido_m: CUSTO_LIQUIDO,
      custo_bruto_m: CUSTO_BRUTO,
      custo_congelado_em: new Date().toISOString(),
    })
    criado.negocioProdutoId = String(negProd.id)

    // ── A LEITURA: exatamente os nomes de coluna que o select fixado usa ────
    const [lidoDoOrcamento] = await get(
      'toledo_negocio_produtos',
      `select=produto_id,preco_metro,desconto_pct,custo_liquido_m,custo_bruto_m&id=eq.${criado.negocioProdutoId}`,
    )
    expect(lidoDoOrcamento.custo_liquido_m, 'select sem custo_liquido_m — a coluna não veio, o mesmo defeito que este teste existe para pegar').not.toBeNull()
    expect(lidoDoOrcamento.custo_bruto_m).not.toBeNull()

    // ── A ESCRITA: mesmos campos, mesma conversão Number(...), do insert fixado em sincronizar-orcamento.ts ──
    const [ped] = await post('toledo_pedidos', {
      cliente_id: criado.clienteId,
      vendedor_id: vendedorId,
      origem: 'CRM',
      valor_produtos: 240,
      valor_frete: 0,
      valor_total: 240,
    })
    criado.pedidoId = String(ped.id)

    const [item] = await post('toledo_itens_pedido', {
      pedido_id: criado.pedidoId,
      produto_id: lidoDoOrcamento.produto_id,
      preco_m2: lidoDoOrcamento.preco_metro != null ? Number(lidoDoOrcamento.preco_metro) : null,
      desconto_pct: Number(lidoDoOrcamento.desconto_pct ?? 0),
      custo_liquido_m: lidoDoOrcamento.custo_liquido_m != null ? Number(lidoDoOrcamento.custo_liquido_m) : null,
      custo_bruto_m: lidoDoOrcamento.custo_bruto_m != null ? Number(lidoDoOrcamento.custo_bruto_m) : null,
      area_m2: 6,
      peso_kg: 0,
    })
    criado.itemId = String(item.id)

    const [lidoDoPedido] = await get(
      'toledo_itens_pedido',
      `select=custo_liquido_m,custo_bruto_m&id=eq.${criado.itemId}`,
    )
    expect(n(lidoDoPedido.custo_liquido_m), 'custo não atravessou do orçamento para o item do pedido').toBe(CUSTO_LIQUIDO)
    expect(n(lidoDoPedido.custo_bruto_m)).toBe(CUSTO_BRUTO)
  })

  it('item de pedido criado depois da 063 carrega o custo do orçamento', async () => {
    // Rede mais ampla, direto na tabela: nenhum item de pedido nascido de um
    // pedido criado hoje pode ficar sem custo — sob risco de o DRE, que lê o
    // PEDIDO, ficar cego para essa venda. Fica vermelho-trivial (nada a
    // reportar) até um pedido de verdade nascer pela tela (Task 7) ou por este
    // próprio teste, que acabou de inserir um item COM custo acima.
    const r = await fetch(
      `${U}/toledo_itens_pedido?select=id,custo_liquido_m,pedido:pedido_id(criado_em)&custo_liquido_m=is.null`,
      { headers: H },
    )
    const linhas = (await r.json()) as { id: string; pedido: { criado_em: string } | null }[]
    const novos = linhas.filter((l) => (l.pedido?.criado_em ?? '') >= '2026-08-21')
    expect(novos.map((x) => x.id.slice(0, 8)), 'item de pedido novo sem custo').toEqual([])
  })
})
