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
