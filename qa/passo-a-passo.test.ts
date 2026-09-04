/**
 * PASSO A PASSO DE PONTA A PONTA — uma venda de verdade, do lead à entrega.
 *
 * Cria registros REAIS no banco, leva um negócio por todas as etapas e apaga
 * tudo no fim. Cada decisão do caminho (preço, trava do mínimo, transição de
 * funil, escolha de máquina, sugestão de veículo, régua do romaneio) é tomada
 * pela FUNÇÃO DE DOMÍNIO que o sistema usa em produção — não por uma cópia da
 * regra escrita aqui.
 *
 * ⚠️ O QUE ISTO **NÃO** COBRE: os cliques. As server actions ficam atrás de
 * sessão, então as escritas abaixo espelham o que elas gravam em vez de passar
 * por elas. Botão desabilitado na hora errada, tela que quebra ao carregar ou
 * guarda de permissão furada NÃO aparecem aqui — isso só com login de teste.
 *
 * Tudo que este arquivo cria leva o prefixo `[QA]` e é removido no último passo.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { composicaoDaTelha, chaveDaEspessuraNominal } from '@/domain/composicao-telha'
import { precoCalculado, type Margens } from '@/domain/margem'
import { validarPrecoPraticado } from '@/domain/precificacao'
import { resumoDeDesconto, validarValorPraticado, precoPraticado, descontoEquivalente } from '@/domain/desconto-orcamento'
import { subtotalProdutoCRM, podeMoverEtapa } from '@/domain/crm'
import { escolherMaquina, maquinaDoPerfil, type MaquinaCapaz } from '@/domain/kanban'
import { sugerirVeiculo, pedidoProntoParaCarga, type VeiculoCapacidade } from '@/domain/carga'
import { podeAvancarRomaneio, proximoStatus, ocupacaoPeso } from '@/domain/romaneio'
import { comprimentoTotal } from '@/domain/area'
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

// Estado que atravessa os passos.
const criado = { clienteId: '', negocioId: '', itemId: '', pedidoId: '', itemPedidoId: '', opId: '', romaneioId: '' }
let insumos: InsumoCadastrado[] = []
let pinturas: CoresPintura[] = []
let margens: Margens
let vendedorId = ''
let produto: Record<string, unknown> = {}
let precoDaVenda = { ideal: 0, minimo: 0, praticado: 0, metros: 0, subtotal: 0 }
/** Perfil escolhido na venda — de propósito DIFERENTE do tipo do cadastro. */
const PERFIL_VENDIDO = 'TM40/980'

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
  produto = prods.find((p) => String(p.matriz_tipo) === 'TELHA TERMO') ?? prods[0]
  vendedorId = String(vend[0]?.user_id ?? '')
})

afterAll(async () => {
  // Ordem inversa das dependências. Sem isto sobra lixo no funil do Kaique.
  if (criado.romaneioId) {
    await del('toledo_romaneio_pedidos', `romaneio_id=eq.${criado.romaneioId}`)
    await del('toledo_romaneios', `id=eq.${criado.romaneioId}`)
  }
  if (criado.opId) {
    await del('toledo_op_itens', `op_id=eq.${criado.opId}`)
    await del('toledo_ordens_producao', `id=eq.${criado.opId}`)
  }
  if (criado.itemPedidoId) {
    await del('toledo_medidas', `item_id=eq.${criado.itemPedidoId}`)
    await del('toledo_itens_pedido', `id=eq.${criado.itemPedidoId}`)
  }
  if (criado.negocioId) {
    await patch('toledo_negocios', `id=eq.${criado.negocioId}`, { pedido_id: null })
    await del('toledo_negocio_produtos', `negocio_id=eq.${criado.negocioId}`)
    await del('toledo_atividades_crm', `negocio_id=eq.${criado.negocioId}`)
    await del('toledo_negocios', `id=eq.${criado.negocioId}`)
  }
  if (criado.pedidoId) await del('toledo_pedidos', `id=eq.${criado.pedidoId}`)
  if (criado.clienteId) await del('toledo_clientes', `id=eq.${criado.clienteId}`)
  log('\n  🧹 Tudo que o teste criou foi apagado.\n')
})

describe('PASSO A PASSO — do lead à entrega', () => {
  it('1 · o lead entra no funil', async () => {
    const [cli] = await post('toledo_clientes', {
      nome: '[QA] Construtora Teste Ponta a Ponta',
      telefones: ['19999990000'],
      // Endereço do cliente vive em `toledo_enderecos`, não aqui.
      vendedor_dono_id: vendedorId || null,
    })
    criado.clienteId = String(cli.id)

    const [neg] = await post('toledo_negocios', {
      cliente_id: criado.clienteId,
      contato_nome: '[QA] Comprador',
      contato_telefone: '19999990000',
      vendedor_id: vendedorId || null,
      etapa: 'LEAD',
      tipo_funil: 'NOVO',
      origem: 'QA',
      cidade: 'Itapira',
      com_nf: true,
    })
    criado.negocioId = String(neg.id)
    log(`\n  ① Lead criado no funil — cliente "[QA] Construtora Teste", etapa LEAD.`)
    expect(neg.etapa).toBe('LEAD')
  })

  it('2 · a vendedora escolhe a telha e vê ideal × mínimo', () => {
    const sel = {
      tipo: String(produto.matriz_tipo),
      maquina: PERFIL_VENDIDO,
      espessura: chaveDaEspessuraNominal(30),
      cor_unica: 'Natural 0,50',
      cor_interna: 'Natural 0,50',
      cor_externa: 'Natural 0,50',
    }
    const comp = composicaoDaTelha(sel, { insumos, pinturas, adicionalLimpeza: margens.adicional_limpeza })
    if (!comp.ok) throw new Error(`não compôs: ${comp.faltando.join(', ')}`)

    // 3 peças de 8 m = 24 m lineares → faixa ABAIXO_50.
    precoDaVenda.metros = comprimentoTotal([{ quantidade: 3, comprimento_m: 8 }])
    const p = precoCalculado(comp.custo, margens, precoDaVenda.metros, 'COM_NF')
    precoDaVenda.ideal = p.cheio
    precoDaVenda.minimo = p.piso as number

    log(`\n  ② ${produto.nome}`)
    log(`     custo/m: ${brl(comp.custo.totalLiquido)} c/ crédito · ${brl(comp.custo.totalBruto)} sem`)
    log(`     ${precoDaVenda.metros} m → faixa ${p.faixa}`)
    log(`     VALOR IDEAL  ${brl(precoDaVenda.ideal)}/m`)
    log(`     VALOR MÍNIMO ${brl(precoDaVenda.minimo)}/m`)

    expect(precoDaVenda.ideal).toBeGreaterThan(0)
    expect(precoDaVenda.minimo).toBeGreaterThan(0)
    expect(precoDaVenda.minimo).toBeLessThanOrEqual(precoDaVenda.ideal)
  })

  it('3 · tentar vender abaixo do mínimo é BARRADO — na tela e no servidor', () => {
    const furo = precoDaVenda.minimo - 5
    const tela = validarValorPraticado(furo, precoDaVenda.minimo, precoDaVenda.ideal)
    const servidor = validarPrecoPraticado(furo, precoDaVenda.minimo)
    log(`\n  ③ tentativa de ${brl(furo)}/m → RECUSADO`)
    log(`     "${tela.ok ? '' : tela.motivo}"`)
    expect(tela.ok).toBe(false)
    expect(servidor.ok).toBe(false)
  })

  it('4 · vende com desconto e o item é gravado', async () => {
    // Fecha no meio do caminho entre o mínimo e o ideal.
    precoDaVenda.praticado = Math.round(((precoDaVenda.minimo + precoDaVenda.ideal) / 2) * 100) / 100
    expect(validarPrecoPraticado(precoDaVenda.praticado, precoDaVenda.minimo).ok).toBe(true)

    precoDaVenda.subtotal = subtotalProdutoCRM(precoDaVenda.metros, precoDaVenda.praticado, 0)
    const [item] = await post('toledo_negocio_produtos', {
      negocio_id: criado.negocioId,
      produto_id: produto.id,
      medidas: [{ quantidade: 3, comprimento_m: 8, pingadeira: false, tamanho_pingadeira_cm: null }],
      quantidade_m: precoDaVenda.metros,
      // ⚠️ O VALOR PRATICADO, e desconto zero — a mudança de 08/08.
      preco_metro: precoDaVenda.praticado,
      desconto_pct: 0,
      preco_cheio: precoDaVenda.ideal,
      preco_piso: precoDaVenda.minimo,
      subtotal: precoDaVenda.subtotal,
      tipo_telha: produto.matriz_tipo,
      maquina: PERFIL_VENDIDO,
      espessura_mm: 30,
      cor_interna: 'Natural 0,50',
      cor_externa: 'Natural 0,50',
      com_nf: true,
    })
    criado.itemId = String(item.id)

    log(`\n  ④ vendido a ${brl(precoDaVenda.praticado)}/m × ${precoDaVenda.metros} m = ${brl(precoDaVenda.subtotal)}`)
    // A alçada enxerga o desconto DEDUZIDO do valor, não um campo digitado.
    log(`     alçada enxerga ${descontoEquivalente(precoDaVenda.praticado, precoDaVenda.ideal).toFixed(2)}% de desconto`)
    expect(n(item.subtotal)).toBeCloseTo(precoDaVenda.subtotal, 2)
    // O que se cobra é exatamente o que se combinou — sem perder centavo.
    expect(precoPraticado(item as never)).toBe(precoDaVenda.praticado)
  })

  it('5 · a proposta mostra o desconto em REAIS, e a conta fecha', async () => {
    const itens = await get('toledo_negocio_produtos', `select=quantidade_m,preco_metro,desconto_pct,preco_cheio,subtotal&negocio_id=eq.${criado.negocioId}`)
    const r = resumoDeDesconto(itens as never)
    log(`\n  ⑤ proposta ao cliente:`)
    log(`     Valor     ${brl(r.valorCheio)}`)
    log(`     Desconto − ${brl(r.desconto)}`)
    log(`     TOTAL     ${brl(r.total)}`)
    expect(r.temDesconto).toBe(true)
    expect(r.valorCheio - r.desconto).toBeCloseTo(r.total, 2)
  })

  it('6 · o negócio é GANHO e vira orçamento numerado', async () => {
    // A régua do funil é a real; só a escrita é espelhada.
    const podeVender = podeMoverEtapa('NEGOCIACAO', 'VENDIDO', false)
    expect(podeVender.ok && podeVender.exigeConfirmacao).toBe(true)

    await patch('toledo_negocios', `id=eq.${criado.negocioId}`, { etapa: 'VENDIDO', ganho_em: new Date().toISOString() })

    const [ped] = await post('toledo_pedidos', {
      cliente_id: criado.clienteId,
      vendedor_id: vendedorId || null,
      origem: 'CRM',
      valor_produtos: precoDaVenda.subtotal,
      valor_frete: 0,
      valor_total: precoDaVenda.subtotal,
    })
    criado.pedidoId = String(ped.id)
    await patch('toledo_negocios', `id=eq.${criado.negocioId}`, { pedido_id: criado.pedidoId })

    const [it] = await post('toledo_itens_pedido', {
      pedido_id: criado.pedidoId,
      produto_id: produto.id,
      cor: 'Natural 0,50',
      cor_superior: 'Natural 0,50',
      cor_inferior: 'Natural 0,50',
      isolante_tipo: 'EPS',
      isolante_espessura_mm: 30,
      maquina: PERFIL_VENDIDO,
      preco_m2: precoDaVenda.praticado,
      desconto_pct: 0,
      area_m2: precoDaVenda.metros,
      peso_kg: 0,
      complementos: [],
    })
    criado.itemPedidoId = String(it.id)
    await post('toledo_medidas', [{ item_id: criado.itemPedidoId, quantidade: 3, comprimento_m: 8 }])

    log(`\n  ⑥ GANHO → Orçamento nº ${ped.numero} gerado · total ${brl(n(ped.valor_total))}`)
    expect(ped.numero).toBeTruthy()
    expect(ped.liberado_em).toBeFalsy() // ainda é ORÇAMENTO, não pedido
  })

  it('7 · liberado → vira PEDIDO e entra no PCP', async () => {
    const [ped] = await patch('toledo_pedidos', `id=eq.${criado.pedidoId}`, { liberado_em: new Date().toISOString() })
    log(`\n  ⑦ liberado em ${String(ped.liberado_em).slice(0, 10)} → agora é Pedido nº ${ped.numero}`)

    const maquinas = (await get('toledo_maquinas', 'select=*')).map((m) => ({
      id: String(m.id), nome: String(m.nome), ativo: m.ativo !== false,
      tipos_produto: (m.tipos_produto as string[]) ?? [],
      status_operacional: (m.status_operacional as string) ?? 'OPERANDO',
      capacidade_m2_dia: n(m.capacidade_m2_dia),
    })) as MaquinaCapaz[]

    // 🔴 A CORREÇÃO DE 08/08: o perfil vendido manda, não o tipo do cadastro.
    // "Telha Termo" tem tipo TRAPEZIO_25 — sem isto a OP iria para o TM25/1020
    // mesmo com a venda fechada em TM40/980.
    const pelaVenda = maquinaDoPerfil(PERFIL_VENDIDO, maquinas)
    const peloTipo = escolherMaquina(String(produto.tipo), maquinas)
    const escolhida = pelaVenda ?? peloTipo
    expect(escolhida).not.toBeNull()
    expect(escolhida!.nome).toBe(PERFIL_VENDIDO)
    log(`     perfil vendido: ${PERFIL_VENDIDO} · pelo tipo do cadastro seria: ${peloTipo?.nome ?? '—'}`)

    const [op] = await post('toledo_ordens_producao', {
      pedido_id: criado.pedidoId, status: 'PENDENTE', maquina_id: escolhida!.id,
    })
    criado.opId = String(op.id)
    await post('toledo_op_itens', [{ op_id: criado.opId, item_id: criado.itemPedidoId }])
    log(`     OP criada em ${escolhida!.nome} · status PENDENTE`)
    expect(op.status).toBe('PENDENTE')
  })

  it('8 · produção anda até FINALIZADO', async () => {
    for (const s of ['EM_PRODUCAO', 'FINALIZADO']) {
      await patch('toledo_ordens_producao', `id=eq.${criado.opId}`, { status: s })
    }
    const [op] = await get('toledo_ordens_producao', `select=status&id=eq.${criado.opId}`)
    log(`\n  ⑧ produção: PENDENTE → EM_PRODUCAO → ${op.status}`)
    expect(op.status).toBe('FINALIZADO')

    const ops = await get('toledo_ordens_producao', `select=status&pedido_id=eq.${criado.pedidoId}`)
    const pronto = pedidoProntoParaCarga(ops.map((o) => String(o.status)))
    log(`     pedido pronto para carga: ${pronto ? 'SIM' : 'não'}`)
    expect(pronto).toBe(true)
  })

  it('9 · carga: o sistema sugere o veículo', async () => {
    const veiculos = await get('toledo_veiculos', 'select=*&ativo=eq.true')
    const frota: VeiculoCapacidade[] = veiculos.map((v) => ({
      id: String(v.id), identificacao: String(v.identificacao ?? v.placa ?? v.id),
      capacidadeKg: n(v.capacidade_peso_kg) || null,
    }))
    // 24 m de telha termo ≈ 4,5 kg/m por face + isolante ≈ 250 kg.
    const pesoEstimado = Math.round(precoDaVenda.metros * 10.4)
    const sugestao = sugerirVeiculo(pesoEstimado, frota)
    expect(sugestao).not.toBeNull()
    const ocup = ocupacaoPeso(pesoEstimado, sugestao!.veiculo.capacidadeKg)
    log(`\n  ⑨ carga de ~${pesoEstimado} kg → ${sugestao!.veiculo.identificacao} (${ocup.pct}% da capacidade)`)
    expect(sugestao!.cabe).toBe(true)
    expect(ocup.excedido).toBe(false)
  })

  it('10 · romaneio: separação → carregamento → rota → entregue', async () => {
    const veiculos = await get('toledo_veiculos', 'select=id&ativo=eq.true&limit=1')
    const [rom] = await post('toledo_romaneios', {
      veiculo_id: veiculos[0]?.id ?? null,
      status: 'MONTANDO',
      data_prevista: new Date().toISOString().slice(0, 10),
    })
    criado.romaneioId = String(rom.id)
    await post('toledo_romaneio_pedidos', [{ romaneio_id: criado.romaneioId, pedido_id: criado.pedidoId, ordem: 1 }])

    let atual = 'MONTANDO' as Parameters<typeof proximoStatus>[0]
    const trilha = [atual as string]
    while (proximoStatus(atual)) {
      const prox = proximoStatus(atual)!
      expect(podeAvancarRomaneio(atual, prox)).toBe(true)
      await patch('toledo_romaneios', `id=eq.${criado.romaneioId}`, { status: prox })
      atual = prox
      trilha.push(prox)
    }
    const [fim] = await get('toledo_romaneios', `select=status&id=eq.${criado.romaneioId}`)
    log(`\n  ⑩ romaneio: ${trilha.join(' → ')}`)
    expect(fim.status).toBe('ENTREGUE')
  })

  it('11 · a venda chegou inteira do outro lado', async () => {
    const [neg] = await get('toledo_negocios', `select=etapa,pedido_id,valor_estimado&id=eq.${criado.negocioId}`)
    const [ped] = await get('toledo_pedidos', `select=numero,valor_total,liberado_em&id=eq.${criado.pedidoId}`)
    log(`\n  ⑪ fechamento:`)
    log(`     negócio ${neg.etapa} · pedido nº ${ped.numero} · ${brl(n(ped.valor_total))}`)
    expect(neg.etapa).toBe('VENDIDO')
    expect(neg.pedido_id).toBe(criado.pedidoId)
    // O valor que o cliente vai pagar é o mesmo que a vendedora combinou.
    expect(n(ped.valor_total)).toBeCloseTo(precoDaVenda.subtotal, 2)
  })
})
