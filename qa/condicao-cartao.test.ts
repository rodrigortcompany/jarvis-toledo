import { describe, it, expect, afterAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { condicaoCartao } from '@/domain/taxa-cartao'

// 🔴 Prova, contra o BANCO REAL, de que a condição de cartão da migration 064
// existe, aceita o que deve aceitar e recusa o que deve recusar.
//
// Por que isto é preciso mesmo com 37 testes de domínio verdes: coluna que não
// existe no PostgREST derruba a requisição INTEIRA em silêncio, e o `?? []` do
// lado do app transforma isso em zero com cara de dado real. Domínio verde e
// migration não aplicada é exatamente o par que já custou um painel zerado.
//
// ⚠️ Escreve e apaga. Segue o padrão de qa/custo-congelado.test.ts.

const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split('\n').filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)
for (const [k, v] of Object.entries(env)) process.env[k] ||= v

const H = {
  apikey: env.SUPABASE_SERVICE_ROLE_KEY,
  Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
  'Content-Type': 'application/json',
}
const U = `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1`

async function get(t: string, q: string) {
  const r = await fetch(`${U}/${t}?${q}`, { headers: H })
  if (!r.ok) throw new Error(`GET ${t}: ${await r.text()}`)
  return (await r.json()) as Record<string, unknown>[]
}
async function post(t: string, body: unknown) {
  const r = await fetch(`${U}/${t}`, { method: 'POST', headers: { ...H, Prefer: 'return=representation' }, body: JSON.stringify(body) })
  return r
}
async function patch(t: string, q: string, body: unknown) {
  return fetch(`${U}/${t}?${q}`, { method: 'PATCH', headers: { ...H, Prefer: 'return=representation' }, body: JSON.stringify(body) })
}
async function del(t: string, q: string) {
  const r = await fetch(`${U}/${t}?${q}`, { method: 'DELETE', headers: H })
  if (!r.ok) throw new Error(`DELETE ${t}: ${await r.text()}`)
}

const criados: string[] = []
afterAll(async () => {
  for (const id of criados) await del('toledo_negocios', `id=eq.${id}`)
})

/**
 * Um negócio descartável, marcado no `contato_nome` para ninguém confundir com
 * venda de verdade — e apagado no `afterAll`.
 *
 * ⚠️ `toledo_negocios` não tem coluna `titulo`; quem nomeia o card é o cliente
 * ligado e o contato. Fica em LEAD (o default), a etapa mais inofensiva: não
 * entra em funil de orçamento nem em relatório de venda.
 */
async function negocioDeTeste(): Promise<string> {
  const r = await post('toledo_negocios', {
    contato_nome: `QA condicao-cartao ${Date.now()}`,
    etapa: 'LEAD',
  })
  if (!r.ok) throw new Error(`não consegui criar negócio de teste: ${await r.text()}`)
  const [linha] = (await r.json()) as { id: string }[]
  criados.push(linha.id)
  return linha.id
}

describe('as colunas do cartão existem no banco de verdade', () => {
  it('🔴 o PostgREST conhece as quatro colunas — senão o select do CRM cai inteiro', async () => {
    // Coluna inexistente aqui devolve 400 e derruba a consulta toda, não só o
    // campo. É por isso que a migration vai ANTES do código.
    const linhas = await get(
      'toledo_negocios',
      'select=id,cartao_parcelas,cartao_taxa_pct,cartao_acrescimo,cartao_saldo_no_link,cartao_retencao&limit=1',
    )
    expect(Array.isArray(linhas)).toBe(true)
  })

  it('grava a condição de 5x e lê de volta o mesmo número', async () => {
    const id = await negocioDeTeste()
    const cond = condicaoCartao({ total: 10_000, parcelas: 5 })!

    const r = await patch('toledo_negocios', `id=eq.${id}`, {
      fechamento_forma_pagamento: 'CARTAO',
      entrada_valor: cond.entrada,
      cartao_parcelas: cond.parcelas,
      cartao_taxa_pct: cond.taxaPct,
      cartao_acrescimo: cond.acrescimoDoCliente,
      cartao_saldo_no_link: cond.saldoNoLink,
      cartao_retencao: cond.retencaoDaOperadora,
    })
    expect(r.ok).toBe(true)

    const [lida] = await get('toledo_negocios', `id=eq.${id}&select=cartao_parcelas,cartao_taxa_pct,cartao_acrescimo,cartao_saldo_no_link,cartao_retencao`)
    expect(Number(lida.cartao_parcelas)).toBe(5)
    expect(Number(lida.cartao_taxa_pct)).toBe(8.56)
    // 🔴 OS DOIS NÚMEROS SÃO DIFERENTES, e o banco guarda os dois.
    expect(Number(lida.cartao_acrescimo)).toBe(513.6)   // juro do cliente
    expect(Number(lida.cartao_retencao)).toBe(557.56)   // o que a operadora leva
    expect(Number(lida.cartao_saldo_no_link)).toBe(6513.6)
  })

  it('🔴 a coluna guarda os centavos — numeric(12,2) não pode truncar dinheiro', async () => {
    const id = await negocioDeTeste()
    await patch('toledo_negocios', `id=eq.${id}`, { cartao_acrescimo: 513.6, cartao_saldo_no_link: 6513.6, cartao_retencao: 557.56 })
    const [lida] = await get('toledo_negocios', `id=eq.${id}&select=cartao_acrescimo,cartao_saldo_no_link,cartao_retencao`)
    expect(Number(lida.cartao_acrescimo)).toBe(513.6)
    expect(Number(lida.cartao_saldo_no_link)).toBe(6513.6)
    expect(Number(lida.cartao_retencao)).toBe(557.56)
  })

  it('🔴 a taxa cabe com 3 casas — 15,03% não pode virar 15,0%', async () => {
    const id = await negocioDeTeste()
    await patch('toledo_negocios', `id=eq.${id}`, { cartao_taxa_pct: 15.03 })
    const [lida] = await get('toledo_negocios', `id=eq.${id}&select=cartao_taxa_pct`)
    expect(Number(lida.cartao_taxa_pct)).toBe(15.03)
  })
})

describe('a constraint recusa parcelamento que não existe', () => {
  it('🔴 6x é rejeitado pelo BANCO — o teto de 5 é do Kaique, não da operadora', async () => {
    // A operadora aceita 12x e a tabela tem a taxa de 6x. O que barra aqui é a
    // regra comercial, e ela precisa valer também para import e script.
    const id = await negocioDeTeste()
    const r = await patch('toledo_negocios', `id=eq.${id}`, { cartao_parcelas: 6 })
    expect(r.ok).toBe(false)
    expect(await r.text()).toMatch(/cartao_parcelas_valido/)
  })

  it('🔴 zero também é rejeitado — não existe cartão em 0x', async () => {
    const id = await negocioDeTeste()
    const r = await patch('toledo_negocios', `id=eq.${id}`, { cartao_parcelas: 0 })
    expect(r.ok).toBe(false)
  })

  it('nulo é aceito — é como fica toda venda que não é no cartão', async () => {
    const id = await negocioDeTeste()
    const r = await patch('toledo_negocios', `id=eq.${id}`, { cartao_parcelas: null })
    expect(r.ok).toBe(true)
  })

  it('1x e 5x, as pontas do que a Toledo vende, passam', async () => {
    const id = await negocioDeTeste()
    expect((await patch('toledo_negocios', `id=eq.${id}`, { cartao_parcelas: 1 })).ok).toBe(true)
    expect((await patch('toledo_negocios', `id=eq.${id}`, { cartao_parcelas: 5 })).ok).toBe(true)
  })

  it('🔴 12x era aceito pela constraint antiga e agora NÃO é', async () => {
    const id = await negocioDeTeste()
    expect((await patch('toledo_negocios', `id=eq.${id}`, { cartao_parcelas: 12 })).ok).toBe(false)
  })
})

describe('nenhuma venda real foi tocada', () => {
  it('🔴 as vendas que já existiam continuam sem condição de cartão', async () => {
    // A migration é aditiva e nula em linha antiga. Se alguma venda anterior
    // aparecesse com parcelamento preenchido, teria havido escrita indevida.
    const antigas = await get(
      'toledo_negocios',
      'select=id,contato_nome,cartao_parcelas&cartao_parcelas=not.is.null&contato_nome=not.like.QA*&limit=20',
    )
    expect(antigas).toEqual([])
  })
})
