/**
 * OP SEM RECEITA — a Telha Termo (e os outros 2 produtos ativos) não tem
 * RECEITA cadastrada, então `gerarOrdensProducao` travava o pedido inteiro no
 * gate de PCP (`podeEntrarFilaPCP`, `receita_existe: false`, sem override).
 * Foi o que aconteceu com o pedido real 10043 (Telha Termo, 100 m²): liberado
 * pelo financeiro, zero OP, fábrica sem saber que a venda existe.
 *
 * A SAÍDA (este PR): quando a receita falta, o consumo passa a ser DERIVADO da
 * COMPOSIÇÃO do produto — a mesma fonte que já calcula o preço e o peso
 * (`domain/composicao-telha.composicaoDaTelha` + `consumoDaComposicao`), pela
 * ponte `toledo_cores.material_id` → `toledo_materiais.id` (migration 050).
 *
 * Este teste prova isso com ESCRITA REAL no banco:
 *
 *   1. Confirma a pré-condição: Telha Termo (produto_id real da Toledo) não
 *      tem receita cadastrada hoje — se algum dia ela ganhar receita, este
 *      teste ainda passa (o caminho de receita seria usado, e é o mesmo gate).
 *   2. Cria um pedido real de Telha Termo, PAGO e liberado.
 *   3. Prova que o GATE agora aceita — `podeEntrarFilaPCP` com
 *      `receita_existe` calculado pela composição, não pela receita.
 *   4. Gera a OP pela MESMA lógica de `gerarOrdensProducao`
 *      (`src/app/painel/pedidos/shared.ts`) — que não roda aqui porque importa
 *      `server-only`/`next/headers` (mesma limitação documentada em
 *      `esteira-completa.test.ts` e `passo-a-passo.test.ts`) — e confere que a
 *      OP nasce com `consumo_calculado` de verdade.
 *   5. COMPARA o consumo derivado da composição com a RECEITA REAL da Telha
 *      Termoforro (único produto ativo com receita cadastrada): mesma bobina,
 *      mesma cola, mesmo EPS — só a porta de entrada muda. Se os números não
 *      baterem, o teste falha mostrando os dois valores (achado, não ajuste).
 *
 * Tudo aqui leva o prefixo `[QA-OPDERIV]` e é apagado no `afterAll`, mesmo se
 * o teste falhar no meio. NÃO toca nos pedidos 10001–10043 nem em nada que
 * este arquivo não criou — é o banco de produção da Toledo.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  chaveDaEspessuraNominal,
  composicaoDaTelha,
  consumoDaComposicao,
  type ContextoComposicao,
  type InsumoCadastrado,
  type SelecaoTelha,
} from '@/domain/composicao-telha'
import { explodirReceita, consumoTeorico, type Receita, type MaterialExplodido } from '@/domain/receita'
import { podeEntrarFilaPCP } from '@/domain/status'
import { comprimentoTotal } from '@/domain/area'
import { maquinaDoPerfil, type MaquinaCapaz } from '@/domain/kanban'

const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split('\n').filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)
const H = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' }
const API = `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1`

async function get(t: string, q: string) {
  const r = await fetch(`${API}/${t}?${q}`, { headers: H })
  if (!r.ok) throw new Error(`GET ${t}: ${await r.text()}`)
  return (await r.json()) as Record<string, unknown>[]
}
async function post(t: string, body: unknown) {
  const r = await fetch(`${API}/${t}`, { method: 'POST', headers: { ...H, Prefer: 'return=representation' }, body: JSON.stringify(body) })
  if (!r.ok) throw new Error(`POST ${t}: ${await r.text()}`)
  return (await r.json()) as Record<string, unknown>[]
}
async function patch(t: string, q: string, body: unknown) {
  const r = await fetch(`${API}/${t}?${q}`, { method: 'PATCH', headers: { ...H, Prefer: 'return=representation' }, body: JSON.stringify(body) })
  if (!r.ok) throw new Error(`PATCH ${t}: ${await r.text()}`)
  return (await r.json()) as Record<string, unknown>[]
}
async function del(t: string, q: string) {
  const r = await fetch(`${API}/${t}?${q}`, { headers: H, method: 'DELETE' })
  if (!r.ok) throw new Error(`DELETE ${t}: ${await r.text()}`)
}

const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const log = (s: string) => console.log(s)

// Produto real da Toledo (dado real de hoje, não inventado): o pedido 10043
// (Telha Termo, 100 m²) foi liberado e não caiu no PCP por causa dele.
const PRODUTO_TELHA_TERMO_ID = 'f4057c90-ec45-4cb8-93ec-c87cc5344b70'
// Único produto ativo hoje com receita cadastrada — base p/ comparação.
const PRODUTO_TERMOFORRO_ID = '7a000000-0000-4000-8000-000000000006'
const MAQUINA_NOME = 'TM40/980' // roda TELHA TERMO e é a ÚNICA que roda TELHA TERMOFORRO
const COR = 'Natural 0,40' // peso_kg_por_metro = 3,65 — o MESMO número fixo que a base da receita da Termoforro grava

const criado = { clienteId: '', pedidoId: '', itemPedidoId: '', opId: '' }

let produtoTelhaTermo: { id: string; matriz_tipo: string | null; matriz_maquina: string | null; largura_util_m: number } | null = null
let insumos: InsumoCadastrado[] = []
let maquinas: MaquinaCapaz[] = []
let receitaTermoforro: Receita | null = null
let vendedorId = ''
let aprovadorId = ''

beforeAll(async () => {
  const [produtos, receitasTelhaTermo, cores, mats, vend, aprov, maqs] = await Promise.all([
    get('toledo_produtos', `select=id,nome,matriz_tipo,matriz_maquina,largura_util_m&id=eq.${PRODUTO_TELHA_TERMO_ID}`),
    get('toledo_receitas', `select=id&produto_id=eq.${PRODUTO_TELHA_TERMO_ID}`),
    get('toledo_cores', 'select=nome,tipo,codigo_bobina,material_id,peso_kg_por_metro,custo_bruto,icms_pct,ipi_pct,pis_cofins_pct,frete,ativo&ativo=eq.true'),
    get('toledo_materiais', 'select=id,nome,unidade,custo_referencia,icms_pct,ipi_pct,pis_cofins_pct,frete,peso_kg_por_metro,peso_kg_por_unidade,grupo_preco,chave_preco,rotulo_preco&usa_no_preco=eq.true&ativo=eq.true'),
    get('toledo_profiles', 'select=user_id,nome&papel=eq.vendedor&ativo=eq.true&limit=1'),
    get('toledo_profiles', 'select=user_id,nome&papel=eq.admin&ativo=eq.true&limit=1'),
    get('toledo_maquinas', 'select=id,nome,ativo,tipos_produto,status_operacional&ativo=eq.true'),
  ])

  if (!produtos[0]) throw new Error(`Produto Telha Termo (${PRODUTO_TELHA_TERMO_ID}) não encontrado — id mudou?`)
  produtoTelhaTermo = {
    id: String(produtos[0].id),
    matriz_tipo: (produtos[0].matriz_tipo as string) ?? null,
    matriz_maquina: (produtos[0].matriz_maquina as string | null) ?? null,
    largura_util_m: n(produtos[0].largura_util_m),
  }
  // PRÉ-CONDIÇÃO do problema real: guarda pra log, não pra travar o teste — se
  // um dia alguém cadastrar a receita, o caminho de receita passa a valer (é o
  // MESMO gate) e este teste continua de pé.
  log(`\n  Telha Termo tem receita cadastrada? ${receitasTelhaTermo.length > 0 ? 'SIM' : 'NÃO'} (era o problema: 0 receitas, 0 OP)`)

  // Insumos exatamente como `precificacao-insumos.carregarCatalogo` monta —
  // MESMA leitura, com a ponte `material_id` (migration 050) que é o ponto
  // deste teste. `carregarCatalogo` não roda aqui pela mesma razão de
  // `gerarOrdensProducao`: importa `@/lib/data` → `server-only`/`next/headers`.
  insumos = [
    ...cores
      .filter((c) => (c.tipo === 'NATURAL' || c.tipo === 'PP') && n(c.custo_bruto) > 0)
      .map<InsumoCadastrado>((c) => ({
        grupo: 'BOBINA',
        nome: String(c.nome),
        chave: String(c.nome),
        codigo: String(c.codigo_bobina ?? c.nome),
        natural: c.tipo === 'NATURAL',
        custo_bruto: n(c.custo_bruto),
        icms_pct: n(c.icms_pct),
        ipi_pct: n(c.ipi_pct),
        pis_cofins_pct: n(c.pis_cofins_pct),
        frete: n(c.frete),
        unidade: 'kg',
        peso_kg_por_metro: n(c.peso_kg_por_metro),
        peso_unitario_kg: n(c.peso_kg_por_metro),
        material_id: (c.material_id as string | null) ?? null,
      })),
    ...mats
      .filter((m) => m.grupo_preco && m.chave_preco)
      .map<InsumoCadastrado>((m) => ({
        grupo: m.grupo_preco as InsumoCadastrado['grupo'],
        nome: String(m.rotulo_preco ?? m.nome),
        chave: String(m.chave_preco),
        codigo: String(m.nome),
        custo_bruto: n(m.custo_referencia),
        icms_pct: n(m.icms_pct),
        ipi_pct: n(m.ipi_pct),
        pis_cofins_pct: n(m.pis_cofins_pct),
        frete: n(m.frete),
        unidade: m.unidade === 'kg' ? 'kg' : 'pc',
        peso_kg_por_metro: n(m.peso_kg_por_metro),
        peso_unitario_kg: n(m.peso_kg_por_unidade) || n(m.peso_kg_por_metro),
        // Cola/EPS NÃO precisam de ponte: o próprio id de `toledo_materiais` JÁ É
        // o `material_id` que a receita referencia.
        material_id: String(m.id),
      })),
  ]

  maquinas = maqs.map((m) => ({
    id: String(m.id),
    nome: String(m.nome),
    ativo: m.ativo !== false,
    tipos_produto: (m.tipos_produto as string[]) ?? [],
    status_operacional: (m.status_operacional as string) ?? 'OPERANDO',
  })) as MaquinaCapaz[]

  vendedorId = String(vend[0]?.user_id ?? '')
  aprovadorId = String(aprov[0]?.user_id ?? vendedorId)

  // ── Receita REAL da Termoforro, para a comparação do passo 5 ──────────────
  const [receitaRow] = await get('toledo_receitas', `select=id&produto_id=eq.${PRODUTO_TERMOFORRO_ID}`)
  if (!receitaRow) throw new Error('Telha Termoforro sem receita cadastrada — era a única base de comparação real.')
  const receitaId = String(receitaRow.id)
  const [base, variantes, varItens] = await Promise.all([
    get('toledo_receita_base_itens', `select=material_id,qtd_por_metro,papel&receita_id=eq.${receitaId}`),
    get('toledo_receita_variantes', `select=id,nome,tipo_isolante,espessura_mm&receita_id=eq.${receitaId}`),
    get('toledo_receita_variante_itens', 'select=variante_id,material_id,qtd_por_metro'),
  ])
  receitaTermoforro = {
    produto_id: PRODUTO_TERMOFORRO_ID,
    base: base.map((b) => ({ material_id: String(b.material_id), qtd_por_metro: n(b.qtd_por_metro), papel: (b.papel as 'FACE_SUPERIOR' | 'FACE_INFERIOR' | null) ?? null })),
    variantes: variantes.map((v) => ({
      nome: String(v.nome),
      tipo_isolante: (v.tipo_isolante as string | null) ?? null,
      espessura_mm: v.espessura_mm != null ? n(v.espessura_mm) : null,
      itens: varItens
        .filter((vi) => String(vi.variante_id) === String(v.id))
        .map((vi) => ({ material_id: String(vi.material_id), qtd_por_metro: n(vi.qtd_por_metro) })),
    })),
  }
})

afterAll(async () => {
  // Ordem inversa das dependências. Best-effort: uma falha não impede o resto
  // de ser apagado, e o teste NUNCA deixa lixo `[QA-OPDERIV]` no banco real.
  const passos: [string, () => Promise<void>][] = [
    ['op_itens', async () => { if (criado.opId) await del('toledo_op_itens', `op_id=eq.${criado.opId}`) }],
    ['ordens_producao', async () => { if (criado.opId) await del('toledo_ordens_producao', `id=eq.${criado.opId}`) }],
    ['medidas', async () => { if (criado.itemPedidoId) await del('toledo_medidas', `item_id=eq.${criado.itemPedidoId}`) }],
    ['itens_pedido', async () => { if (criado.itemPedidoId) await del('toledo_itens_pedido', `id=eq.${criado.itemPedidoId}`) }],
    ['pedidos', async () => { if (criado.pedidoId) await del('toledo_pedidos', `id=eq.${criado.pedidoId}`) }],
    ['clientes', async () => { if (criado.clienteId) await del('toledo_clientes', `id=eq.${criado.clienteId}`) }],
  ]
  for (const [nome, passo] of passos) {
    try {
      await passo()
    } catch (e) {
      log(`\n  ⚠️ limpeza de ${nome} falhou: ${e instanceof Error ? e.message : e}`)
    }
  }
  log('\n  🧹 [QA-OPDERIV] apagado (best-effort).\n')
})

describe('OP SEM RECEITA — consumo derivado da composição (Telha Termo, dado real)', () => {
  it('1 · confirma a pré-condição real: Telha Termo é reconhecida como TELHA TERMO (matriz_tipo)', () => {
    expect(produtoTelhaTermo).not.toBeNull()
    expect(produtoTelhaTermo!.matriz_tipo).toBe('TELHA TERMO')
    // A ponte `material_id` está presente para a cor usada neste teste — senão
    // o teste inteiro estaria provando algo que não existe no cadastro real.
    const cor = insumos.find((i) => i.grupo === 'BOBINA' && i.chave === COR)
    expect(cor?.material_id).toBeTruthy()
  })

  it('2 · cria um pedido REAL de Telha Termo, PAGO e liberado — igual ao 10043, sem receita cadastrada', async () => {
    const [cli] = await post('toledo_clientes', {
      nome: '[QA-OPDERIV] Cliente Telha Termo',
      telefones: ['19999993001'],
      vendedor_dono_id: vendedorId || null,
    })
    criado.clienteId = String(cli.id)

    const medidas = [{ quantidade: 2, comprimento_m: 6 }]
    const metros = comprimentoTotal(medidas.map((m) => ({ quantidade: m.quantidade, comprimento_m: m.comprimento_m })))
    const precoM2 = 45
    const valor = metros * precoM2

    const [ped] = await post('toledo_pedidos', {
      cliente_id: criado.clienteId,
      vendedor_id: vendedorId || null,
      origem: 'MANUAL',
      valor_produtos: valor,
      valor_frete: 0,
      valor_total: valor,
      status_pagamento: 'PAGO',
      liberado_em: new Date().toISOString(),
      liberado_por: aprovadorId || null,
    })
    criado.pedidoId = String(ped.id)
    expect(ped.producao_gerada_em).toBeFalsy()

    const areaM2 = Math.round(metros * produtoTelhaTermo!.largura_util_m * 100) / 100
    const [item] = await post('toledo_itens_pedido', {
      pedido_id: criado.pedidoId,
      produto_id: PRODUTO_TELHA_TERMO_ID,
      cor: COR,
      cor_superior: COR,
      cor_inferior: COR,
      maquina: MAQUINA_NOME,
      isolante_tipo: 'EPS TRAPEZIO',
      isolante_espessura_mm: 30,
      com_filme: false,
      area_m2: areaM2,
      peso_kg: 0, // não é o que este teste prova — o consumo é
      preco_m2: precoM2,
    })
    criado.itemPedidoId = String(item.id)
    await post('toledo_medidas', [{ item_id: criado.itemPedidoId, quantidade: medidas[0].quantidade, comprimento_m: medidas[0].comprimento_m }])

    log(`\n  ② pedido criado: ${metros} m de Telha Termo (${COR}), PAGO, liberado — mesma situação do 10043.`)
  })

  it('3 · o GATE agora aceita: `podeEntrarFilaPCP` com o consumo calculado pela COMPOSIÇÃO, não pela receita', () => {
    const sel: SelecaoTelha = {
      tipo: produtoTelhaTermo!.matriz_tipo!,
      maquina: MAQUINA_NOME,
      espessura: chaveDaEspessuraNominal(30),
      cor_interna: COR, // cor_inferior
      cor_externa: COR, // cor_superior
    }
    const ctx: ContextoComposicao = { insumos, pinturas: [], adicionalLimpeza: 0 }
    const r = composicaoDaTelha(sel, ctx)
    if (!r.ok) throw new Error(`Composição não fechou — faltando: ${r.faltando.join(', ')}`)
    const consumo = consumoDaComposicao(r.custo)
    if (!consumo.ok) throw new Error(`Consumo não fechou — sem material para: ${consumo.faltando.join(', ')}`)

    // ANTES desta mudança: `receita_existe: false` aqui travava o pedido para
    // sempre (permite_override: false). Agora `receita_existe` reflete "dá pra
    // calcular o consumo", e a composição resolveu.
    const gate = podeEntrarFilaPCP({ status_pagamento: 'PAGO', receita_existe: consumo.ok, liberado: true })
    expect(gate).toEqual({ ok: true })
    log(`\n  ③ gate PCP: ${gate.ok ? 'PASSA' : 'bloqueado'} — consumo por metro: ${JSON.stringify(consumo.consumo)}`)
  })

  it('4 · gera a OP pelo caminho de produção (mesma lógica de `gerarOrdensProducao`) com consumo REAL calculado', async () => {
    const sel: SelecaoTelha = {
      tipo: produtoTelhaTermo!.matriz_tipo!,
      maquina: MAQUINA_NOME,
      espessura: chaveDaEspessuraNominal(30),
      cor_interna: COR,
      cor_externa: COR,
    }
    const r = composicaoDaTelha(sel, { insumos, pinturas: [], adicionalLimpeza: 0 })
    if (!r.ok) throw new Error(`Composição não fechou: ${r.faltando.join(', ')}`)
    const consumo = consumoDaComposicao(r.custo)
    if (!consumo.ok) throw new Error(`Consumo não fechou: ${consumo.faltando.join(', ')}`)

    const metros = comprimentoTotal([{ quantidade: 2, comprimento_m: 6 }])
    const total = consumoTeorico(consumo.consumo, metros)
    const consumoCalculado = total.map((c) => ({ material_id: c.material_id, qtd: Math.round(c.qtd_por_metro * 1000) / 1000 }))

    const maquina = maquinaDoPerfil(MAQUINA_NOME, maquinas)
    expect(maquina).not.toBeNull()

    const [op] = await post('toledo_ordens_producao', {
      pedido_id: criado.pedidoId,
      status: 'PENDENTE',
      consumo_calculado: consumoCalculado,
      maquina_id: maquina!.id,
    })
    criado.opId = String(op.id)
    await post('toledo_op_itens', [{ op_id: criado.opId, item_id: criado.itemPedidoId }])
    await patch('toledo_pedidos', `id=eq.${criado.pedidoId}`, { producao_gerada_em: new Date().toISOString() })

    // ── Confere contra o banco, não contra a variável local ──────────────
    const [opGravada] = await get('toledo_ordens_producao', `select=status,consumo_calculado,maquina_id&id=eq.${criado.opId}`)
    expect(opGravada.status).toBe('PENDENTE')
    expect(opGravada.consumo_calculado).not.toBeNull()
    const consumoGravado = opGravada.consumo_calculado as { material_id: string; qtd: number }[]
    expect(consumoGravado.length).toBeGreaterThan(0)
    for (const c of consumoGravado) expect(c.qtd).toBeGreaterThan(0)

    // Cada material_id resolve para um material de ESTOQUE real — não é um id
    // inventado, é o mesmo catálogo que a receita da Termoforro usa.
    const materiaisGravados = await get('toledo_materiais', `select=id,nome&id=in.(${consumoGravado.map((c) => c.material_id).join(',')})`)
    expect(materiaisGravados.length).toBe(consumoGravado.length)

    const [pedidoFinal] = await get('toledo_pedidos', `select=producao_gerada_em&id=eq.${criado.pedidoId}`)
    expect(pedidoFinal.producao_gerada_em).toBeTruthy()

    log(`\n  ④ OP ${criado.opId} nasceu PENDENTE com consumo: ${materiaisGravados.map((m) => `${m.nome}`).join(', ')}.`)
    log(`     consumo_calculado bruto: ${JSON.stringify(consumoGravado)}`)
  })

  it('5 · compara com a RECEITA REAL da Termoforro — mesma bobina, mesma cola, mesmo EPS, por outra porta', () => {
    // A receita da Termoforro tem 2 faces (galvalume ×2) + cola + EPS BANDEJA
    // por espessura. Escolhendo a MESMA cor (peso 3,65 kg/m, igual ao valor
    // fixo que a base da receita grava) e a MESMA espessura (30mm nominal), a
    // composição da Termoforro tem que produzir o MESMO consumo por metro.
    const explodidoReceita: MaterialExplodido[] = explodirReceita(
      receitaTermoforro!,
      { isolante: { tipo: 'EPS BANDEJA', espessura_mm: 30 } },
      () => null,
      new Set(),
    )

    const selTermoforro: SelecaoTelha = {
      tipo: 'TELHA TERMOFORRO',
      maquina: MAQUINA_NOME, // única que a Termoforro roda
      espessura: chaveDaEspessuraNominal(30),
      cor_interna: COR,
      cor_externa: COR,
    }
    const rComposicao = composicaoDaTelha(selTermoforro, { insumos, pinturas: [], adicionalLimpeza: 0 })
    if (!rComposicao.ok) throw new Error(`Composição da Termoforro não fechou: ${rComposicao.faltando.join(', ')}`)
    const consumoComposicao = consumoDaComposicao(rComposicao.custo)
    if (!consumoComposicao.ok) throw new Error(`Consumo da Termoforro por composição não fechou: ${consumoComposicao.faltando.join(', ')}`)

    const porMaterial = (lista: MaterialExplodido[]) => {
      const m = new Map<string, number>()
      for (const i of lista) m.set(i.material_id, (m.get(i.material_id) ?? 0) + i.qtd_por_metro)
      return m
    }
    const daReceita = porMaterial(explodidoReceita)
    const daComposicao = porMaterial(consumoComposicao.consumo)

    log(`\n  ⑤ RECEITA:     ${JSON.stringify([...daReceita.entries()])}`)
    log(`     COMPOSIÇÃO:  ${JSON.stringify([...daComposicao.entries()])}`)

    // Mesmos materiais dos dois lados — nenhum sobra, nenhum falta.
    expect(new Set(daComposicao.keys())).toEqual(new Set(daReceita.keys()))
    // E o mesmo NÚMERO por material — se não bater, isso é achado (a asserção
    // abaixo falha mostrando os dois valores; a derivação NÃO deve ser ajustada
    // até "fechar" às cegas).
    for (const [materialId, qtdReceita] of daReceita) {
      expect(daComposicao.get(materialId)).toBeCloseTo(qtdReceita, 6)
    }
  })
})
