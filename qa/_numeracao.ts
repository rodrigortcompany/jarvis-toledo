// DEVOLVE A NUMERAÇÃO DEPOIS DA SUÍTE DE QA.
//
// 🔴 O PROBLEMA QUE ISTO RESOLVE (Rodrigo, 17/08/2026: "a numeracao dos
// orcamentos / pedidos estão aleatórias").
//
// `toledo_pedidos.numero` vem de `nextval('toledo_pedido_numero_seq')`, e
// sequence do Postgres NÃO VOLTA ATRÁS: todo número entregue está gasto, mesmo
// que a linha seja apagada em seguida. Os testes daqui criam pedidos REAIS e os
// apagam no `afterAll` — cada rodada da suíte queimava uma dezena de números da
// numeração de verdade da Toledo.
//
// O estrago medido em 17/08: a sequence estava em 10074 para 10 documentos
// reais. Os saltos que a vendedora via no orçamento (10004 → 10026 → 10043 →
// 10066) eram rodadas de teste, não documentos perdidos.
//
// ⚠️ `setval` para o MAIOR NÚMERO REAL, nunca para um valor fixo: se alguém
// criar um orçamento de verdade enquanto a suíte roda, ele entra no `max` e o
// próximo continua depois dele. Voltar para um número escolhido a dedo
// entregaria de novo um número que já está num documento.

import { readFileSync } from 'node:fs'

const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split('\n').filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)

/** Chamado pelo vitest ANTES da suíte; o retorno roda DEPOIS dela. */
export async function setup() {
  return async () => {
    const url = `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/restaurar_numeracao_pedidos`
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: {
          apikey: env.SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
          'Content-Type': 'application/json',
        },
        body: '{}',
      })
      if (!r.ok) {
        // Falhar aqui não pode derrubar a suíte inteira — mas tem que APARECER,
        // senão a numeração volta a vazar em silêncio.
        // eslint-disable-next-line no-console
        console.warn(`\n  ⚠️  não deu para devolver a numeração (${r.status}). Rode a migration 056.\n`)
        return
      }
      const devolvidos = await r.json()
      // eslint-disable-next-line no-console
      console.log(`\n  ↩️  numeração devolvida: a sequence voltou para ${devolvidos}.\n`)
    } catch (e) {
      // eslint-disable-next-line no-console
      console.warn(`\n  ⚠️  não deu para devolver a numeração: ${e instanceof Error ? e.message : e}\n`)
    }
  }
}
