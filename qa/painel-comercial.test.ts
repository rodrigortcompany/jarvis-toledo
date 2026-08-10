/**
 * O FATURAMENTO DO PAINEL TEM QUE BATER COM O DO DRE.
 *
 * Os dois leem `toledo_pedidos` e atribuem o mês pela mesma competência desde
 * a Task 1. Se divergirem, o Kaique vê dois faturamentos e nenhum dos dois
 * parece errado — foi assim que a tela de metas quebrou em julho, com duas
 * bases na mesma tela.
 */
import { describe, it, expect, beforeAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { faturamentoDoPeriodo, type PedidoBI } from '@/domain/painel-comercial'
import { noPeriodo } from '@/domain/competencia'

const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split('\n').filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)

// Padrão da casa (fluxo-ponta-a-ponta.test.ts, preco-ponta-a-ponta.test.ts): um
// `sel` que lança erro em resposta não-ok, em vez de `fetch` cru sem checagem.
// Genérico (diferença do padrão da casa, que devolve `Record<string, unknown>[]`
// cru): aqui o retorno já nasce tipado como `PedidoBI[]`, porque `.json()` é
// `any` e um cast direto de `Record<string, unknown>[]` para `PedidoBI[]`
// esbarra em TS2352 (sobreposição insuficiente entre os dois tipos).
async function sel<T>(tabela: string, query: string): Promise<T[]> {
  const r = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/${tabela}?${query}`, {
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
  })
  if (!r.ok) throw new Error(`${tabela}: ${r.status} ${await r.text()}`)
  return r.json()
}

/**
 * O painel soma `valor_total`; o DRE soma `valor_produtos + valor_frete`
 * (`app/painel/financeiro/dre/page.tsx`). São TRÊS colunas independentes em
 * `toledo_pedidos` — `numeric(12,2) not null default 0`, sem `GENERATED` — e
 * nada no banco obriga a terceira a ser a soma das duas.
 */
interface PedidoDoBanco extends PedidoBI {
  valor_produtos: number | string | null
  valor_frete: number | string | null
}

let pedidos: PedidoDoBanco[] = []

beforeAll(async () => {
  pedidos = await sel<PedidoDoBanco>(
    'toledo_pedidos',
    'select=id,valor_total,valor_produtos,valor_frete,liberado_em,vendido_em,criado_em,vendedor_id',
  )
})

describe('painel × DRE, contra o banco real', () => {
  const INI = Date.parse('2026-01-01T00:00:00-03:00')
  const FIM = Date.parse('2027-01-01T00:00:00-03:00')

  /**
   * ⚠️ A versão anterior deste teste comparava `faturamentoDoPeriodo` com uma
   * reescrita DELA MESMA — mesmo `noPeriodo`, mesma condição de liberação,
   * mesmo `valor_total`. Um bug dentro de `noPeriodo` apareceria idêntico nos
   * dois lados e o teste passaria verde sem provar nada.
   *
   * A comparação que tem valor é entre as duas BASES: o que o painel soma
   * (`valor_total`) contra o que o DRE soma (`valor_produtos + valor_frete`).
   * Divergiu, o Kaique vê dois faturamentos e nenhum dos dois parece errado —
   * foi assim que a tela de metas quebrou em julho.
   *
   * A fórmula do DRE está duplicada aqui porque vive inline em
   * `dre/page.tsx:60-62`. Extraí-la para `src/domain` é outro ciclo — quem
   * chegar antes disso, EXTRAIA em vez de duplicar uma terceira vez.
   */
  it('a base do painel é a mesma base que o DRE soma', () => {
    const doPainel = faturamentoDoPeriodo(pedidos, INI, FIM).total
    const liberadosNoPeriodo = pedidos.filter((p) => p.liberado_em != null && noPeriodo(p, INI, FIM))
    const receitaProdutos = liberadosNoPeriodo.reduce((a, p) => a + Number(p.valor_produtos ?? 0), 0)
    const receitaFrete = liberadosNoPeriodo.reduce((a, p) => a + Number(p.valor_frete ?? 0), 0)
    const doDre = Math.round((receitaProdutos + receitaFrete) * 100) / 100

    // Divergiu? O relatório abaixo diz QUAL pedido, para não caçar no escuro.
    if (Math.abs(doPainel - doDre) >= 0.01) {
      const divergentes = liberadosNoPeriodo
        .map((p) => ({
          id: p.id,
          total: Number(p.valor_total ?? 0),
          soma: Number(p.valor_produtos ?? 0) + Number(p.valor_frete ?? 0),
        }))
        .filter((x) => Math.abs(x.total - x.soma) >= 0.01)
      // eslint-disable-next-line no-console
      console.error('\n  🔴 pedidos com valor_total ≠ valor_produtos + valor_frete:\n', divergentes, '\n')
    }

    expect(doPainel).toBeCloseTo(doDre, 2)
  })

  it('orçamento aberto não entra no faturamento', () => {
    const abertos = pedidos.filter((p) => p.liberado_em == null)
    // eslint-disable-next-line no-console
    console.log(`\n  ℹ️  ${abertos.length} orçamento(s) aberto(s), fora do faturamento por decisão de 04/08.\n`)
    const soAbertos = faturamentoDoPeriodo(abertos, INI, FIM)
    expect(soAbertos.total).toBe(0)
  })

  /**
   * Teto de 1000 linhas do PostgREST: sem paginação, `fetch` volta truncado em
   * silêncio e o teste compararia metade com metade — passaria verde sem
   * provar nada. Confirmado fora deste arquivo (HEAD + `Prefer: count=exact`)
   * que `toledo_pedidos` tem 4 linhas hoje; esta asserção é a rede de segurança
   * para o dia em que esse número crescer.
   */
  it('vieram menos de 1000 pedidos — sem risco do teto silencioso do PostgREST', () => {
    expect(pedidos.length).toBeLessThan(1000)
  })
})
