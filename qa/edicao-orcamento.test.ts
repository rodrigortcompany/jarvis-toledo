/**
 * EDIÇÃO DE ORÇAMENTO — dá para alterar depois de criado? o que recalcula?
 *
 * Auditoria pedida pelo Rodrigo antes da reunião de 11/08/2026: "verifica se
 * os orçamentos podem ser ALTERADOS, se conseguimos mudar o produto ele
 * atualiza...". O passo-a-passo (qa/passo-a-passo.test.ts) cobre CRIAR um
 * orçamento do zero até a entrega; ninguém tinha testado EDITAR um já criado.
 *
 * ⚠️ MESMA LIMITAÇÃO DO PASSO-A-PASSO: `editarProdutoNegocio` e
 * `sincronizarOrcamentoDoNegocio` (src/app/painel/crm/actions.ts,
 * src/app/painel/crm/sincronizar-orcamento.ts) ficam atrás de sessão —
 * importam `@/lib/data`, que importa `server-only` e `next/headers`. Fora do
 * runtime do Next isso nem resolve (confirmado empiricamente: tentar
 * importar essas funções aqui derruba o arquivo com
 * "Cannot find package 'server-only'"). Por isso as escritas abaixo
 * REPRODUZEM EXATAMENTE o que essas funções fazem, linha a linha — usando as
 * MESMAS funções de domínio que elas chamam (comprimentoTotal,
 * subtotalProdutoCRM, composicaoDaTelha, precoCalculado,
 * validarPrecoPraticado, somaSubtotais) — nunca uma cópia da regra escrita
 * aqui. O que este arquivo NÃO cobre: o clique em si (botão desabilitado,
 * guarda de tela). Isso está documentado no relatório final.
 *
 * Tudo que este arquivo cria leva o prefixo `[QA-EDICAO]` e é apagado no
 * afterAll, mesmo se um teste falhar no meio.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { composicaoDaTelha, chaveDaEspessuraNominal } from '@/domain/composicao-telha'
import { precoCalculado, type Margens } from '@/domain/margem'
import { validarPrecoPraticado } from '@/domain/precificacao'
import { descontoDoItem, resumoDeDesconto } from '@/domain/desconto-orcamento'
import { subtotalProdutoCRM, somaSubtotais } from '@/domain/crm'
import { comprimentoTotal, round2 } from '@/domain/area'
import type { InsumoCadastrado, CoresPintura } from '@/domain/composicao-telha'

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
  const r = await fetch(`${API}/${t}?${q}`, { method: 'DELETE', headers: H })
  if (!r.ok) throw new Error(`DELETE ${t}: ${await r.text()}`)
}

const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const brl = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`
const log = (s: string) => console.log(s)

const criado = {
  clienteId: '', negocioId: '', itemId: '', item2Id: '', pedidoId: '', itemPedidoId: '',
}
let insumos: InsumoCadastrado[] = []
let pinturas: CoresPintura[] = []
let margens: Margens
let vendedorId = ''
let produtoTermo: Record<string, unknown> = {}
let produtoSimples: Record<string, unknown> = {}
const PERFIL = 'TM40/980' // ambos os tipos rodam em qualquer máquina (maquinas: null)
const CASCATA = { espessura: chaveDaEspessuraNominal(30), cor_interna: 'Natural 0,50', cor_externa: 'Natural 0,50' }

beforeAll(async () => {
  const [cores, mats, cfg, prods, vend] = await Promise.all([
    get('toledo_cores', 'select=*'),
    get('toledo_materiais', 'select=*&usa_no_preco=eq.true'),
    get('toledo_precificacao_config', 'select=*&id=eq.1'),
    get('toledo_produtos', 'select=*&ativo=eq.true&matriz_tipo=not.is.null'),
    get('toledo_profiles', 'select=user_id,nome&papel=eq.vendedor&ativo=eq.true&limit=1'),
  ])
  insumos = [
    ...cores.filter((c) => (c.tipo === 'NATURAL' || c.tipo === 'PP') && c.ativo !== false && n(c.custo_bruto) > 0)
      .map<InsumoCadastrado>((c) => ({
        grupo: 'BOBINA', nome: String(c.nome), chave: String(c.nome), codigo: String(c.codigo_bobina ?? c.nome),
        natural: c.tipo === 'NATURAL', custo_bruto: n(c.custo_bruto), icms_pct: n(c.icms_pct), ipi_pct: n(c.ipi_pct),
        pis_cofins_pct: n(c.pis_cofins_pct), frete: n(c.frete), unidade: 'kg', peso_kg_por_metro: n(c.peso_kg_por_metro),
      })),
    ...mats.filter((m) => m.ativo !== false && m.grupo_preco && m.chave_preco)
      .map<InsumoCadastrado>((m) => ({
        grupo: m.grupo_preco as InsumoCadastrado['grupo'], nome: String(m.rotulo_preco ?? m.nome),
        chave: String(m.chave_preco), codigo: String(m.nome), custo_bruto: n(m.custo_referencia),
        icms_pct: n(m.icms_pct), ipi_pct: n(m.ipi_pct), pis_cofins_pct: n(m.pis_cofins_pct), frete: n(m.frete),
        unidade: m.unidade === 'kg' ? 'kg' : 'pc', peso_kg_por_metro: n(m.peso_kg_por_metro),
      })),
  ]
  pinturas = cores.filter((c) => c.tipo === 'ELETROSTATICA' && c.ativo !== false && n(c.preco_adicional_m2) > 0)
    .map<CoresPintura>((c) => ({ nome: String(c.nome), valor: n(c.preco_adicional_m2) }))
  const k = cfg[0] ?? {}
  margens = {
    com_papel: { ACIMA_100: n(k.markup_com_papel_acima_100), ACIMA_50: n(k.markup_com_papel_acima_50), ABAIXO_50: n(k.markup_com_papel_abaixo_50) },
    sem_papel: { ACIMA_100: n(k.markup_sem_papel_acima_100), ACIMA_50: n(k.markup_sem_papel_acima_50), ABAIXO_50: n(k.markup_sem_papel_abaixo_50) },
    revenda: null,
    adicional_limpeza: n(k.adicional_limpeza),
  }
  produtoTermo = prods.find((p) => String(p.matriz_tipo) === 'TELHA TERMO') as Record<string, unknown>
  produtoSimples = prods.find((p) => String(p.matriz_tipo) === 'TELHA SIMPLES') as Record<string, unknown>
  vendedorId = String(vend[0]?.user_id ?? '')
  if (!produtoTermo || !produtoSimples) throw new Error('Pré-requisito de dados ausente: preciso de TELHA TERMO e TELHA SIMPLES ativos no catálogo.')
})

afterAll(async () => {
  if (criado.itemPedidoId) {
    await del('toledo_medidas', `item_id=eq.${criado.itemPedidoId}`)
    await del('toledo_itens_pedido', `id=eq.${criado.itemPedidoId}`)
  }
  if (criado.negocioId) await patch('toledo_negocios', `id=eq.${criado.negocioId}`, { pedido_id: null })
  if (criado.pedidoId) await del('toledo_pedidos', `id=eq.${criado.pedidoId}`)
  if (criado.item2Id) await del('toledo_negocio_produtos', `id=eq.${criado.item2Id}`)
  if (criado.itemId) await del('toledo_negocio_produtos', `id=eq.${criado.itemId}`)
  if (criado.negocioId) {
    await del('toledo_negocio_produtos', `negocio_id=eq.${criado.negocioId}`) // rede — não deve sobrar nada
    await del('toledo_atividades_crm', `negocio_id=eq.${criado.negocioId}`)
    await del('toledo_negocios', `id=eq.${criado.negocioId}`)
  }
  if (criado.clienteId) await del('toledo_clientes', `id=eq.${criado.clienteId}`)
  log('\n  🧹 Tudo que o teste de edição criou foi apagado.\n')
})

describe('EDIÇÃO DE ORÇAMENTO — dá para alterar, e o que recalcula', () => {
  it('1 · cria um negócio com um item (Telha Termoacústica)', async () => {
    const [cli] = await post('toledo_clientes', {
      nome: '[QA-EDICAO] Construtora Teste Edição',
      telefones: ['19999991111'],
      vendedor_dono_id: vendedorId || null,
    })
    criado.clienteId = String(cli.id)

    const [neg] = await post('toledo_negocios', {
      cliente_id: criado.clienteId,
      contato_nome: '[QA-EDICAO] Comprador',
      contato_telefone: '19999991111',
      vendedor_id: vendedorId || null,
      etapa: 'LEAD',
      tipo_funil: 'NOVO',
      origem: 'QA',
      cidade: 'Itapira',
      com_nf: true,
    })
    criado.negocioId = String(neg.id)

    const metros = comprimentoTotal([{ quantidade: 2, comprimento_m: 6 }]) // 12 m
    const comp = composicaoDaTelha(
      { tipo: 'TELHA TERMO', maquina: PERFIL, ...CASCATA },
      { insumos, pinturas, adicionalLimpeza: margens.adicional_limpeza },
    )
    if (!comp.ok) throw new Error(`não compôs TELHA TERMO: ${comp.faltando.join(', ')}`)
    const p = precoCalculado(comp.custo, margens, metros, 'COM_NF')
    const precoPraticado = round2((p.cheio + (p.piso ?? p.cheio)) / 2)
    const subtotal = subtotalProdutoCRM(metros, precoPraticado, 0)

    const [item] = await post('toledo_negocio_produtos', {
      negocio_id: criado.negocioId,
      produto_id: produtoTermo.id,
      medidas: [{ quantidade: 2, comprimento_m: 6, pingadeira: false, tamanho_pingadeira_cm: null }],
      quantidade_m: metros,
      preco_metro: precoPraticado,
      desconto_pct: 0,
      preco_cheio: p.cheio,
      preco_piso: p.piso,
      subtotal,
      tipo_telha: 'TELHA TERMO',
      maquina: PERFIL,
      espessura_mm: 30,
      cor_interna: CASCATA.cor_interna,
      cor_externa: CASCATA.cor_externa,
      com_nf: true,
    })
    criado.itemId = String(item.id)

    log(`\n  ① item criado: Termoacústica, ${metros} m, ${brl(precoPraticado)}/m → ${brl(subtotal)}`)
    log(`     ideal ${brl(p.cheio)}/m · piso ${brl(p.piso ?? 0)}/m`)
    expect(n(item.subtotal)).toBeCloseTo(subtotal, 2)
    expect(n(item.quantidade_m)).toBe(metros)
  })

  it('2 · editar as MEDIDAS recalcula quantidade e subtotal de verdade', async () => {
    // Vendedora mexeu só na medida — o campo de preço não foi tocado, exatamente
    // como o form faz (o preço só é sobrescrito quando o campo está vazio).
    const antes = await get('toledo_negocio_produtos', `select=preco_metro,quantidade_m,subtotal&id=eq.${criado.itemId}`)
    const precoAntigo = n(antes[0].preco_metro)
    const metrosNovos = comprimentoTotal([{ quantidade: 3, comprimento_m: 10 }]) // 30 m
    const comp = composicaoDaTelha(
      { tipo: 'TELHA TERMO', maquina: PERFIL, ...CASCATA },
      { insumos, pinturas, adicionalLimpeza: margens.adicional_limpeza },
    )
    if (!comp.ok) throw new Error('não compôs TELHA TERMO na 2ª faixa')
    const pNovo = precoCalculado(comp.custo, margens, metrosNovos, 'COM_NF')
    // A mesma trava que editarProdutoNegocio roda (actions.ts:653) antes de gravar.
    const valido = validarPrecoPraticado(precoAntigo, pNovo.piso)
    expect(valido.ok).toBe(true) // se isto falhar, o cenário de teste precisa de outro par de metros

    const subtotalNovo = subtotalProdutoCRM(metrosNovos, precoAntigo, 0)
    await patch('toledo_negocio_produtos', `id=eq.${criado.itemId}`, {
      medidas: [{ quantidade: 3, comprimento_m: 10, pingadeira: false, tamanho_pingadeira_cm: null }],
      quantidade_m: metrosNovos,
      preco_cheio: pNovo.cheio,
      preco_piso: pNovo.piso,
      subtotal: subtotalNovo,
    })

    const [depois] = await get('toledo_negocio_produtos', `select=quantidade_m,subtotal,preco_cheio,preco_piso&id=eq.${criado.itemId}`)
    log(`\n  ② medida 12m → 30m, preço mantido em ${brl(precoAntigo)}/m`)
    log(`     subtotal ${brl(n(antes[0].subtotal))} → ${brl(n(depois.subtotal))}`)
    expect(n(depois.quantidade_m)).toBe(metrosNovos)
    expect(n(depois.subtotal)).toBeCloseTo(subtotalNovo, 2)
    expect(n(depois.subtotal)).not.toBeCloseTo(n(antes[0].subtotal), 2) // realmente mudou
  })

  it('3 · ACHADO: trocar o PRODUTO em edição NÃO recalcula o preço praticado', async () => {
    // A tela pré-carrega o campo de preço com o valor PRATICADO do produto
    // anterior (painel-negocio.tsx produtoParaInicial, linha ~1006) e o
    // onChange de escolher produto EXPLICITAMENTE não mexe nesse campo quando
    // ele já tem valor (painel-negocio.tsx escolherProduto, linhas 1186-1190:
    // "NÃO mexe no preço... só preenche quando... o campo está vazio").
    // Reproduzimos aqui o payload que o SERVIDOR de fato recebe nesse caminho:
    // produto novo (Simples), preço do produto ANTERIOR (Termoacústica).
    const [antes] = await get('toledo_negocio_produtos', 'select=preco_metro,quantidade_m,preco_cheio&id=eq.' + criado.itemId)
    const precoStale = n(antes.preco_metro) // preço "velho" da Termoacústica
    const metros = n(antes.quantidade_m) // 30 m, sem mexer na medida desta vez

    const compSimples = composicaoDaTelha(
      // Chapa única: composicaoDaTelha lê `cor_unica`, não cor_interna/cor_externa.
      { tipo: 'TELHA SIMPLES', maquina: PERFIL, ...CASCATA, cor_unica: CASCATA.cor_interna },
      { insumos, pinturas, adicionalLimpeza: margens.adicional_limpeza },
    )
    if (!compSimples.ok) throw new Error(`não compôs TELHA SIMPLES: ${compSimples.faltando.join(', ')}`)
    const pSimples = precoCalculado(compSimples.custo, margens, metros, 'COM_NF')

    log(`\n  ③ trocando Termoacústica → Simples, preço do campo intocado`)
    log(`     preço no campo (velho, da Termo): ${brl(precoStale)}/m`)
    log(`     ideal do produto NOVO (Simples):  ${brl(pSimples.cheio)}/m`)
    log(`     piso do produto NOVO (Simples):   ${brl(pSimples.piso ?? 0)}/m`)
    expect(pSimples.cheio).toBeLessThan(n(antes.preco_cheio)) // Simples é mesmo mais barata — troca é significativa

    // A MESMA trava que o servidor roda (actions.ts:653) — só olha o PISO.
    const validacao = validarPrecoPraticado(precoStale, pSimples.piso)
    log(`     trava do mínimo contra o produto NOVO: ${validacao.ok ? 'PASSA (não pega sobrepreço)' : validacao.motivo}`)
    expect(validacao.ok).toBe(true) // a trava não protege contra preço ALTO demais, só BAIXO demais

    // Grava exatamente como o servidor gravaria: produto/tipo do NOVO produto,
    // preco_cheio/preco_piso recalculados corretamente pro produto NOVO — mas
    // preco_metro/subtotal ficam com o número do produto ANTERIOR.
    const subtotalStale = subtotalProdutoCRM(metros, precoStale, 0)
    await patch('toledo_negocio_produtos', `id=eq.${criado.itemId}`, {
      produto_id: produtoSimples.id,
      tipo_telha: 'TELHA SIMPLES',
      preco_cheio: pSimples.cheio,
      preco_piso: pSimples.piso,
      subtotal: subtotalStale,
      // preco_metro NÃO entra no patch — fica o valor antigo, como a tela manda.
    })

    const [depois] = await get(
      'toledo_negocio_produtos',
      `select=produto_id,preco_metro,preco_cheio,preco_piso,subtotal&id=eq.${criado.itemId}`,
    )
    const sobrepreco = n(depois.preco_metro) - n(depois.preco_cheio)
    log(`     ESTADO GRAVADO: produto=Simples, preço cobrado=${brl(n(depois.preco_metro))}/m, ideal do produto atual=${brl(n(depois.preco_cheio))}/m`)
    log(`     sobrepreço por metro: ${brl(sobrepreco)} × ${metros} m = ${brl(round2(sobrepreco * metros))} cobrados a mais que o "ideal" do produto que está de fato no orçamento`)

    expect(depois.produto_id).toBe(produtoSimples.id) // produto realmente trocou
    expect(n(depois.preco_metro)).toBeCloseTo(precoStale, 2) // preço NÃO acompanhou
    expect(n(depois.preco_metro)).toBeGreaterThan(n(depois.preco_cheio)) // preço cobrado > ideal do produto atual — inversão que nenhuma trava pega

    // E a proposta impressa (resumoDeDesconto/descontoDoItem) nem avisa: desconto
    // negativo é grampeado em zero, então o cliente não vê nada de estranho.
    const descontoDoItemStale = descontoDoItem({
      quantidade_m: metros, preco_cheio: n(depois.preco_cheio), preco_metro: n(depois.preco_metro), desconto_pct: 0, subtotal: n(depois.subtotal),
    })
    log(`     desconto mostrado na proposta para este item: ${brl(descontoDoItemStale)} (não acusa o sobrepreço)`)
    expect(descontoDoItemStale).toBe(0)
  })

  it('4 · pedido LIBERADO: a trava é só de aplicação — o banco não impede a divergência', async () => {
    const [item] = await get('toledo_negocio_produtos', `select=produto_id,preco_metro,quantidade_m,subtotal&id=eq.${criado.itemId}`)
    const [ped] = await post('toledo_pedidos', {
      cliente_id: criado.clienteId,
      vendedor_id: vendedorId || null,
      origem: 'CRM',
      valor_produtos: n(item.subtotal),
      valor_frete: 0,
      valor_total: n(item.subtotal),
    })
    criado.pedidoId = String(ped.id)
    await patch('toledo_negocios', `id=eq.${criado.negocioId}`, { pedido_id: criado.pedidoId })

    const [itPed] = await post('toledo_itens_pedido', {
      pedido_id: criado.pedidoId,
      produto_id: item.produto_id,
      cor: CASCATA.cor_externa,
      cor_superior: CASCATA.cor_externa,
      cor_inferior: CASCATA.cor_interna,
      isolante_tipo: null,
      isolante_espessura_mm: 30,
      maquina: PERFIL,
      preco_m2: n(item.preco_metro),
      desconto_pct: 0,
      area_m2: n(item.quantidade_m),
      peso_kg: 0,
      complementos: [],
    })
    criado.itemPedidoId = String(itPed.id)
    const valorTotalOriginal = n(ped.valor_total)

    // LIBERA — o mesmo claim atômico de pedidos/actions.ts liberarPedido:653.
    await patch('toledo_pedidos', `id=eq.${criado.pedidoId}`, { liberado_em: new Date().toISOString() })
    log(`\n  ④ pedido liberado (simulação da liberação financeira)`)

    // 4a) a MESMA condição que sincronizarOrcamentoDoNegocio usa para decidir
    // se reescreve o cabeçalho (sincronizar-orcamento.ts:174-178: `.eq('id',
    // pedidoId).is('liberado_em', null)`) — deve devolver ZERO linhas afetadas.
    const tentativaSync = await patch('toledo_pedidos', `id=eq.${criado.pedidoId}&liberado_em=is.null`, { valor_total: 999999 })
    log(`     tentativa de sincronizar o cabeçalho pós-liberação: ${tentativaSync.length} linha(s) afetada(s) (esperado: 0)`)
    expect(tentativaSync.length).toBe(0) // confirma que a trava DE APLICAÇÃO funciona quando o código passa por ela

    // 4b) mas nada no BANCO impede editar toledo_negocio_produtos livremente,
    // pedido liberado ou não — não há FK/trigger ligando as duas tabelas.
    const precoNovoNoCRM = round2(n(item.preco_metro) * 1.5)
    const subtotalNovoNoCRM = subtotalProdutoCRM(n(item.quantidade_m), precoNovoNoCRM, 0)
    const escritaCRM = await patch('toledo_negocio_produtos', `id=eq.${criado.itemId}`, {
      preco_metro: precoNovoNoCRM, subtotal: subtotalNovoNoCRM,
    })
    log(`     edição no CRM após liberação: ${escritaCRM.length} linha(s) gravada(s) SEM ERRO (preço foi para ${brl(precoNovoNoCRM)}/m)`)
    expect(escritaCRM.length).toBe(1) // o banco aceitou a escrita — nada trava aqui

    // 4c) e o documento (pedido/itens) fica PARADO no valor antigo — só quem
    // chama sincronizarOrcamentoDoNegocio (código de aplicação) é que evita a
    // divergência; sem essa chamada, ninguém avisa.
    const [pedDepois] = await get('toledo_pedidos', `select=valor_total&id=eq.${criado.pedidoId}`)
    const [itPedDepois] = await get('toledo_itens_pedido', `select=preco_m2&id=eq.${criado.itemPedidoId}`)
    log(`     pedido.valor_total continua ${brl(n(pedDepois.valor_total))} (era ${brl(valorTotalOriginal)}) — CRM já mostra outro preço`)
    expect(n(pedDepois.valor_total)).toBeCloseTo(valorTotalOriginal, 2) // não acompanhou
    expect(n(itPedDepois.preco_m2)).toBeCloseTo(n(item.preco_metro), 2) // OP/item de produção ficou com o preço ANTIGO
    expect(n(itPedDepois.preco_m2)).not.toBeCloseTo(precoNovoNoCRM, 2) // e não com o que o CRM mostra agora
  })

  it('5 · adicionar e remover item: o total do orçamento fecha', async () => {
    const metros2 = comprimentoTotal([{ quantidade: 1, comprimento_m: 5 }]) // 5 m, item livre simples
    const preco2 = 80 // preço de item livre, arbitrário e válido
    const subtotal2 = subtotalProdutoCRM(metros2, preco2, 0)
    const [item2] = await post('toledo_negocio_produtos', {
      negocio_id: criado.negocioId,
      produto_id: null,
      descricao: '[QA-EDICAO] item livre extra',
      medidas: [{ quantidade: 1, comprimento_m: 5, pingadeira: false, tamanho_pingadeira_cm: null }],
      quantidade_m: metros2,
      preco_metro: preco2,
      desconto_pct: 0,
      subtotal: subtotal2,
      com_nf: true,
    })
    criado.item2Id = String(item2.id)

    const comDois = await get('toledo_negocio_produtos', `select=subtotal&negocio_id=eq.${criado.negocioId}`)
    const totalComDois = somaSubtotais(comDois.map((r) => n(r.subtotal)))
    const resumo2itens = resumoDeDesconto(
      (await get('toledo_negocio_produtos', `select=quantidade_m,preco_metro,desconto_pct,preco_cheio,subtotal&negocio_id=eq.${criado.negocioId}`)) as never,
    )
    log(`\n  ⑤ com 2 itens: total ${brl(totalComDois)} (resumoDeDesconto: ${brl(resumo2itens.total)})`)
    expect(totalComDois).toBeCloseTo(resumo2itens.total, 2)

    await del('toledo_negocio_produtos', `id=eq.${criado.item2Id}`)
    criado.item2Id = '' // já apagado — não repetir no afterAll

    const comUm = await get('toledo_negocio_produtos', `select=subtotal&negocio_id=eq.${criado.negocioId}`)
    const totalComUm = somaSubtotais(comUm.map((r) => n(r.subtotal)))
    log(`     removido o item extra: total volta a ${brl(totalComUm)}`)
    expect(comUm.length).toBe(1)
    expect(totalComUm).toBeCloseTo(totalComDois - subtotal2, 2)
  })
})
