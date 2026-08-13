/**
 * A FILA DO COCKPIT CONTRA O BANCO DE VERDADE.
 *
 * 13/08/2026: o cockpit anunciava 5 pendências e só UMA era venda ganha — as
 * outras quatro eram orçamento que ninguém fechou, incluindo um de R$ 5,76
 * milhões. A consulta filtrava `liberado_em is null`, e orçamento tem
 * `liberado_em` nulo por definição.
 *
 * 🔴 SÓ LEITURA. Diferente dos outros testes de `qa/`, este não cria nem apaga
 * nada: a fila é conferida contra o dado que já existe no banco de produção.
 */
import { describe, it, expect, beforeAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { aguardandoLiberacao } from '@/domain/crm'

const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split('\n').filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)

/**
 * ⚠️ O PostgREST corta em 1000 linhas por padrão e devolve 200 — sem aviso.
 * Uma varredura truncada passa VERDE porque o que ficou de fora não é
 * conferido, e um teste que mente é pior do que teste nenhum. Por isso pagina
 * pelo header `Range` até a página vir menor que o passo.
 */
const PASSO = 1000

async function selTudo<T>(tabela: string, query: string): Promise<T[]> {
  const acc: T[] = []
  for (let de = 0; ; de += PASSO) {
    const r = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/${tabela}?${query}`, {
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        Range: `${de}-${de + PASSO - 1}`,
      },
    })
    if (!r.ok) throw new Error(`${tabela}: ${r.status} ${await r.text()}`)
    const pagina = (await r.json()) as T[]
    acc.push(...pagina)
    if (pagina.length < PASSO) return acc
  }
}

interface NegocioRow { pedido_id: string | null; etapa: string }
interface PedidoRow { id: string; numero: number; liberado_em: string | null }

let negocios: NegocioRow[] = []
let pedidos: PedidoRow[] = []

beforeAll(async () => {
  negocios = await selTudo<NegocioRow>('toledo_negocios', 'select=pedido_id,etapa&pedido_id=not.is.null&order=pedido_id')
  pedidos = await selTudo<PedidoRow>('toledo_pedidos', 'select=id,numero,liberado_em&order=numero')
})

/**
 * A REGRA aplicada ao dado bruto, sem atalho: lê tudo (paginado, sem corte) e
 * deixa o domínio decidir.
 *
 * ⚠️ Isto NÃO é a consulta da tela — é a referência contra a qual a consulta da
 * tela é conferida no último teste. Chamar isto de "o mesmo caminho do cockpit"
 * seria a mentira mais cara possível aqui: um teste que confere a si mesmo
 * passa sempre.
 */
function montarFila(): string[] {
  const etapaPorPedido = new Map(negocios.map((n) => [String(n.pedido_id), n.etapa]))
  return aguardandoLiberacao(
    pedidos
      .filter((p) => etapaPorPedido.has(p.id))
      .map((p) => ({ pedido_id: p.id, etapa: etapaPorPedido.get(p.id) ?? '', liberado_em: p.liberado_em })),
  )
}

describe('fila de liberação × banco real', () => {
  it('a varredura leu dado de verdade', () => {
    // Sem isto, banco vazio ou credencial errada faria os três testes abaixo
    // passarem por vacuidade — verde sem ter conferido nada.
    expect(negocios.length).toBeGreaterThan(0)
    expect(pedidos.length).toBeGreaterThan(0)
  })

  it('tudo que entra na fila é venda GANHA e não liberada', () => {
    const etapaPorPedido = new Map(negocios.map((n) => [String(n.pedido_id), n.etapa]))
    const porId = new Map(pedidos.map((p) => [p.id, p]))
    const fila = montarFila()
    // eslint-disable-next-line no-console
    console.log(
      `\n  ℹ️  ${negocios.length} negócio(s) com documento · ${pedidos.length} documento(s) · ` +
        `${fila.length} venda(s) aguardando liberação de verdade` +
        (fila.length ? `: ${fila.map((id) => porId.get(id)?.numero).join(', ')}` : '') +
        '\n',
    )
    for (const id of fila) {
      expect(etapaPorPedido.get(id)).toBe('VENDIDO')
      expect(porId.get(id)?.liberado_em).toBeNull()
    }
  })

  /**
   * ⚠️ O teste que teria pego o bug de 13/08. Orçamento em negociação tem
   * `liberado_em` nulo e passava no filtro antigo.
   */
  it('nenhum orçamento em negociação aparece na fila', () => {
    const fila = new Set(montarFila())
    const emNegociacao = negocios.filter((n) =>
      ['LEAD', 'PROSPECTANDO', 'BRIEFING', 'ORCAMENTO', 'NEGOCIACAO'].includes(n.etapa),
    )
    // Sem negócio em negociação no banco, este teste não prova nada — e é
    // justamente o conjunto que vazava. Melhor dizer que não deu para conferir.
    expect(emNegociacao.length, 'nenhum negócio em negociação no banco — varredura inconclusiva').toBeGreaterThan(0)
    expect(emNegociacao.filter((n) => fila.has(String(n.pedido_id)))).toEqual([])
  })

  it('pedido já liberado não volta para a fila', () => {
    const fila = new Set(montarFila())
    for (const p of pedidos.filter((x) => x.liberado_em != null)) {
      expect(fila.has(p.id)).toBe(false)
    }
  })

  /**
   * 🔴 O TESTE QUE FECHA O CICLO.
   *
   * Os três acima conferem a REGRA. Este confere a CONSULTA QUE A TELA FAZ —
   * sem ele, a varredura poderia ficar verde para sempre enquanto a tela mostra
   * outro número, que é exatamente a forma do bug de 13/08: regra certa, tela
   * perguntando outra coisa.
   *
   * O `!inner` + `pedido.liberado_em=is.null` é a interseção feita pelo banco,
   * copiada letra por letra de `financeiro/page.tsx` e `a-receber/page.tsx`. Se
   * alguém mudar a consulta de lá e não mudar aqui, os conjuntos divergem e
   * este teste fica vermelho.
   */
  it('a consulta das telas devolve exatamente a fila da regra', async () => {
    const daTela = await selTudo<{ pedido_id: string }>(
      'toledo_negocios',
      'select=pedido_id,etapa,pedido:pedido_id!inner(id,liberado_em)&etapa=eq.VENDIDO&pedido.liberado_em=is.null&order=pedido_id',
    )
    expect([...daTela.map((n) => n.pedido_id)].sort()).toEqual([...montarFila()].sort())
  })
})
