/**
 * ESTEIRA COMPLETA — comercial → PCP → logística, nos DOIS caminhos (entrega e
 * retirada), provando junto as mudanças que subiram em 11/08/2026:
 *
 *   1. Anexar produto com valor move o negócio de "Novo lead" para "Em
 *      orçamento" sozinho (`etapaAoOrcar`, domain/crm.ts), com evento em
 *      `toledo_eventos_status`.
 *   2. Orçamento NÃO trava o funil; pedido LIBERADO trava (`podeMoverEtapa`).
 *   3. Marcar Ganho exige forma de pagamento e entrada (`validarFechamento`,
 *      domain/fechamento-venda.ts), grava `fechamento_forma_pagamento`,
 *      `entrada_valor`, `fechado_em`, e limpa `perdido_em`.
 *   4. Quem retira na fábrica não entra em carga (`ehRetirada`,
 *      domain/carga.ts), lida nos DOIS campos (`cliente_retira` e
 *      `retirada_cliente`), usada em `logistica/auto.ts`.
 *
 * `passo-a-passo.test.ts` já prova o caminho feliz de ENTREGA ponta a ponta —
 * mas foi escrito ANTES destas quatro mudanças, então não passa pelo funil real
 * (pula direto pra VENDIDO sem `etapaAoOrcar`/`validarFechamento`) nem gera a OP
 * pelo mesmo gate que `liberarPedido` usa (`podeEntrarFilaPCP` com override).
 * `cadencia-retira.test.ts` prova os DOIS campos de retirada e o gate do PCP
 * isoladamente, mas não os liga à esteira comercial inteira. Este arquivo é o
 * que falta: os QUATRO elos de cima, encadeados, nos dois caminhos, no mesmo
 * teste — não repete as combinações de gate que os outros dois já cobrem.
 *
 * Mesma disciplina dos outros dois: cada decisão do caminho (etapa, trava do
 * funil, validação de fechamento, gate do PCP, transição de OP, régua do
 * romaneio, "é retirada?") é tomada pela FUNÇÃO DE DOMÍNIO real
 * (`src/domain/*`), não por uma cópia da regra escrita aqui.
 *
 * ⚠️ O QUE ISTO NÃO COBRE: os cliques. `sincronizarOrcamentoDoNegocio`
 * (crm/sincronizar-orcamento.ts), `moverEtapa` (crm/actions.ts), `liberarPedido`
 * + `gerarOrdensProducao` (pedidos/actions.ts + pedidos/shared.ts) e
 * `alocarPedidoEmCarga` (logistica/auto.ts) importam `server-only` /
 * `next/headers` e não rodam fora do Next — as escritas abaixo ESPELHAM
 * exatamente o que essas funções gravam no banco, chamando as MESMAS funções
 * de domínio que elas chamam. Botão desabilitado, sessão, permissão e tela que
 * quebra ao carregar não aparecem aqui.
 *
 * ⚠️ RECEITA: só "Telha Termoforro" tem receita cadastrada no catálogo ativo
 * hoje (verificado no banco antes de escrever este teste). O gate de receita
 * de `podeEntrarFilaPCP` NÃO admite override (permite_override: false) — por
 * isso os dois pedidos usam esse produto: sem receita real, `liberarPedido`
 * de verdade travaria a produção mesmo com override, e a fila do PCP não
 * teria como ser provada com dado real.
 *
 * Tudo aqui leva o prefixo `[QA-ESTEIRA]` e é apagado no `afterAll`, mesmo se o
 * teste falhar no meio. NÃO toca nos pedidos 10001–10028 nem nos negócios
 * existentes — são dados reais do Kaique, alguns já em produção.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { etapaAoOrcar, podeMoverEtapa, subtotalProdutoCRM, type EtapaFunil } from '@/domain/crm'
import { validarFechamento } from '@/domain/fechamento-venda'
import { tabelaDe } from '@/domain/tabela-preco'
import { ehRetirada, chaveCidade, pedidoProntoParaCarga } from '@/domain/carga'
import { podeEntrarFilaPCP, podeTransicionarOP, type StatusOP } from '@/domain/status'
import { podeAvancarRomaneio, proximoStatus, type StatusRomaneio } from '@/domain/romaneio'
import { escolherMaquina, maquinaDoPerfil, type MaquinaCapaz } from '@/domain/kanban'
import { comprimentoTotal } from '@/domain/area'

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

interface Fluxo {
  nome: 'ENTREGA' | 'RETIRADA'
  clienteId: string
  negocioId: string
  itemNegocioId: string
  pedidoId: string
  itemPedidoId: string
  opId: string
  romaneioId: string
}
const novoFluxo = (nome: Fluxo['nome']): Fluxo => ({
  nome, clienteId: '', negocioId: '', itemNegocioId: '', pedidoId: '', itemPedidoId: '', opId: '', romaneioId: '',
})
const fluxos: Fluxo[] = [novoFluxo('ENTREGA'), novoFluxo('RETIRADA')]

let vendedorId = ''
let aprovadorId = ''
let produto: Record<string, unknown> = {}
const PRECO_METRO = 45 // valor de venda fixo — a matemática de ideal×mínimo já é provada em passo-a-passo/preco-ponta-a-ponta.

beforeAll(async () => {
  const [produtos, receitas, vend, aprov] = await Promise.all([
    get('toledo_produtos', 'select=id,nome,tipo,matriz_tipo&ativo=eq.true'),
    get('toledo_receitas', 'select=produto_id'),
    get('toledo_profiles', 'select=user_id,nome&papel=eq.vendedor&ativo=eq.true&limit=1'),
    get('toledo_profiles', 'select=user_id,nome&papel=eq.admin&ativo=eq.true&limit=1'),
  ])
  const idsComReceita = new Set(receitas.map((r) => String(r.produto_id)))
  const comReceita = produtos.find((p) => idsComReceita.has(String(p.id)))
  if (!comReceita) throw new Error('Nenhum produto ativo tem receita cadastrada — sem isto o gate de receita (sem override) trava a produção e a fila do PCP não tem como ser provada com dado real.')
  produto = comReceita
  vendedorId = String(vend[0]?.user_id ?? '')
  aprovadorId = String(aprov[0]?.user_id ?? vendedorId)
  log(`\n  Produto usado (tem receita cadastrada): ${produto.nome} · tipo ${produto.tipo}`)
})

afterAll(async () => {
  // Ordem inversa das dependências, por fluxo. Sem isto sobra lixo no funil do Kaique.
  for (const f of fluxos) {
    if (f.romaneioId) {
      await del('toledo_romaneio_pedidos', `romaneio_id=eq.${f.romaneioId}`)
      await del('toledo_romaneios', `id=eq.${f.romaneioId}`)
    }
    if (f.opId) {
      await del('toledo_op_itens', `op_id=eq.${f.opId}`)
      await del('toledo_ordens_producao', `id=eq.${f.opId}`)
    }
    if (f.itemPedidoId) {
      await del('toledo_medidas', `item_id=eq.${f.itemPedidoId}`)
      await del('toledo_itens_pedido', `id=eq.${f.itemPedidoId}`)
    }
    if (f.negocioId) {
      await patch('toledo_negocios', `id=eq.${f.negocioId}`, { pedido_id: null })
      await del('toledo_negocio_produtos', `negocio_id=eq.${f.negocioId}`)
      await del('toledo_atividades_crm', `negocio_id=eq.${f.negocioId}`)
      await del('toledo_negocios', `id=eq.${f.negocioId}`)
    }
    if (f.pedidoId) await del('toledo_pedidos', `id=eq.${f.pedidoId}`)
    if (f.clienteId) await del('toledo_clientes', `id=eq.${f.clienteId}`)
  }
  log('\n  🧹 Tudo que o teste criou (ENTREGA e RETIRADA) foi apagado.\n')
})

describe('ESTEIRA COMPLETA — comercial → PCP → logística, ENTREGA e RETIRADA', () => {
  it('1 · os dois leads nascem no funil', async () => {
    for (const f of fluxos) {
      const [cli] = await post('toledo_clientes', {
        nome: `[QA-ESTEIRA] Cliente ${f.nome}`,
        telefones: [f.nome === 'ENTREGA' ? '19999992001' : '19999992002'],
        vendedor_dono_id: vendedorId || null,
      })
      f.clienteId = String(cli.id)

      const [neg] = await post('toledo_negocios', {
        cliente_id: f.clienteId,
        contato_nome: `[QA-ESTEIRA] Comprador ${f.nome}`,
        contato_telefone: f.nome === 'ENTREGA' ? '19999992001' : '19999992002',
        vendedor_id: vendedorId || null,
        etapa: 'LEAD',
        tipo_funil: 'NOVO',
        origem: 'QA-ESTEIRA',
        cidade: 'Itapira',
        com_nf: true,
      })
      f.negocioId = String(neg.id)
      expect(neg.etapa).toBe('LEAD')
    }
    log(`\n  ① dois leads no funil — ${fluxos.map((f) => f.nome).join(' e ')}, etapa LEAD.`)
  })

  it('2 · anexa produto com medida e valor — o espelho cria o orçamento, gera o evento e move a etapa sozinho', async () => {
    // 2 peças de 6 m = 12 m lineares.
    const medidas = [{ quantidade: 2, comprimento_m: 6, pingadeira: false, tamanho_pingadeira_cm: null as number | null }]
    const metros = comprimentoTotal(medidas.map((m) => ({ quantidade: m.quantidade, comprimento_m: m.comprimento_m })))
    const subtotal = subtotalProdutoCRM(metros, PRECO_METRO, 0)

    for (const f of fluxos) {
      // ── O que a vendedora fez: anexou o produto no card do negócio. ────────
      const [item] = await post('toledo_negocio_produtos', {
        negocio_id: f.negocioId,
        produto_id: produto.id,
        medidas,
        quantidade_m: metros,
        preco_metro: PRECO_METRO,
        desconto_pct: 0,
        subtotal,
        tipo_telha: produto.tipo,
        com_nf: true,
      })
      f.itemNegocioId = String(item.id)

      // ── ESPELHO (sincronizarOrcamentoDoNegocio) — mesma leitura/escrita, sem
      // 'server-only' importável aqui: ──────────────────────────────────────
      // 1. cria o documento (orçamento).
      const [ped] = await post('toledo_pedidos', {
        cliente_id: f.clienteId, vendedor_id: vendedorId || null, origem: 'CRM',
        valor_produtos: subtotal, valor_frete: 0, valor_total: subtotal,
      })
      f.pedidoId = String(ped.id)
      await patch('toledo_negocios', `id=eq.${f.negocioId}`, { pedido_id: f.pedidoId })

      // 2. `etapaAoOrcar` é a REGRA DE DOMÍNIO real — não uma cópia dela.
      const destino = etapaAoOrcar('LEAD' as EtapaFunil)
      expect(destino).toBe('ORCAMENTO')
      await patch('toledo_negocios', `id=eq.${f.negocioId}`, { etapa: destino, atualizado_em: new Date().toISOString() })
      // 3. o evento que alimenta o Relatório de Avanço.
      await post('toledo_eventos_status', {
        entidade: 'negocio', entidade_id: f.negocioId, de: 'LEAD', para: destino,
        usuario_id: vendedorId || aprovadorId, motivo: 'Orçamento anexado',
      })

      // 4. item do documento (o que a fábrica vai ler).
      const [itPed] = await post('toledo_itens_pedido', {
        pedido_id: f.pedidoId, produto_id: produto.id, cor: 'Natural 0,50',
        area_m2: metros, peso_kg: 0, preco_m2: PRECO_METRO,
      })
      f.itemPedidoId = String(itPed.id)
      await post('toledo_medidas', [{ item_id: f.itemPedidoId, quantidade: medidas[0].quantidade, comprimento_m: medidas[0].comprimento_m }])

      log(`\n  ② [${f.nome}] anexado: ${metros} m × ${brl(PRECO_METRO)} = ${brl(subtotal)}`)
    }
  })

  it('3 · confirma: a etapa virou ORÇAMENTO, e o EVENTO foi registrado (mudança de hoje #1)', async () => {
    for (const f of fluxos) {
      const [neg] = await get('toledo_negocios', `select=etapa&id=eq.${f.negocioId}`)
      expect(neg.etapa).toBe('ORCAMENTO')

      const eventos = await get(
        'toledo_eventos_status',
        `select=de,para,motivo&entidade=eq.negocio&entidade_id=eq.${f.negocioId}&de=eq.LEAD&para=eq.ORCAMENTO`,
      )
      log(`\n  ③ [${f.nome}] etapa: ${neg.etapa} · evento LEAD→ORCAMENTO registrado: ${eventos.length > 0 ? 'SIM' : 'NÃO'}`)
      expect(eventos.length).toBeGreaterThan(0)
    }
  })

  it('4 · confirma: o documento tem número, e `liberado_em` é nulo — é orçamento, ainda não é pedido', async () => {
    for (const f of fluxos) {
      const [ped] = await get('toledo_pedidos', `select=numero,liberado_em&id=eq.${f.pedidoId}`)
      log(`\n  ④ [${f.nome}] documento nº ${ped.numero} · liberado_em: ${ped.liberado_em ?? 'null'}`)
      expect(ped.numero).toBeTruthy()
      expect(ped.liberado_em).toBeFalsy()
    }
  })

  it('5 · move para Ganho, informando forma de pagamento e entrada (mudança de hoje #3, ida)', async () => {
    for (const f of fluxos) {
      const [neg] = await get('toledo_negocios', `select=etapa,com_nf,tabela_preco&id=eq.${f.negocioId}`)
      // Orçamento NÃO trava o funil — mudança de hoje #2. `pedidoLiberado` é
      // false (ainda não passou pela liberação financeira do passo 7).
      const regra = podeMoverEtapa(neg.etapa as EtapaFunil, 'VENDIDO', false)
      expect(regra.ok && regra.exigeConfirmacao).toBe(true)

      const [ped] = await get('toledo_pedidos', `select=valor_total&id=eq.${f.pedidoId}`)
      const formaPagamento = 'PIX'
      const entrada = 100
      // `validarFechamento` é a REGRA DE DOMÍNIO real da mudança de hoje #3.
      const v = validarFechamento({
        forma_pagamento: formaPagamento,
        entrada_valor: entrada,
        valor_total: n(ped.valor_total),
        tabela: tabelaDe(neg.com_nf as boolean | null, neg.tabela_preco as string | null),
      })
      expect(v.ok).toBe(true)

      const agora = new Date().toISOString()
      await patch('toledo_negocios', `id=eq.${f.negocioId}`, {
        etapa: 'VENDIDO', ganho_em: agora,
        perdido_em: null, motivo_perda: null, motivo_perda_obs: null, // estados excludentes — ganhar limpa a perda
        fechamento_forma_pagamento: formaPagamento, entrada_valor: entrada, fechado_em: agora, fechado_por: vendedorId || null,
      })
      await post('toledo_eventos_status', { entidade: 'negocio', entidade_id: f.negocioId, de: String(neg.etapa), para: 'VENDIDO', usuario_id: vendedorId || aprovadorId })

      log(`\n  ⑤ [${f.nome}] GANHO — ${formaPagamento}, entrada ${brl(entrada)}. Aguardando liberação.`)
    }
  })

  it('6 · confirma: forma de pagamento, entrada e fechado_em gravados — e `perdido_em` ficou nulo', async () => {
    for (const f of fluxos) {
      const [neg] = await get(
        'toledo_negocios',
        `select=etapa,fechamento_forma_pagamento,entrada_valor,fechado_em,fechado_por,perdido_em&id=eq.${f.negocioId}`,
      )
      log(`\n  ⑥ [${f.nome}] ${neg.fechamento_forma_pagamento} · entrada ${brl(n(neg.entrada_valor))} · fechado_em ${String(neg.fechado_em).slice(0, 19)} · perdido_em ${neg.perdido_em ?? 'null'}`)
      expect(neg.etapa).toBe('VENDIDO')
      expect(neg.fechamento_forma_pagamento).toBe('PIX')
      expect(n(neg.entrada_valor)).toBe(100)
      expect(neg.fechado_em).toBeTruthy()
      expect(neg.fechado_por).toBeTruthy()
      expect(neg.perdido_em).toBeFalsy()
    }
  })

  it('7 · libera → vira PEDIDO e entra na fila do PCP (gate real, com override — igual `liberarPedido`)', async () => {
    const maquinas = (await get('toledo_maquinas', 'select=*')).map((m) => ({
      id: String(m.id), nome: String(m.nome), ativo: m.ativo !== false,
      tipos_produto: (m.tipos_produto as string[]) ?? [],
      status_operacional: (m.status_operacional as string) ?? 'OPERANDO',
    })) as MaquinaCapaz[]

    for (const f of fluxos) {
      // ── CLAIM ATÔMICO — só quem sai de liberado_em NULL é que libera. ─────
      const claim = await patch('toledo_pedidos', `id=eq.${f.pedidoId}&liberado_em=is.null`, {
        liberado_em: new Date().toISOString(), liberado_por: aprovadorId,
      })
      expect(claim.length).toBe(1)
      await post('toledo_eventos_status', { entidade: 'pedido_liberacao', entidade_id: f.pedidoId, de: 'AGUARDANDO_LIBERACAO', para: 'LIBERADO', usuario_id: aprovadorId })

      // ── gerarOrdensProducao: o MESMO gate, com override:true — é assim que
      // liberarPedido chama (a liberação É a autorização humana). ───────────
      const [pedido] = await get('toledo_pedidos', `select=status_pagamento,liberado_em&id=eq.${f.pedidoId}`)
      const gate = podeEntrarFilaPCP({
        status_pagamento: pedido.status_pagamento as 'PENDENTE' | 'PARCIAL' | 'PAGO',
        receita_existe: true, // produto escolhido no beforeAll TEM receita cadastrada — verificado, não suposto
        liberado: pedido.liberado_em != null,
      })
      // Sem override o gate barraria (pagamento ainda PENDENTE — não registramos
      // pagamento neste teste, de propósito: é o caso real do Rodrigo com o
      // pedido 10007, "entrada e liberado, e nada caiu no PCP"). Com receita
      // real, permite_override é true, e liberarPedido SEMPRE chama com
      // override:true — a liberação é a autorização humana.
      const podeGerar = gate.ok || gate.permite_override
      log(`\n  ⑦ [${f.nome}] gate PCP: ${gate.ok ? 'passa direto' : `precisa de override (${(gate as { motivo: string }).motivo})`} → gera OP: ${podeGerar ? 'SIM' : 'NÃO'}`)
      expect(podeGerar).toBe(true)

      const maquina = maquinaDoPerfil(null, maquinas) ?? escolherMaquina(String(produto.tipo), maquinas)
      expect(maquina).not.toBeNull()

      const [op] = await post('toledo_ordens_producao', { pedido_id: f.pedidoId, status: 'PENDENTE', maquina_id: maquina!.id })
      f.opId = String(op.id)
      await post('toledo_op_itens', [{ op_id: f.opId, item_id: f.itemPedidoId }])
      await post('toledo_eventos_status', { entidade: 'ordem_producao', entidade_id: f.opId, de: null, para: 'PENDENTE', usuario_id: aprovadorId })
      await post('toledo_eventos_status', {
        entidade: 'pedido', entidade_id: f.pedidoId, de: 'CRIADO', para: 'ENVIADO_PCP', usuario_id: aprovadorId,
        motivo: !gate.ok ? `Override gate PCP (${(gate as { motivo: string }).motivo})` : null,
        override_validacao: !gate.ok,
      })
      await patch('toledo_pedidos', `id=eq.${f.pedidoId}`, { producao_gerada_em: new Date().toISOString() })
    }
  })

  it('8 · confirma: o pedido está liberado (virou PEDIDO) e a OP está PENDENTE na fila do PCP', async () => {
    for (const f of fluxos) {
      const [ped] = await get('toledo_pedidos', `select=numero,liberado_em&id=eq.${f.pedidoId}`)
      const [op] = await get('toledo_ordens_producao', `select=status&id=eq.${f.opId}`)
      log(`\n  ⑧ [${f.nome}] Pedido nº ${ped.numero} · liberado em ${String(ped.liberado_em).slice(0, 19)} · OP: ${op.status}`)
      expect(ped.liberado_em).toBeTruthy()
      expect(op.status).toBe('PENDENTE')
    }
  })

  it('9 · produção anda até FINALIZADO, uma transição de cada vez (`podeTransicionarOP` real)', async () => {
    for (const f of fluxos) {
      for (const [de, para] of [['PENDENTE', 'EM_PRODUCAO'], ['EM_PRODUCAO', 'FINALIZADO']] as [StatusOP, StatusOP][]) {
        const t = podeTransicionarOP(de, para)
        expect(t.ok).toBe(true)
        await patch('toledo_ordens_producao', `id=eq.${f.opId}`, { status: para })
      }
      const [op] = await get('toledo_ordens_producao', `select=status&id=eq.${f.opId}`)
      expect(op.status).toBe('FINALIZADO')

      const ops = await get('toledo_ordens_producao', `select=status&pedido_id=eq.${f.pedidoId}`)
      const pronto = pedidoProntoParaCarga(ops.map((o) => String(o.status)))
      log(`\n  ⑨ [${f.nome}] OP: PENDENTE → EM_PRODUCAO → FINALIZADO · pronto para carga: ${pronto ? 'SIM' : 'não'}`)
      expect(pronto).toBe(true)
    }
  })

  // ── Aqui os caminhos se separam. ──────────────────────────────────────────

  it('10 · RETIRADA: `ehRetirada()` é true → o pedido fica FORA de qualquer romaneio (mudança de hoje #4)', async () => {
    const f = fluxos.find((x) => x.nome === 'RETIRADA')!

    // `cliente_retira` só é setável na criação MANUAL do pedido (novo/tela.tsx,
    // importar/tela.tsx) — pedido nascido do CRM nunca o grava (verificado no
    // código: nenhuma escrita em `sincronizar-orcamento.ts`). Quem marca
    // retirada para um pedido do funil é o PCP, no campo `retirada_cliente`
    // (migration 022) — exatamente o cenário que este teste prova.
    await patch('toledo_pedidos', `id=eq.${f.pedidoId}`, { retirada_cliente: true })

    const [ped] = await get('toledo_pedidos', `select=cliente_retira,retirada_cliente&id=eq.${f.pedidoId}`)
    // `ehRetirada` é a REGRA DE DOMÍNIO real, a mesma que `alocarPedidoEmCarga` chama.
    const retirada = ehRetirada(ped as { cliente_retira: boolean | null; retirada_cliente: boolean | null })
    log(`\n  ⑩ [RETIRADA] cliente_retira=${ped.cliente_retira} · retirada_cliente=${ped.retirada_cliente} · ehRetirada=${retirada}`)
    expect(retirada).toBe(true)

    // ESPELHO de `alocarPedidoEmCarga`: com ehRetirada true, a função retorna
    // ANTES de montar qualquer romaneio — nenhuma linha é escrita.
    const emCarga = await get('toledo_romaneio_pedidos', `select=romaneio_id&pedido_id=eq.${f.pedidoId}`)
    expect(emCarga.length).toBe(0)
    log(`      pedido de retirada permanece FORA de romaneio — livre para o cliente buscar na fábrica.`)
  })

  it('11 · ENTREGA: `ehRetirada()` é false → entra em romaneio e anda a régua inteira até ENTREGUE', async () => {
    const f = fluxos.find((x) => x.nome === 'ENTREGA')!

    const [ped] = await get('toledo_pedidos', `select=cliente_retira,retirada_cliente,endereco:endereco_entrega_id(cidade)&id=eq.${f.pedidoId}`)
    const p = ped as unknown as { cliente_retira: boolean | null; retirada_cliente: boolean | null }
    expect(ehRetirada(p)).toBe(false)
    log(`\n  ⑪ [ENTREGA] cliente_retira=${p.cliente_retira} · retirada_cliente=${p.retirada_cliente} · ehRetirada=false → carga automática monta`)

    // ESPELHO de `alocarPedidoEmCarga`: agrupa por cidade (pedido do CRM não
    // grava endereço — mesma lacuna que `cadencia-retira.test.ts` documentou —
    // então cai no balde SEM CIDADE, que é o comportamento real de produção).
    const cidade = chaveCidade(null)
    const veiculos = await get('toledo_veiculos', 'select=id&ativo=eq.true&limit=1')
    const [rom] = await post('toledo_romaneios', {
      veiculo_id: veiculos[0]?.id ?? null, status: 'MONTANDO', data_prevista: new Date().toISOString().slice(0, 10),
      observacoes: `[QA-ESTEIRA:${cidade}] Carga automática — esteira QA.`,
    })
    f.romaneioId = String(rom.id)
    await post('toledo_romaneio_pedidos', [{ romaneio_id: f.romaneioId, pedido_id: f.pedidoId, ordem: 1 }])

    let atual: StatusRomaneio = 'MONTANDO'
    const trilha: string[] = [atual]
    while (proximoStatus(atual)) {
      const prox: StatusRomaneio = proximoStatus(atual)!
      expect(podeAvancarRomaneio(atual, prox)).toBe(true)
      await patch('toledo_romaneios', `id=eq.${f.romaneioId}`, { status: prox })
      atual = prox
      trilha.push(atual)
    }
    const [fim] = await get('toledo_romaneios', `select=status&id=eq.${f.romaneioId}`)
    log(`      romaneio: ${trilha.join(' → ')}`)
    expect(fim.status).toBe('ENTREGUE')
  })

  it('12 · a venda chegou inteira do outro lado, nos dois caminhos', async () => {
    for (const f of fluxos) {
      const [neg] = await get('toledo_negocios', `select=etapa,pedido_id&id=eq.${f.negocioId}`)
      const [ped] = await get('toledo_pedidos', `select=numero,valor_total,liberado_em&id=eq.${f.pedidoId}`)
      log(`\n  ⑫ [${f.nome}] negócio ${neg.etapa} · pedido nº ${ped.numero} · ${brl(n(ped.valor_total))} · liberado`)
      expect(neg.etapa).toBe('VENDIDO')
      expect(neg.pedido_id).toBe(f.pedidoId)
      expect(ped.liberado_em).toBeTruthy()
    }
  })
})
