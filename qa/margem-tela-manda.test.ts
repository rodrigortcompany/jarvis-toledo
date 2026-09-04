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
  revenda: null,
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
  revenda: null,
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
    // 🔴 25/08: cada tabela cai para a SUA base. Markup zero quer dizer "não
    // somei margem" — não quer dizer que os dois viram o mesmo número. Com nota
    // para no líquido (52,57), sem nota no bruto (67,57).
    //
    // ⚠️ Na tela de Margens zerada, o Kaique vai ver R$ 15 de diferença entre as
    // duas tabelas SEM ter posto margem nenhuma. Aquilo não é sobra: é o imposto
    // que ele não credita quando compra sem nota. Vale explicar quando aparecer,
    // porque em 18/08 essa mesma diferença foi lida como erro.
    expect(p.comPapel, 'com papel zerado tem que dar o custo LÍQUIDO').toBe(52.57)
    expect(p.semPapel, 'sem papel zerado tem que dar o custo BRUTO').toBe(67.57)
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
    // com nota  52,57 × 1,80 = 94,626 → 94,63
    // sem nota   67,57 × 1,40 = 94,598 → 94,60
    //
    // 🔴 O FALSO POSITIVO DA CALL DE 18/08 VOLTOU, e este teste existe para que
    // ele nunca mais passe despercebido. Naquele dia o Kaique conferiu
    // "52,57 × 1,80 = 94,63" contra um 94,60 na tela e deu por certo — mas
    // aquele 94,60 era o preço SEM PAPEL, outra base e outro multiplicador.
    // TRÊS CENTAVOS separaram a validação do engano, e a conclusão errada
    // custou doze minutos de call.
    //
    // A coincidência é consequência inevitável de bases diferentes: dois
    // caminhos distintos podem chegar ao mesmo número. Por isso a tela de
    // conferência mostra a CADEIA (base + insumos + multiplicador) e não só o
    // resultado — ver `extratoDoPreco`. Um número sozinho pode ser confirmado
    // por acidente; a cadeia que o produziu, não.
    expect(p.comPapel).toBe(94.63)
    expect(p.semPapel).toBe(94.6)
    expect(Math.abs(p.comPapel - p.semPapel), 'os dois colam — é por isso que a conferência mostra a cadeia').toBeLessThan(0.05)
  })
})
