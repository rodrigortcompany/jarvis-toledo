import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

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
const H = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' }
const U = `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1`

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
