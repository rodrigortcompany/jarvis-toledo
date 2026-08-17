/**
 * O SISTEMA CALCULA O MESMO PREÇO DA PLANILHA "Precificação 2026"?
 *
 * Compara `composicaoDaTelha` + `precoCalculado` — o motor REAL, o mesmo que o
 * orçamento chama — contra `qa/gabarito-planilha.json` (Task 1: 437 itens
 * extraídos da planilha, célula a célula, sem recálculo).
 *
 * ⚠️ A ARMADILHA QUE ESTE ARQUIVO EXISTE PARA NÃO REPETIR: `preco-ponta-a-ponta.test.ts`
 * reconstrói os insumos à mão e NÃO monta o campo `sem_nf` (migration 057) — a
 * bobina Natural troca para a importada (BOB-IMP) na conta SEM NOTA. Sem isso,
 * este comparador mediria um motor diferente do de produção e erraria o preço
 * sem nota em ~8% sem avisar ninguém (ver achado do controlador, `progress.md`
 * desta pasta). Por isso a montagem de insumos aqui espelha
 * `carregarCatalogo` (`src/lib/precificacao-insumos.ts`) — a função que a
 * aplicação de verdade usa — e não `preco-ponta-a-ponta.test.ts`.
 *
 * Não é teste de unidade: fala com o Supabase de PRODUÇÃO, só leitura (nenhum
 * `insert`/`update`/`delete` neste arquivo). Vive fora de `src/domain` e roda
 * por `vitest.e2e.config.ts` (`npm run qa`), sem entrar no gate de commit.
 *
 * ESTE TESTE MEDE, NÃO JULGA: não falha por divergência de preço — imprime a
 * distribuição e deixa a decisão para quem lê o relatório (Task 3). Só falha
 * se o motor quebrar (exceção) ou se a amostra for pequena demais para
 * significar algo.
 */

import { describe, it, expect, beforeAll } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  composicaoDaTelha,
  chaveDaEspessuraNominal,
  tipoPorId,
  type InsumoCadastrado,
  type CoresPintura,
  type SelecaoTelha,
} from '@/domain/composicao-telha'
import { precoCalculado, type Margens } from '@/domain/margem'
import { faixaDeMetragem, type FaixaMetragem } from '@/domain/precificacao'
import type { TabelaPreco } from '@/domain/tabela-preco'

// ─── Conexão (mesmo padrão de preco-ponta-a-ponta.test.ts) ──────────────────

const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split('\n')
    .filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)
const URL_BASE = env.NEXT_PUBLIC_SUPABASE_URL
const KEY = env.SUPABASE_SERVICE_ROLE_KEY

async function sel(tabela: string, query: string): Promise<Record<string, unknown>[]> {
  const r = await fetch(`${URL_BASE}/rest/v1/${tabela}?${query}`, {
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}` },
  })
  if (!r.ok) throw new Error(`${tabela}: ${r.status} ${await r.text()}`)
  return r.json()
}

const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)

let insumos: InsumoCadastrado[] = []
let pinturas: CoresPintura[] = []
let margens: Margens

beforeAll(async () => {
  const [cores, mats, cfg] = await Promise.all([
    sel('toledo_cores', 'select=*'),
    sel('toledo_materiais', 'select=*&usa_no_preco=eq.true'),
    sel('toledo_precificacao_config', 'select=*&id=eq.1'),
  ])

  insumos = [
    ...cores
      .filter((c) => (c.tipo === 'NATURAL' || c.tipo === 'PP') && c.ativo !== false && n(c.custo_bruto) > 0)
      .map<InsumoCadastrado>((c) => ({
        grupo: 'BOBINA',
        nome: String(c.nome),
        chave: String(c.nome),
        codigo: String(c.codigo_bobina ?? c.nome),
        natural: c.tipo === 'NATURAL',
        custo_bruto: n(c.custo_bruto),
        icms_pct: n(c.icms_pct),
        ipi_pct: n(c.ipi_pct),
        pis_cofins_pct: n(c.pis_cofins_pct),
        frete: n(c.frete),
        unidade: 'kg',
        peso_kg_por_metro: n(c.peso_kg_por_metro),
        // A ARMADILHA: a bobina que vale SEM NOTA, quando é outra (migration
        // 057) — só as duas Natural têm isto preenchido. Omitir este campo é
        // exatamente o defeito que este arquivo existe para não repetir.
        sem_nf:
          n(c.custo_bruto_sem_nf) > 0
            ? {
                custo_bruto: n(c.custo_bruto_sem_nf),
                icms_pct: n(c.icms_pct_sem_nf),
                ipi_pct: n(c.ipi_pct_sem_nf),
                pis_cofins_pct: n(c.pis_cofins_pct_sem_nf),
                frete: n(c.frete_sem_nf),
              }
            : undefined,
      })),
    ...mats
      .filter((m) => m.ativo !== false && m.grupo_preco && m.chave_preco)
      .map<InsumoCadastrado>((m) => ({
        grupo: m.grupo_preco as InsumoCadastrado['grupo'],
        nome: String(m.rotulo_preco ?? m.nome),
        chave: String(m.chave_preco),
        codigo: String(m.nome),
        custo_bruto: n(m.custo_referencia),
        icms_pct: n(m.icms_pct),
        ipi_pct: n(m.ipi_pct),
        pis_cofins_pct: n(m.pis_cofins_pct),
        frete: n(m.frete),
        unidade: m.unidade === 'kg' ? 'kg' : 'pc',
        peso_kg_por_metro: n(m.peso_kg_por_metro),
      })),
  ]
  pinturas = cores
    .filter((c) => c.tipo === 'ELETROSTATICA' && c.ativo !== false && n(c.preco_adicional_m2) > 0)
    .map<CoresPintura>((c) => ({ nome: String(c.nome), valor: n(c.preco_adicional_m2) }))

  const k = cfg[0] ?? {}
  margens = {
    com_papel: {
      ACIMA_100: n(k.markup_com_papel_acima_100),
      ACIMA_50: n(k.markup_com_papel_acima_50),
      ABAIXO_50: n(k.markup_com_papel_abaixo_50),
    },
    sem_papel: {
      ACIMA_100: n(k.markup_sem_papel_acima_100),
      ACIMA_50: n(k.markup_sem_papel_acima_50),
      ABAIXO_50: n(k.markup_sem_papel_abaixo_50),
    },
    adicional_limpeza: n(k.adicional_limpeza),
  }
})

const ctx = () => ({ insumos, pinturas, adicionalLimpeza: margens.adicional_limpeza })

// ─── O gabarito (Task 1) ─────────────────────────────────────────────────────

interface ItemGabarito {
  linha_planilha: number
  produto: string
  tipo: string
  maquina: string
  espessura_mm: number | null
  cor_interna: string | null
  cor_externa: string | null
  custo_com_nf: number
  preco_com_nf_mais_100m: number
  preco_com_nf_50_100m: number
  preco_com_nf_ate_50m: number
  tem_par_sem_nf: boolean
  custo_sem_nf: number | null
  preco_sem_nf_mais_100m: number | null
  preco_sem_nf_50_100m: number | null
  preco_sem_nf_ate_50m: number | null
}

const gabaritoPath = new URL('./gabarito-planilha.json', import.meta.url)
const gabarito = JSON.parse(readFileSync(gabaritoPath, 'utf8')) as { itens: ItemGabarito[] }

// Amostra mínima exigida pelo Step 4 do brief — a task falha se o gabarito
// encolher abaixo disto, não por divergência de preço.
const AMOSTRA_MINIMA = 100

function selDoItem(item: ItemGabarito): SelecaoTelha {
  return {
    tipo: item.tipo,
    maquina: item.maquina,
    espessura: chaveDaEspessuraNominal(item.espessura_mm),
    // Telha de 1 face grava a cor em cor_interna e deixa cor_externa nula
    // (confirmado no gabarito) — mesma convenção de `selDaLinha` em
    // preco-ponta-a-ponta.test.ts.
    cor_unica: item.cor_interna ?? item.cor_externa,
    cor_interna: item.cor_interna,
    cor_externa: item.cor_externa,
  }
}

// Metros que caem, sem ambiguidade, em cada faixa — confirmado contra
// `faixaDeMetragem` no describe de sanidade abaixo, não presumido.
const METROS_DA_FAIXA: Record<FaixaMetragem, number> = { ACIMA_100: 300, ACIMA_50: 60, ABAIXO_50: 10 }

const CAMPO_PRECO: Record<TabelaPreco, Record<FaixaMetragem, keyof ItemGabarito>> = {
  COM_NF: {
    ACIMA_100: 'preco_com_nf_mais_100m',
    ACIMA_50: 'preco_com_nf_50_100m',
    ABAIXO_50: 'preco_com_nf_ate_50m',
  },
  SEM_NF: {
    ACIMA_100: 'preco_sem_nf_mais_100m',
    ACIMA_50: 'preco_sem_nf_50_100m',
    ABAIXO_50: 'preco_sem_nf_ate_50m',
  },
}

const FAIXAS: FaixaMetragem[] = ['ACIMA_100', 'ACIMA_50', 'ABAIXO_50']
const TABELAS: TabelaPreco[] = ['COM_NF', 'SEM_NF']

// Tolerância de arredondamento (Step 3 do brief). O motor arredonda custo e
// preço em 2 casas (`arredondar`); o gabarito guarda o float cru do Excel —
// uma diferença de até meio centavo nasce só do arredondamento, não de conta
// errada.
const TOLERANCIA = 0.01

interface Divergencia {
  produto: string
  tipo: string
  campo: string
  esperado: number
  obtido: number
  deltaAbs: number
  deltaPct: number
}

function comparar(
  produto: string,
  tipo: string,
  campo: string,
  esperado: number,
  obtido: number,
  divergencias: Divergencia[],
): boolean {
  const deltaAbs = obtido - esperado
  if (Math.abs(deltaAbs) <= TOLERANCIA) return true
  divergencias.push({
    produto,
    tipo,
    campo,
    esperado,
    obtido,
    deltaAbs,
    deltaPct: esperado !== 0 ? (deltaAbs / esperado) * 100 : 0,
  })
  return false
}

// ─── Sanidade das faixas escolhidas ──────────────────────────────────────────

describe('as metragens da amostra caem cada uma numa faixa diferente', () => {
  it('300 m → ACIMA_100 · 60 m → ACIMA_50 · 10 m → ABAIXO_50', () => {
    expect(faixaDeMetragem(300)).toBe('ACIMA_100')
    expect(faixaDeMetragem(60)).toBe('ACIMA_50')
    expect(faixaDeMetragem(10)).toBe('ABAIXO_50')
  })
})

// ─── O comparador ────────────────────────────────────────────────────────────

describe('preço calculado × preço da planilha "Precificação 2026"', () => {
  it('mede custo e preço do motor real contra o gabarito, e imprime a distribuição', () => {
    expect(gabarito.itens.length).toBeGreaterThanOrEqual(AMOSTRA_MINIMA)

    const semTipoNoSistema: string[] = [] // TELHA TERMOPIR — descontinuada, tipoPorId devolve null
    const semComposicao: { produto: string; faltando: string[] }[] = [] // insumo faltando no cadastro

    const custoDivergencias: Divergencia[] = []
    let custoComparacoes = 0
    let custoBatidos = 0

    const precoDivergencias: Divergencia[] = []
    let precoComparacoes = 0
    let precoBatidos = 0

    // Distribuição por tipo × tabela, para separar "bate" de "diverge por
    // grupo de produto" — é o que torna o resumo acionável em vez de ruído.
    const porTipoTabela = new Map<string, { comparacoes: number; batidos: number; deltasPct: number[] }>()
    const chaveTipoTabela = (tipo: string, tabela: TabelaPreco) => `${tipo} · ${tabela === 'COM_NF' ? 'com NF' : 'sem NF'}`

    for (const item of gabarito.itens) {
      const tipo = tipoPorId(item.tipo)
      if (!tipo) {
        semTipoNoSistema.push(item.produto)
        continue
      }

      const r = composicaoDaTelha(selDoItem(item), ctx())
      if (!r.ok) {
        semComposicao.push({ produto: item.produto, faltando: r.faltando })
        continue
      }

      // ── CUSTO antes de preço (Step 2) ──
      custoComparacoes++
      if (comparar(item.produto, item.tipo, 'custo COM_NF (líquido)', item.custo_com_nf, r.custo.totalLiquido, custoDivergencias)) {
        custoBatidos++
      }
      if (item.tem_par_sem_nf && item.custo_sem_nf != null) {
        custoComparacoes++
        if (comparar(item.produto, item.tipo, 'custo SEM_NF (bruto)', item.custo_sem_nf, r.custo.totalBruto, custoDivergencias)) {
          custoBatidos++
        }
      }

      // ── PREÇO nas 3 faixas × 2 tabelas (Step 3) ──
      for (const tabela of TABELAS) {
        if (tabela === 'SEM_NF' && !item.tem_par_sem_nf) continue

        const grupo = chaveTipoTabela(item.tipo, tabela)
        if (!porTipoTabela.has(grupo)) porTipoTabela.set(grupo, { comparacoes: 0, batidos: 0, deltasPct: [] })
        const agregado = porTipoTabela.get(grupo)!

        for (const faixa of FAIXAS) {
          const metros = METROS_DA_FAIXA[faixa]
          const campo = CAMPO_PRECO[tabela][faixa]
          const esperado = item[campo] as number | null
          if (esperado == null) continue // sem par sem NF nesta faixa — já filtrado acima, defensivo

          const p = precoCalculado(r.custo, margens, metros, tabela)
          precoComparacoes++
          agregado.comparacoes++

          const antes = precoDivergencias.length
          const bateu = comparar(item.produto, item.tipo, `preço ${tabela} @${metros}m (${faixa})`, esperado, p.cheio, precoDivergencias)
          if (bateu) {
            precoBatidos++
            agregado.batidos++
          } else {
            agregado.deltasPct.push(precoDivergencias[antes].deltaPct)
          }
        }
      }
    }

    // ── Resumo impresso — o produto desta task ──
    // eslint-disable-next-line no-console
    console.log(`\n${'═'.repeat(78)}`)
    // eslint-disable-next-line no-console
    console.log('CONFERÊNCIA DE PREÇO — sistema × planilha "Precificação 2026"')
    // eslint-disable-next-line no-console
    console.log('═'.repeat(78))
    // eslint-disable-next-line no-console
    console.log(`\nGabarito: ${gabarito.itens.length} itens.`)
    // eslint-disable-next-line no-console
    console.log(`  sem tipo no sistema (TELHA TERMOPIR, descontinuada) .. ${semTipoNoSistema.length}`)
    // eslint-disable-next-line no-console
    console.log(`  sem composição (insumo faltando) ..................... ${semComposicao.length}`)
    // eslint-disable-next-line no-console
    console.log(`  comparáveis ........................................... ${gabarito.itens.length - semTipoNoSistema.length - semComposicao.length}`)
    if (semComposicao.length > 0) {
      // eslint-disable-next-line no-console
      console.log('\n  Itens sem composição (primeiros 10):')
      for (const s of semComposicao.slice(0, 10)) {
        // eslint-disable-next-line no-console
        console.log(`    ${s.produto} → falta: ${s.faltando.join(', ')}`)
      }
    }

    // eslint-disable-next-line no-console
    console.log(`\nCUSTO — ${custoComparacoes} comparações (tolerância R$ ${TOLERANCIA.toFixed(2)}):`)
    // eslint-disable-next-line no-console
    console.log(`  bateram .... ${custoBatidos} (${((custoBatidos / custoComparacoes) * 100).toFixed(1)}%)`)
    // eslint-disable-next-line no-console
    console.log(`  divergiram .. ${custoDivergencias.length}`)
    if (custoDivergencias.length > 0) {
      const piores = [...custoDivergencias].sort((a, b) => Math.abs(b.deltaPct) - Math.abs(a.deltaPct)).slice(0, 10)
      // eslint-disable-next-line no-console
      console.log('  10 maiores divergências de custo:')
      for (const d of piores) {
        // eslint-disable-next-line no-console
        console.log(
          `    ${d.produto} [${d.campo}]: esperado R$ ${d.esperado.toFixed(2)}, sistema R$ ${d.obtido.toFixed(2)} (${d.deltaPct >= 0 ? '+' : ''}${d.deltaPct.toFixed(2)}%)`,
        )
      }
    }

    // eslint-disable-next-line no-console
    console.log(`\nPREÇO — ${precoComparacoes} comparações (3 faixas × até 2 tabelas, tolerância R$ ${TOLERANCIA.toFixed(2)}):`)
    // eslint-disable-next-line no-console
    console.log(`  bateram .... ${precoBatidos} (${((precoBatidos / precoComparacoes) * 100).toFixed(1)}%)`)
    // eslint-disable-next-line no-console
    console.log(`  divergiram .. ${precoDivergencias.length}`)

    // eslint-disable-next-line no-console
    console.log('\nDistribuição por TIPO × TABELA (o que revela padrão x ruído):')
    for (const [grupo, agregado] of [...porTipoTabela.entries()].sort()) {
      const pct = agregado.comparacoes > 0 ? (agregado.batidos / agregado.comparacoes) * 100 : 0
      const media = agregado.deltasPct.length > 0 ? agregado.deltasPct.reduce((s, v) => s + v, 0) / agregado.deltasPct.length : 0
      const min = agregado.deltasPct.length > 0 ? Math.min(...agregado.deltasPct) : 0
      const max = agregado.deltasPct.length > 0 ? Math.max(...agregado.deltasPct) : 0
      // eslint-disable-next-line no-console
      console.log(
        `  ${grupo.padEnd(32)} ${String(agregado.batidos).padStart(3)}/${String(agregado.comparacoes).padEnd(3)} bateram (${pct.toFixed(0).padStart(3)}%)` +
          (agregado.deltasPct.length > 0 ? `  · delta médio ${media >= 0 ? '+' : ''}${media.toFixed(2)}% (faixa ${min.toFixed(2)}% a ${max.toFixed(2)}%)` : ''),
      )
    }

    if (precoDivergencias.length > 0) {
      const piores = [...precoDivergencias].sort((a, b) => Math.abs(b.deltaPct) - Math.abs(a.deltaPct)).slice(0, 15)
      // eslint-disable-next-line no-console
      console.log('\n  15 maiores divergências de preço:')
      for (const d of piores) {
        // eslint-disable-next-line no-console
        console.log(
          `    ${d.produto} [${d.campo}]: esperado R$ ${d.esperado.toFixed(2)}, sistema R$ ${d.obtido.toFixed(2)} (${d.deltaPct >= 0 ? '+' : ''}${d.deltaPct.toFixed(2)}%)`,
        )
      }
    }
    // eslint-disable-next-line no-console
    console.log(`\n${'═'.repeat(78)}\n`)

    // ── O gate (Step 5): falha só se o motor quebrar (exceção já teria
    // interrompido o loop acima) ou se a amostra comparável for pequena
    // demais para significar algo — NUNCA por divergência de preço. ──
    const comparaveis = gabarito.itens.length - semTipoNoSistema.length - semComposicao.length
    expect(comparaveis).toBeGreaterThanOrEqual(AMOSTRA_MINIMA)
    expect(custoComparacoes).toBeGreaterThanOrEqual(AMOSTRA_MINIMA)
    expect(precoComparacoes).toBeGreaterThanOrEqual(AMOSTRA_MINIMA)
  })
})
