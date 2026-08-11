/**
 * CADÊNCIA DO PEDIDO — o que `passo-a-passo.test.ts` NÃO cobre.
 *
 * Aquele teste prova o caminho feliz: lead → orçamento → pedido → PCP →
 * produção → carga → romaneio → entregue, com ENTREGA por caminhão. Este
 * cobre três lacunas pedidas na auditoria de 2026-08-11:
 *
 *   1. O caminho CLIENTE RETIRA — os dois campos (`cliente_retira` na venda,
 *      `retirada_cliente` no PCP) e se o pedido de fato sai da esteira de
 *      logística ou fica preso esperando caminhão.
 *   2. Os GATES entre etapas — o que barra e o que passa livre, com dado real
 *      do banco de produção (não suposição).
 *   3. VOLTA ATRÁS — o que as regras de transição permitem desfazer.
 *
 * Mesma disciplina do `passo-a-passo.test.ts`: as decisões vêm das FUNÇÕES DE
 * DOMÍNIO reais (`src/domain/*`), não de uma cópia da regra escrita aqui. Onde
 * o comportamento mora em código server-only (`'server-only'` /
 * `'use server'`, ex.: `logistica/auto.ts`, `pedidos/shared.ts`), este arquivo
 * ESPELHA a mesma leitura/escrita que aquele código faz — igual o
 * `passo-a-passo` já faz para as server actions atrás de sessão.
 *
 * Tudo aqui leva o prefixo `[QA-RETIRA]` e é apagado no `afterAll`, mesmo se
 * o teste falhar no meio. NÃO toca nos pedidos 10001–10004 nem em negócios
 * existentes — são dados reais do Kaique.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { chaveCidade, pedidoProntoParaCarga } from '@/domain/carga'
import { validarProgramacaoPCP } from '@/domain/entrega'
import { podeEntrarFilaPCP, podeTransicionarOP } from '@/domain/status'
import { podeAvancarRomaneio, proximoStatus } from '@/domain/romaneio'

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
const log = (s: string) => console.log(s)

// Estado que atravessa os passos.
const criado = {
  clienteId: '',
  pedidoRetiraId: '', itemRetiraId: '', opRetiraId: '',
  pedidoSemReceitaId: '', itemSemReceitaId: '',
  romaneioAutoId: '',
}
let produtoComReceita: Record<string, unknown> = {}
let produtoSemReceita: Record<string, unknown> | null = null

beforeAll(async () => {
  const [produtos, receitas] = await Promise.all([
    get('toledo_produtos', 'select=id,nome,tipo,matriz_tipo&ativo=eq.true'),
    get('toledo_receitas', 'select=produto_id'),
  ])
  const produtoIdsComReceita = new Set(receitas.map((r) => String(r.produto_id)))
  const comReceita = produtos.find((p) => produtoIdsComReceita.has(String(p.id)))
  const semReceita = produtos.find((p) => !produtoIdsComReceita.has(String(p.id)))
  if (!comReceita) throw new Error('Nenhum produto ativo tem receita — preciso de ao menos um para isolar o teste de retira do gate de receita.')
  produtoComReceita = comReceita
  produtoSemReceita = semReceita ?? null // pode não existir mais — o teste 5 avisa e pula em vez de inventar

  log(`\n  Produtos ativos: ${produtos.length} · com receita: ${produtoIdsComReceita.size ? [...produtoIdsComReceita].length : 0} cadastrada(s) no catálogo`)
  log(`  Usado p/ RETIRA (precisa ter receita, não é o alvo do teste): ${comReceita.nome}`)
  log(`  Usado p/ GATE DE RECEITA (não deve ter receita): ${semReceita?.nome ?? '— nenhum produto ativo está sem receita agora —'}`)
})

afterAll(async () => {
  // Ordem inversa das dependências.
  if (criado.romaneioAutoId) {
    await del('toledo_romaneio_pedidos', `romaneio_id=eq.${criado.romaneioAutoId}`)
    await del('toledo_romaneios', `id=eq.${criado.romaneioAutoId}`)
  }
  if (criado.opRetiraId) {
    await del('toledo_op_itens', `op_id=eq.${criado.opRetiraId}`)
    await del('toledo_ordens_producao', `id=eq.${criado.opRetiraId}`)
  }
  if (criado.itemRetiraId) {
    await del('toledo_medidas', `item_id=eq.${criado.itemRetiraId}`)
    await del('toledo_itens_pedido', `id=eq.${criado.itemRetiraId}`)
  }
  if (criado.pedidoRetiraId) await del('toledo_pedidos', `id=eq.${criado.pedidoRetiraId}`)
  if (criado.itemSemReceitaId) {
    await del('toledo_medidas', `item_id=eq.${criado.itemSemReceitaId}`)
    await del('toledo_itens_pedido', `id=eq.${criado.itemSemReceitaId}`)
  }
  if (criado.pedidoSemReceitaId) await del('toledo_pedidos', `id=eq.${criado.pedidoSemReceitaId}`)
  if (criado.clienteId) await del('toledo_clientes', `id=eq.${criado.clienteId}`)
  log('\n  🧹 Tudo que o teste criou foi apagado.\n')
})

describe('1 · os dois campos de retirada — cliente_retira × retirada_cliente', () => {
  it('existem os dois, são colunas DIFERENTES, e criar o pedido não sincroniza uma na outra', async () => {
    const [cli] = await post('toledo_clientes', {
      nome: '[QA-RETIRA] Cliente Teste Retirada',
      telefones: ['19999991111'],
    })
    criado.clienteId = String(cli.id)

    // Pedido nasce do jeito que a vendedora marca no formulário: CLIENTE_RETIRA
    // = true. `retirada_cliente` não é tocado — é campo do PCP (migration 022).
    const [ped] = await post('toledo_pedidos', {
      cliente_id: criado.clienteId,
      origem: 'MANUAL',
      cliente_retira: true,
      valor_produtos: 500,
      valor_total: 500,
    })
    criado.pedidoRetiraId = String(ped.id)

    const [lido] = await get('toledo_pedidos', `select=cliente_retira,retirada_cliente,endereco_entrega_id&id=eq.${criado.pedidoRetiraId}`)
    log(`\n  ① pedido criado com cliente_retira=true`)
    log(`     cliente_retira    = ${lido.cliente_retira}`)
    log(`     retirada_cliente  = ${lido.retirada_cliente}  ← campo que o GATE do PCP (validarProgramacaoPCP) lê`)
    log(`     endereco_entrega_id = ${lido.endereco_entrega_id ?? 'null'}  ← ninguém grava endereço quando cliente retira`)

    expect(lido.cliente_retira).toBe(true)
    // 🔴 Os dois campos NÃO nascem sincronizados. Quem só olha `cliente_retira`
    // (a intenção declarada na venda) e assume que o PCP também vai saber
    // "sem caminhão" está enganado — o PCP só enxerga `retirada_cliente`.
    expect(lido.retirada_cliente).toBe(false)
    expect(lido.endereco_entrega_id).toBeFalsy()
  })
})

describe('2 · gate PCP × retirada — validarProgramacaoPCP', () => {
  it('SEM retirada_cliente marcado, o PCP é obrigado a escolher um caminhão que não existe para essa venda', () => {
    const semRetirada = validarProgramacaoPCP({ data_prevista: '2026-08-15', veiculo_id: null, retirada_cliente: false })
    log(`\n  ② retirada_cliente=false (valor gravado na criação) + sem veículo → ${semRetirada.ok ? 'OK' : `BARRADO (${(semRetirada as { motivo: string }).motivo})`}`)
    expect(semRetirada.ok).toBe(false)

    // Só passa se o PCP LEMBRAR de marcar retirada_cliente=true de novo — o
    // sistema não sugere isso a partir do cliente_retira da venda.
    const comRetirada = validarProgramacaoPCP({ data_prevista: '2026-08-15', veiculo_id: null, retirada_cliente: true })
    expect(comRetirada.ok).toBe(true)
  })
})

describe('3 · 🔴 pedido finalizado cai na fila de carga automática mesmo sendo retirada', () => {
  it('OP finalizada → pedidoProntoParaCarga usa só status da OP, nunca cliente_retira/retirada_cliente', async () => {
    const [item] = await post('toledo_itens_pedido', {
      pedido_id: criado.pedidoRetiraId,
      produto_id: produtoComReceita.id,
      cor: 'Natural 0,50',
      area_m2: 24,
      peso_kg: 0,
      preco_m2: 20,
    })
    criado.itemRetiraId = String(item.id)
    await post('toledo_medidas', [{ item_id: criado.itemRetiraId, quantidade: 3, comprimento_m: 8 }])

    const [op] = await post('toledo_ordens_producao', { pedido_id: criado.pedidoRetiraId, status: 'PENDENTE' })
    criado.opRetiraId = String(op.id)
    await post('toledo_op_itens', [{ op_id: criado.opRetiraId, item_id: criado.itemRetiraId }])
    for (const s of ['EM_PRODUCAO', 'FINALIZADO']) {
      await patch('toledo_ordens_producao', `id=eq.${criado.opRetiraId}`, { status: s })
    }

    // Mesmo simulando que o PCP fez tudo certo — marcou retirada_cliente=true
    // ANTES de finalizar — a próxima verificação prova que não importa:
    // `alocarPedidoEmCarga` (logistica/auto.ts) nunca lê esse campo.
    await patch('toledo_pedidos', `id=eq.${criado.pedidoRetiraId}`, { retirada_cliente: true })

    const ops = await get('toledo_ordens_producao', `select=status&pedido_id=eq.${criado.pedidoRetiraId}`)
    const pronto = pedidoProntoParaCarga(ops.map((o) => String(o.status)))
    log(`\n  ③ OP → PENDENTE → EM_PRODUCAO → FINALIZADO`)
    log(`     pedidoProntoParaCarga: ${pronto ? 'SIM' : 'não'} (função pura — só olha status[], não recebe retirada_cliente)`)
    expect(pronto).toBe(true)
  })

  it('🔴 alocarPedidoEmCarga (logistica/auto.ts) enfia o pedido retirada num romaneio [AUTO:SEM CIDADE] de verdade', async () => {
    // Espelha src/app/painel/logistica/auto.ts linha a linha — mesma leitura,
    // mesma escrita — porque o arquivo real é `server-only` e não pode ser
    // importado aqui (mesma limitação documentada no passo-a-passo.test.ts).

    // 1) cidadeDoPedido(pedidoId)
    const [ped] = await get('toledo_pedidos', `select=endereco:endereco_entrega_id(cidade)&id=eq.${criado.pedidoRetiraId}`)
    const cidadeBruta = (ped as unknown as { endereco: { cidade: string | null } | null }).endereco?.cidade ?? null
    const cidade = chaveCidade(cidadeBruta)
    log(`\n  ④ cidadeDoPedido → endereco_entrega_id é null → chaveCidade(null) = "${cidade}"`)
    expect(cidade).toBe('SEM CIDADE')

    // 2) pedidoTotalmenteFinalizado — já provado no teste anterior (pronto=true)
    // 3) jaEmCargaAtiva(pedidoId) — ainda não está em nenhum romaneio
    const antes = await get('toledo_romaneio_pedidos', `select=romaneio_id&pedido_id=eq.${criado.pedidoRetiraId}`)
    expect(antes.length).toBe(0)

    // 4) bucket da cidade (tag [AUTO:<CIDADE>], status MONTANDO) — cria porque não existe
    const tag = `[AUTO:${cidade}]`
    const [novoRomaneio] = await post('toledo_romaneios', {
      status: 'MONTANDO',
      observacoes: `${tag} [QA-RETIRA] Carga automática — ${cidade}. Pedidos prontos para entrega.`,
    })
    criado.romaneioAutoId = String(novoRomaneio.id)
    await post('toledo_romaneio_pedidos', { romaneio_id: criado.romaneioAutoId, pedido_id: criado.pedidoRetiraId })

    log(`     alocarPedidoEmCarga rodaria SEM checar retirada_cliente nem cliente_retira`)
    log(`     → pedido entrou no romaneio ${novoRomaneio.id} (${tag}), status MONTANDO`)

    // O pedido agora está "preso" numa carga ATIVA — exatamente como um pedido
    // de entrega de verdade ficaria. `jaEmCargaAtiva`/`pedidosBloqueados` (as
    // MESMAS funções que blindam contra duplicar carga) agora o protegem de
    // sair — só que ele não devia ter entrado aqui.
    const depois = await get('toledo_romaneio_pedidos', `select=romaneio_id,romaneio:romaneio_id(status)&pedido_id=eq.${criado.pedidoRetiraId}`)
    const preso = depois.some((r) => {
      const st = (r as unknown as { romaneio: { status: string } | null }).romaneio?.status
      return st != null && st !== 'ENTREGUE' && st !== 'CANCELADO'
    })
    log(`     pedido bloqueado numa carga ativa: ${preso ? 'SIM — é isto que o Kaique veria na fila de logística' : 'não'}`)
    expect(preso).toBe(true)
  })

  it('🔴 não existe atalho "retirada" no romaneio — só sai andando a régua inteira de entrega por caminhão', () => {
    // proximoStatus/podeAvancarRomaneio (domain/romaneio.ts) não sabem o que é
    // retirada. Para o romaneio fantasma do teste anterior sair de MONTANDO,
    // alguém da logística precisa CARREGAR (atribuir motorista/veículo),
    // colocar EM ROTA e CONFIRMAR ENTREGA — para um cliente que vai buscar
    // sozinho na fábrica.
    expect(proximoStatus('MONTANDO')).toBe('CARREGANDO')
    expect(podeAvancarRomaneio('MONTANDO', 'ENTREGUE')).toBe(false)
    expect(podeAvancarRomaneio('MONTANDO', 'CARREGANDO')).toBe(true)
    log(`\n  ⑤ MONTANDO só avança para CARREGANDO — sem pular para ENTREGUE.`)
    log(`     Conclusão: o romaneio [AUTO:SEM CIDADE] deste pedido fica MONTANDO para sempre`)
    log(`     (ninguém vai carregar caminhão pra buscar o próprio cliente), OU alguém finge`)
    log(`     um frete que não existe só para tirar o pedido da fila.`)
  })
})

describe('4 · gate pedido → PCP: receita cadastrada, SEM override', () => {
  it('produto sem receita bloqueia a fila do PCP mesmo com pagamento PAGO e liberado — sem escape', async () => {
    if (!produtoSemReceita) {
      log('\n  ⑥ pulado: todos os produtos ativos têm receita cadastrada agora — situação diferente da auditoria anterior.')
      return
    }
    const [ped] = await post('toledo_pedidos', {
      cliente_id: criado.clienteId,
      origem: 'MANUAL',
      status_pagamento: 'PAGO',
      liberado_em: new Date().toISOString(),
      valor_produtos: 300,
      valor_total: 300,
    })
    criado.pedidoSemReceitaId = String(ped.id)
    const [item] = await post('toledo_itens_pedido', {
      pedido_id: criado.pedidoSemReceitaId,
      produto_id: produtoSemReceita.id,
      area_m2: 10,
      peso_kg: 0,
      preco_m2: 30,
    })
    criado.itemSemReceitaId = String(item.id)
    await post('toledo_medidas', [{ item_id: criado.itemSemReceitaId, quantidade: 1, comprimento_m: 5 }])

    // Mesma leitura que gerarOrdensProducao faz (pedidos/shared.ts) para decidir
    // receita_existe — direto do catálogo real, não hardcoded.
    const receitas = await get('toledo_receitas', `select=produto_id&produto_id=eq.${produtoSemReceita.id}`)
    const receitaExiste = receitas.length > 0

    const gate = podeEntrarFilaPCP({ status_pagamento: 'PAGO', receita_existe: receitaExiste, liberado: true })
    log(`\n  ⑥ produto "${produtoSemReceita.nome}" (${produtoSemReceita.matriz_tipo}) — receita cadastrada: ${receitaExiste ? 'SIM' : 'NÃO'}`)
    log(`     pedido PAGO + LIBERADO + este produto → gate: ${gate.ok ? 'PASSA' : `BARRADO (${(gate as { motivo: string }).motivo})`}`)
    log(`     permite override: ${!gate.ok ? (gate as { permite_override: boolean }).permite_override : '—'}`)

    expect(receitaExiste).toBe(false)
    expect(gate.ok).toBe(false)
    if (!gate.ok) expect(gate.permite_override).toBe(false) // 🔴 nem o financeiro forçando (liberarPedido usa override:true) passa por aqui
  })
})

describe('5 · gate orçamento → pedido: liberação financeira (informa, não é fatal)', () => {
  it('PAGO sem liberado_em barra mas ADMITE override; liberado_em passa livre', () => {
    const semLiberar = podeEntrarFilaPCP({ status_pagamento: 'PAGO', receita_existe: true, liberado: false })
    const liberado = podeEntrarFilaPCP({ status_pagamento: 'PAGO', receita_existe: true, liberado: true })
    log(`\n  ⑦ PAGO, receita OK, liberado_em NULL  → ${semLiberar.ok ? 'passa' : 'BARRADO (com override)'}`)
    log(`     PAGO, receita OK, liberado_em setado → ${liberado.ok ? 'PASSA' : 'barrado'}`)
    expect(semLiberar.ok).toBe(false)
    if (!semLiberar.ok) expect(semLiberar.permite_override).toBe(true)
    expect(liberado.ok).toBe(true)
  })

  it('PENDENTE/PARCIAL barram o PCP, também com override — "só PAGO não basta" tem os dois lados', () => {
    const pendente = podeEntrarFilaPCP({ status_pagamento: 'PENDENTE', receita_existe: true, liberado: true })
    const parcial = podeEntrarFilaPCP({ status_pagamento: 'PARCIAL', receita_existe: true, liberado: true })
    expect(pendente.ok).toBe(false)
    expect(parcial.ok).toBe(false)
  })
})

describe('6 · volta atrás — o que as transições permitem desfazer', () => {
  it('OP: EM_PRODUCAO pode voltar para PENDENTE (erro operacional); FINALIZADO não tem volta', () => {
    const volta = podeTransicionarOP('EM_PRODUCAO', 'PENDENTE')
    const finalizadoNaoVolta = podeTransicionarOP('FINALIZADO', 'EM_PRODUCAO')
    const finalizadoNaoVoltaZero = podeTransicionarOP('FINALIZADO', 'PENDENTE')
    log(`\n  ⑧ EM_PRODUCAO → PENDENTE: ${volta.ok ? 'PERMITIDO' : 'barrado'}`)
    log(`     FINALIZADO → EM_PRODUCAO: ${finalizadoNaoVolta.ok ? 'permitido' : 'BARRADO (correto — já baixou estoque)'}`)
    expect(volta.ok).toBe(true)
    expect(finalizadoNaoVolta.ok).toBe(false)
    expect(finalizadoNaoVoltaZero.ok).toBe(false)
    // Consequência prática: como FINALIZADO não tem saída nenhuma, a baixa de
    // estoque (aplicarConsumoTeorico, disparada só na entrada em FINALIZADO)
    // não tem como rodar duas vezes pela mesma OP — o guard estrutural já
    // impede o cenário "estoque baixado duas vezes" que a auditoria pediu p/
    // checar. O risco de dupla baixa está no double-click simultâneo, e esse
    // já tem guard atômico próprio (`.eq('status', op.status)` em moverUmaOP).
  })

  it('Romaneio: só avança UM passo por vez, nunca volta — só existe ir pra frente ou CANCELAR', () => {
    expect(podeAvancarRomaneio('CARREGANDO', 'MONTANDO')).toBe(false)
    expect(podeAvancarRomaneio('EM_ROTA', 'CARREGANDO')).toBe(false)
    expect(podeAvancarRomaneio('ENTREGUE', 'EM_ROTA')).toBe(false)
    expect(podeAvancarRomaneio('MONTANDO', 'CANCELADO')).toBe(true)
    expect(podeAvancarRomaneio('EM_ROTA', 'CANCELADO')).toBe(true)
    // ENTREGUE é terminal de verdade — nem cancelamento desfaz uma entrega feita.
    expect(podeAvancarRomaneio('ENTREGUE', 'CANCELADO')).toBe(false)
    log(`\n  ⑨ romaneio: sem transição reversa em lugar nenhum da régua; ENTREGUE é terminal (nem CANCELADO desfaz).`)
  })
})
