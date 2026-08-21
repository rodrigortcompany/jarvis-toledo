/**
 * 🔴 O QUE A TELA SALVA É O QUE O PREÇO USA.
 *
 * Rodrigo e Kaique, call de 18/08/2026: o Kaique zerou as margens na tela para
 * conferir se o preço cairia ao custo. A tela salvou, o preço não mudou, e ele
 * passou doze minutos da call tentando entender a conta.
 *
 * A causa fui eu: em 17/08 criei a margem POR TIPO (migration 058) e deixei a
 * tela editando a config global. Quatro tipos de telha passaram a ignorar o que
 * ele digitava.
 *
 * ⚠️ E a conferência manual dele deu FALSO POSITIVO por coincidência: com papel
 * a 80% daria 52,57 × 1,80 = R$ 94,63, e o sem papel a 40% dava 67,57 × 1,40 =
 * R$ 94,60. Três centavos de diferença. Ele validou a conta certa olhando para
 * o número errado, e saiu da call achando que só o sem papel estava quebrado.
 *
 * Este teste fecha o ciclo que faltava: escreve na tabela que a TELA escreve, e
 * confere que o preço que o CÁLCULO devolve mudou junto. Um teste de unidade
 * jamais pegaria — os dois lados estavam certos isoladamente.
 *
 * 🔴 ESCREVE NO BANCO DE PRODUÇÃO: mexe só na linha de um tipo, guarda o valor
 * original antes e devolve no `afterAll`, mesmo se o teste falhar no meio.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { margensDoTipo, precosNaFaixa, type Margens, type MargensDoTipo } from '@/domain/margem'
import type { CustoComposicao } from '@/domain/custo-insumo'

const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split('\n').filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)
const H = {
  apikey: env.SUPABASE_SERVICE_ROLE_KEY,
  Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
  'Content-Type': 'application/json',
}
const U = `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1`
const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0 }

/** O tipo cobaia. Escolhido por ser o de maior volume — se quebrar, quebra alto. */
const TIPO = 'TELHA TERMO'
let original: Record<string, unknown> | null = null

async function lerMargens(): Promise<Record<string, MargensDoTipo>> {
  const r = await fetch(`${U}/toledo_margens_tipo?select=*`, { headers: H })
  const linhas = (await r.json()) as Record<string, unknown>[]
  const out: Record<string, MargensDoTipo> = {}
  for (const l of linhas) out[String(l.tipo)] = {
    com_papel: { ACIMA_100: n(l.markup_com_papel_acima_100), ACIMA_50: n(l.markup_com_papel_acima_50), ABAIXO_50: n(l.markup_com_papel_abaixo_50) },
    sem_papel: { ACIMA_100: n(l.markup_sem_papel_acima_100), ACIMA_50: n(l.markup_sem_papel_acima_50), ABAIXO_50: n(l.markup_sem_papel_abaixo_50) },
  }
  return out
}

beforeAll(async () => {
  const r = await fetch(`${U}/toledo_margens_tipo?select=*&tipo=eq.${encodeURIComponent(TIPO)}`, { headers: H })
  original = ((await r.json()) as Record<string, unknown>[])[0] ?? null
})

afterAll(async () => {
  // Devolve SEMPRE. Deixar a margem de produção alterada por um teste seria
  // trocar um bug de preço por outro.
  if (original) {
    await fetch(`${U}/toledo_margens_tipo?tipo=eq.${encodeURIComponent(TIPO)}`, {
      method: 'PATCH', headers: H, body: JSON.stringify(original),
    })
  }
})

/** Custo real da Telha Termo TM25/1020 30mm Natural, medido em 18/08. */
const CUSTO: CustoComposicao = { itens: [], pesoPorMetroKg: 0, totalLiquido: 52.57, totalBruto: 67.57 }
const PADRAO: Margens = {
  com_papel: { ACIMA_100: 89, ACIMA_50: 117.35, ABAIXO_50: 145.7 },
  sem_papel: { ACIMA_100: 40, ACIMA_50: 61, ABAIXO_50: 82 },
  adicional_limpeza: 12,
}

describe('a margem salva chega no preço', () => {
  it('o tipo cobaia existe na tabela que a tela edita', () => {
    expect(original, `${TIPO} não está em toledo_margens_tipo — a tela não teria onde salvar`).not.toBeNull()
  })

  it('ZERAR a margem faz o preço cair para o CUSTO — o teste do Kaique', async () => {
    await fetch(`${U}/toledo_margens_tipo?tipo=eq.${encodeURIComponent(TIPO)}`, {
      method: 'PATCH', headers: H,
      body: JSON.stringify({
        markup_com_papel_acima_100: 0, markup_com_papel_acima_50: 0, markup_com_papel_abaixo_50: 0,
        markup_sem_papel_acima_100: 0, markup_sem_papel_acima_50: 0, markup_sem_papel_abaixo_50: 0,
      }),
    })
    const m = margensDoTipo(PADRAO, await lerMargens(), TIPO)
    const p = precosNaFaixa(CUSTO, m, 'ACIMA_100')
    // 🔴 MUDOU EM 18/08: as DUAS caem para o mesmo custo. Antes o sem papel
    // parava no custo BRUTO e o Kaique via uma "sobra" de R$ 15 com a margem
    // zerada — dinheiro que não vinha de margem nenhuma, vinha da troca de base.
    expect(p.comPapel, 'com papel zerado tem que dar o custo').toBe(52.57)
    expect(p.semPapel, 'sem papel zerado tem que dar o MESMO custo').toBe(52.57)
  })

  it('80% dá exatamente ×1,80 — o número que ele conferiu na mão', async () => {
    await fetch(`${U}/toledo_margens_tipo?tipo=eq.${encodeURIComponent(TIPO)}`, {
      method: 'PATCH', headers: H,
      body: JSON.stringify({
        markup_com_papel_acima_100: 80, markup_com_papel_acima_50: 90, markup_com_papel_abaixo_50: 100,
        markup_sem_papel_acima_100: 40, markup_sem_papel_acima_50: 50, markup_sem_papel_abaixo_50: 60,
      }),
    })
    const m = margensDoTipo(PADRAO, await lerMargens(), TIPO)
    const p = precosNaFaixa(CUSTO, m, 'ACIMA_100')
    // 52,57 × 1,80 = 94,626 → 94,63  ·  52,57 × 1,40 = 73,60
    //
    // 🔴 O FALSO POSITIVO DA CALL, agora impossível: antes o sem papel dava
    // 67,57 × 1,40 = 94,60 — TRÊS CENTAVOS do com papel. O Kaique validou a
    // conta certa olhando o número errado, porque os dois valores colaram por
    // coincidência. Com um custo só eles não podem mais colar: a distância é
    // sempre a diferença de markup.
    expect(p.comPapel).toBe(94.63)
    expect(p.semPapel).toBe(73.6)
    expect(p.semPapel).toBeLessThan(p.comPapel)
  })
})
