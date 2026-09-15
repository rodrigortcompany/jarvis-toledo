/**
 * PEÇAS POR UNIDADE, COM ESCRITA REAL — parafuso e cumieira (Rodrigo, 15/09/2026).
 *
 * Diferente das outras suítes daqui, esta chama as FUNÇÕES DE SERVIDOR de
 * verdade, não uma cópia das gravações: `sincronizarOrcamentoDoNegocio`,
 * `gerarOrdensProducao` e `baixarPecasDeRevenda` só precisam do cliente de
 * serviço — nenhuma lê sessão. O que fica de fora é o clique (as actions do CRM
 * pedem login); a tela está em `pecas-por-unidade.tela.test.tsx`.
 *
 * Prova, no banco de produção:
 *   1. o espelho negócio → pedido leva a peça com `quantidade_un` e SEM medida;
 *   2. as constraints da migration 078 recusam peça sem quantidade e telha com
 *      preço fixo;
 *   3. a OP tira o parafuso e aceita a telha; cumieira sem receita trava com a
 *      frase que diz o que fazer; com receita, consome POR PEÇA (não pelo kg/m
 *      da bobina);
 *   4. pedido só de parafuso não vai para a fábrica, mas ANDA: sai marcado
 *      `sem_producao` e entra na fila de retirada e na carga;
 *   5. a saída baixa o parafuso do estoque uma vez só.
 *
 * Tudo leva `[QA-PECAS]` e é apagado no `afterAll`, inclusive o saldo do
 * material, que volta ao valor lido antes.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { readFileSync } from 'node:fs'

const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split('\n').filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
// As funções de servidor leem o ambiente do processo, como no Next.
process.env.NEXT_PUBLIC_SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL
process.env.SUPABASE_SERVICE_ROLE_KEY = env.SUPABASE_SERVICE_ROLE_KEY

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
async function tentar(t: string, body: unknown) {
  const r = await fetch(`${API}/${t}`, { method: 'POST', headers: { ...H, Prefer: 'return=representation' }, body: JSON.stringify(body) })
  return { ok: r.ok, texto: await r.text() }
}
async function patch(t: string, q: string, body: unknown) {
  const r = await fetch(`${API}/${t}?${q}`, { method: 'PATCH', headers: { ...H, Prefer: 'return=representation' }, body: JSON.stringify(body) })
  if (!r.ok) throw new Error(`PATCH ${t}: ${await r.text()}`)
  return (await r.json()) as Record<string, unknown>[]
}
async function del(t: string, q: string) {
  const r = await fetch(`${API}/${t}?${q}`, { method: 'DELETE', headers: H })
  if (!r.ok) throw new Error(`DELETE ${t}: ${await r.text()}`)
}
const log = (s: string) => console.log(s)

type Perfil = import('@/lib/supabase/server').Perfil
let perfil: Perfil
let parafuso: Record<string, unknown>
let cumieira: Record<string, unknown>
let termoforro: Record<string, unknown>
let saldoAntes = 0
let receitaCriada = ''
const criados = { clientes: [] as string[], negocios: [] as string[], pedidos: [] as string[] }

beforeAll(async () => {
  const [prods, tf, adm] = await Promise.all([
    get('toledo_produtos', 'select=id,nome,unidade_venda,preco_unitario,material_revenda_id,matriz_tipo&unidade_venda=eq.UN'),
    get('toledo_produtos', 'select=id,nome,matriz_tipo&nome=eq.Telha%20Termoforro&ativo=eq.true'),
    get('toledo_profiles', 'select=user_id,nome,papel,ativo&papel=eq.admin&ativo=eq.true&limit=1'),
  ])
  parafuso = prods.find((p) => String(p.nome).startsWith('PARAFUSO AUTOBROCANTE COSTURA'))!
  cumieira = prods.find((p) => p.nome === 'Cumieira')!
  termoforro = tf[0]
  expect(parafuso, 'parafuso da migration 078').toBeTruthy()
  expect(cumieira, 'cumieira da migration 078').toBeTruthy()
  expect(termoforro, 'Telha Termoforro (a que tem receita)').toBeTruthy()
  const a = adm[0]
  perfil = { user_id: String(a.user_id), nome: String(a.nome), papel: 'admin', ativo: true, cargo_id: null, cargo_nome: null } as unknown as Perfil
  const [mat] = await get('toledo_materiais', `select=estoque_atual&id=eq.${parafuso.material_revenda_id}`)
  saldoAntes = Number(mat.estoque_atual)
})

afterAll(async () => {
  if (receitaCriada) {
    await del('toledo_receita_base_itens', `receita_id=eq.${receitaCriada}`)
    await del('toledo_receitas', `id=eq.${receitaCriada}`)
  }
  for (const pedidoId of criados.pedidos) {
    await del('toledo_movimentacao_estoque', `ref=eq.SAIDA:${pedidoId}`)
    const ops = await get('toledo_ordens_producao', `select=id&pedido_id=eq.${pedidoId}`)
    for (const op of ops) {
      await del('toledo_op_itens', `op_id=eq.${op.id}`)
      await del('toledo_eventos_status', `entidade_id=eq.${op.id}`)
    }
    await del('toledo_ordens_producao', `pedido_id=eq.${pedidoId}`)
    const itens = await get('toledo_itens_pedido', `select=id&pedido_id=eq.${pedidoId}`)
    for (const it of itens) await del('toledo_medidas', `item_id=eq.${it.id}`)
    await del('toledo_itens_pedido', `pedido_id=eq.${pedidoId}`)
    await del('toledo_eventos_status', `entidade_id=eq.${pedidoId}`)
    await del('toledo_auditoria', `entidade_id=eq.${pedidoId}`)
  }
  for (const negocioId of criados.negocios) {
    await patch('toledo_negocios', `id=eq.${negocioId}`, { pedido_id: null })
    await del('toledo_negocio_produtos', `negocio_id=eq.${negocioId}`)
    await del('toledo_atividades_crm', `negocio_id=eq.${negocioId}`)
    await del('toledo_eventos_status', `entidade_id=eq.${negocioId}`)
    await del('toledo_negocios', `id=eq.${negocioId}`)
  }
  for (const pedidoId of criados.pedidos) await del('toledo_pedidos', `id=eq.${pedidoId}`)
  for (const clienteId of criados.clientes) await del('toledo_clientes', `id=eq.${clienteId}`)
  if (parafuso?.material_revenda_id) await patch('toledo_materiais', `id=eq.${parafuso.material_revenda_id}`, { estoque_atual: saldoAntes })
  const [mat] = await get('toledo_materiais', `select=estoque_atual&id=eq.${parafuso.material_revenda_id}`)
  expect(Number(mat.estoque_atual)).toBe(saldoAntes)
  log('\n  🧹 [QA-PECAS] apagado; saldo do parafuso de volta ao que era.\n')
})

async function negocioComItens(rotulo: string, itens: Record<string, unknown>[]) {
  const [cli] = await post('toledo_clientes', { nome: `[QA-PECAS] ${rotulo}`, telefones: [] })
  criados.clientes.push(String(cli.id))
  const [neg] = await post('toledo_negocios', {
    cliente_id: cli.id, contato_nome: `[QA-PECAS] ${rotulo}`, etapa: 'LEAD', tipo_funil: 'NOVO', origem: 'QA-PECAS', cidade: 'Itapira', com_nf: true,
  })
  criados.negocios.push(String(neg.id))
  for (const it of itens) await post('toledo_negocio_produtos', { negocio_id: neg.id, desconto_pct: 0, com_nf: true, ...it })
  const { sincronizarOrcamentoDoNegocio } = await import('@/app/painel/crm/sincronizar-orcamento')
  await sincronizarOrcamentoDoNegocio(String(neg.id), perfil)
  const [depois] = await get('toledo_negocios', `select=pedido_id&id=eq.${neg.id}`)
  expect(depois.pedido_id, 'o espelho criou o pedido').toBeTruthy()
  criados.pedidos.push(String(depois.pedido_id))
  return String(depois.pedido_id)
}

// O que `itemPorUnidade` grava para o parafuso: peças em `quantidade_m`, preço fixo.
const linhaParafuso = (pecas: number) => ({
  produto_id: parafuso.id, unidade: 'UN', medidas: [], quantidade_m: pecas,
  preco_metro: Number(parafuso.preco_unitario), preco_cheio: Number(parafuso.preco_unitario), preco_piso: Number(parafuso.preco_unitario),
  subtotal: Math.round(pecas * Number(parafuso.preco_unitario) * 100) / 100,
})
const linhaTermoforro = {
  produto_id: '', unidade: 'M', medidas: [{ quantidade: 2, comprimento_m: 5, pingadeira: false, tamanho_pingadeira_cm: null }],
  quantidade_m: 10, preco_metro: 120, subtotal: 1200, tipo_telha: 'TELHA TERMOFORRO', maquina: 'TM40/980', espessura_mm: 30,
  cor_interna: 'Natural 0,40', cor_externa: 'Natural 0,40',
}

describe('[QA-PECAS] parafuso e cumieira do orçamento à expedição', () => {
  let pedidoMisto = ''

  it('1 · espelho: parafuso vira item do pedido com 500 peças, sem medida, e soma no total', async () => {
    pedidoMisto = await negocioComItens('misto', [{ ...linhaTermoforro, produto_id: termoforro.id }, linhaParafuso(500)])
    const itens = await get('toledo_itens_pedido', `select=id,produto_id,unidade,quantidade_un,area_m2,preco_m2,medidas:toledo_medidas(id)&pedido_id=eq.${pedidoMisto}`)
    const peca = itens.find((i) => i.produto_id === parafuso.id)!
    const telha = itens.find((i) => i.produto_id === termoforro.id)!
    expect(peca).toMatchObject({ unidade: 'UN', quantidade_un: 500 })
    expect(Number(peca.area_m2)).toBe(0)
    expect(Number(peca.preco_m2)).toBe(Number(parafuso.preco_unitario))
    expect(peca.medidas).toEqual([])
    expect(telha).toMatchObject({ unidade: 'M', quantidade_un: null })
    expect((telha.medidas as unknown[]).length).toBe(1)
    const [ped] = await get('toledo_pedidos', `select=valor_produtos&id=eq.${pedidoMisto}`)
    expect(Number(ped.valor_produtos)).toBe(1200 + 215)
    log(`\n  ① pedido com telha + 500 parafusos: valor R$ ${ped.valor_produtos}, peça sem medida.`)
  })

  it('2 · a migration 078 recusa peça sem quantidade e telha com preço fixo', async () => {
    const semQtd = await tentar('toledo_itens_pedido', { pedido_id: pedidoMisto, produto_id: parafuso.id, unidade: 'UN', area_m2: 0, peso_kg: 0 })
    expect(semQtd.ok).toBe(false)
    expect(semQtd.texto).toMatch(/quantidade_un_coerente/)
    const telhaComQtd = await tentar('toledo_itens_pedido', { pedido_id: pedidoMisto, produto_id: termoforro.id, unidade: 'M', quantidade_un: 3, area_m2: 0, peso_kg: 0 })
    expect(telhaComQtd.ok).toBe(false)
    const telhaPrecoFixo = await tentar('toledo_produtos', { nome: '[QA-PECAS] telha', tipo: 'OUTRO', largura_util_m: 1, comprimento_max_m: 6, unidade_venda: 'M', preco_unitario: 10, ativo: false })
    expect(telhaPrecoFixo.ok).toBe(false)
    expect(telhaPrecoFixo.texto).toMatch(/so_peca_tem_preco_fixo/)
  })

  it('3 · OP: a telha vai para a fábrica, o parafuso não', async () => {
    await patch('toledo_pedidos', `id=eq.${pedidoMisto}`, { status_pagamento: 'PAGO', liberado_em: new Date().toISOString() })
    const { gerarOrdensProducao } = await import('@/app/painel/pedidos/shared')
    const r = await gerarOrdensProducao(pedidoMisto, perfil)
    expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
    const ops = await get('toledo_ordens_producao', `select=id,op_itens:toledo_op_itens(item:toledo_itens_pedido(produto_id))&pedido_id=eq.${pedidoMisto}`)
    const produtosNaOp = ops.flatMap((o) => (o.op_itens as { item: { produto_id: string } }[]).map((x) => x.item.produto_id))
    expect(produtosNaOp).toContain(termoforro.id)
    expect(produtosNaOp).not.toContain(parafuso.id)
    log(`  ③ ${ops.length} OP(s), só com a telha.`)
  })

  it('4 · cumieira sem receita não entra na produção — e a frase diz o que cadastrar', async () => {
    const pedido = await negocioComItens('cumieira', [
      {
        produto_id: cumieira.id, unidade: 'UN', medidas: [], quantidade_m: 12, preco_metro: 50, preco_cheio: 50, subtotal: 600,
        tipo_telha: 'TELHA SIMPLES', maquina: 'TM25/1020', cor_externa: 'Natural 0,40',
      },
    ])
    const [item] = await get('toledo_itens_pedido', `select=unidade,quantidade_un&pedido_id=eq.${pedido}`)
    expect(item).toMatchObject({ unidade: 'UN', quantidade_un: 12 })
    await patch('toledo_pedidos', `id=eq.${pedido}`, { status_pagamento: 'PAGO', liberado_em: new Date().toISOString() })
    const { gerarOrdensProducao } = await import('@/app/painel/pedidos/shared')
    const r = await gerarOrdensProducao(pedido, perfil, { override: true, motivoOverride: 'QA' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.motivo).toMatch(/cumieira\) sem receita: cadastre o consumo por peça/)
    expect(await get('toledo_ordens_producao', `select=id&pedido_id=eq.${pedido}`)).toHaveLength(0)

    // Com a receita POR PEÇA cadastrada, a OP nasce — e consome receita × peças.
    // 🔴 A receita marca o item como face da bobina; sem a correção de 15/09, o
    // consumo virava o kg/m da cor × peças, e o estoque de aço andava errado.
    const jaTinha = await get('toledo_receitas', `select=id&produto_id=eq.${cumieira.id}`)
    expect(jaTinha, 'o teste só cria receita onde não existe').toHaveLength(0)
    const [bobina] = await get('toledo_materiais', 'select=id&categoria=eq.BOBINA&ativo=eq.true&limit=1')
    const [rec] = await post('toledo_receitas', { produto_id: cumieira.id })
    receitaCriada = String(rec.id)
    await post('toledo_receita_base_itens', { receita_id: rec.id, material_id: bobina.id, qtd_por_metro: 2.5, papel: 'FACE_SUPERIOR' })
    const r2 = await gerarOrdensProducao(pedido, perfil)
    expect(r2, JSON.stringify(r2)).toMatchObject({ ok: true })
    const [op] = await get('toledo_ordens_producao', `select=id,maquina_id,consumo_calculado&pedido_id=eq.${pedido}`)
    expect(op.consumo_calculado).toEqual([{ material_id: bobina.id, qtd: 30 }])
    log(`  ④ cumieira: sem receita trava; com 2,5 por peça → consumo ${JSON.stringify(op.consumo_calculado)} (12 peças).`)
  })

  it('5 · pedido só de parafuso não vira OP — mas anda: fila de retirada e carga o enxergam', async () => {
    const pedido = await negocioComItens('só parafuso', [linhaParafuso(100)])
    // Retirada: `alocarPedidoEmCarga` sai sem montar carga, e nada de romaneio
    // é escrito no banco da Toledo por este teste.
    await patch('toledo_pedidos', `id=eq.${pedido}`, { status_pagamento: 'PAGO', liberado_em: new Date().toISOString(), cliente_retira: true })
    const { gerarOrdensProducao } = await import('@/app/painel/pedidos/shared')
    const r = await gerarOrdensProducao(pedido, perfil)
    expect(r, JSON.stringify(r)).toMatchObject({ ok: true, opIds: [], semProducao: true })
    expect(await get('toledo_ordens_producao', `select=id&pedido_id=eq.${pedido}`)).toHaveLength(0)
    const [ped] = await get('toledo_pedidos', `select=sem_producao,producao_gerada_em&id=eq.${pedido}`)
    expect(ped.sem_producao).toBe(true)
    expect(ped.producao_gerada_em).toBeTruthy()

    const { listarFilaDeRetirada, recusadosParaCarga } = await import('@/app/painel/logistica/dados')
    expect((await listarFilaDeRetirada()).map((p) => p.id)).toContain(pedido)
    // Se fosse entrega, a carga aceitaria (antes recusava com "ainda não foi para produção").
    await patch('toledo_pedidos', `id=eq.${pedido}`, { cliente_retira: false, retirada_cliente: false })
    expect(await recusadosParaCarga([pedido])).toEqual([])
    // Rodar de novo não gera nada nem duplica.
    const r2 = await gerarOrdensProducao(pedido, perfil)
    expect(r2).toMatchObject({ ok: false, jaExiste: true })
    log('  ⑤ só parafuso: sem OP, marcado sem_producao, na fila de retirada e aceito na carga.')
  })

  it('6 · a saída baixa os 500 parafusos UMA vez, com o custo do dia', async () => {
    const { baixarPecasDeRevenda } = await import('@/lib/estoque-saida')
    const r1 = await baixarPecasDeRevenda(pedidoMisto, perfil.user_id)
    expect(r1).toEqual({ lancamentos: 1 })
    const r2 = await baixarPecasDeRevenda(pedidoMisto, perfil.user_id)
    expect(r2).toEqual({ lancamentos: 0 })
    const movs = await get('toledo_movimentacao_estoque', `select=material_id,tipo,qtd,custo_unit_snapshot&ref=eq.SAIDA:${pedidoMisto}`)
    expect(movs).toHaveLength(1)
    expect(movs[0]).toMatchObject({ material_id: parafuso.material_revenda_id, tipo: 'CONSUMO' })
    expect(Number(movs[0].qtd)).toBe(500)
    expect(Number(movs[0].custo_unit_snapshot)).toBe(Number(parafuso.preco_unitario))
    const [mat] = await get('toledo_materiais', `select=estoque_atual&id=eq.${parafuso.material_revenda_id}`)
    expect(Number(mat.estoque_atual)).toBe(saldoAntes - 500)
    log(`  ⑥ estoque do parafuso: ${saldoAntes} → ${mat.estoque_atual} (uma baixa só).`)
  })
})
