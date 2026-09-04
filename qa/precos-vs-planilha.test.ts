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
 * sem nota em ~8% sem avisar ninguém. Por isso a montagem de insumos aqui
 * espelha `carregarCatalogo` (`src/lib/precificacao-insumos.ts`) — a função
 * que a aplicação de verdade usa — e não `preco-ponta-a-ponta.test.ts`.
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
import { margensDoTipo, precoCalculado, type Margens, type MargensDoTipo } from '@/domain/margem'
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
/**
 * ⚠️ A MESMA ARMADILHA DO `sem_nf`, DE NOVO — e ela pegou.
 *
 * Este comparador monta o catálogo à mão e, quando a margem por tipo entrou
 * (migration 058), ele continuou usando só a global: mediu um motor que já não
 * era o de produção e imprimiu os números velhos como se nada tivesse mudado.
 * Toda vez que o cálculo ganhar uma fonte de dado nova, ela precisa entrar AQUI
 * também, senão a conferência mente com cara de rigor.
 */
let margensPorTipo: Record<string, MargensDoTipo> = {}

beforeAll(async () => {
  const [cores, mats, cfg, margensTipo] = await Promise.all([
    sel('toledo_cores', 'select=*'),
    sel('toledo_materiais', 'select=*&usa_no_preco=eq.true'),
    sel('toledo_precificacao_config', 'select=*&id=eq.1'),
    sel('toledo_margens_tipo', 'select=*'),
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
    revenda: null,
    adicional_limpeza: n(k.adicional_limpeza),
  }

  // Margem por TIPO (migration 058), do mesmo jeito que `carregarCatalogo` monta.
  margensPorTipo = {}
  for (const l of margensTipo) {
    const t = String(l.tipo ?? '').trim()
    if (!t) continue
    margensPorTipo[t] = {
      com_papel: {
        ACIMA_100: n(l.markup_com_papel_acima_100),
        ACIMA_50: n(l.markup_com_papel_acima_50),
        ABAIXO_50: n(l.markup_com_papel_abaixo_50),
      },
      sem_papel: {
        ACIMA_100: n(l.markup_sem_papel_acima_100),
        ACIMA_50: n(l.markup_sem_papel_acima_50),
        ABAIXO_50: n(l.markup_sem_papel_abaixo_50),
      },
    revenda: null,
    }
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

interface RegraSanidade {
  falhas: number
}

interface SanidadeGabarito {
  tem_os_6_precos: RegraSanidade
  faixa_50_100_e_115x_com_nf: RegraSanidade
  faixa_ate_50_e_130x_com_nf: RegraSanidade
  faixa_50_100_e_115x_sem_nf: RegraSanidade
  faixa_ate_50_e_130x_sem_nf: RegraSanidade
  invariante_sem_nf_tudo_ou_nada: RegraSanidade
}

const gabaritoPath = new URL('./gabarito-planilha.json', import.meta.url)
const gabarito = JSON.parse(readFileSync(gabaritoPath, 'utf8')) as {
  itens: ItemGabarito[]
  sanidade: SanidadeGabarito
}

// Quantas linhas da planilha são TELHA TERMOPIR (descontinuada, sem par sem
// NF) — a única razão esperada para `tem_os_6_precos` falhar. Contado do
// próprio gabarito, não hardcoded, para não mentir se o catálogo mudar.
const QTD_TERMOPIR = gabarito.itens.filter((i) => i.produto.includes('TERMOPIR')).length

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

// ⚠️ SÓ AS DUAS TABELAS DA PLANILHA. O gabarito é o CSV do Kaique, que tem
// coluna de com NF e de sem NF — REVENDA (migration 067) nasceu depois e não tem
// contraparte ali. Incluí-la no tipo obrigaria a inventar um campo de gabarito
// que não existe, e o teste passaria a conferir o sistema contra nada.
const CAMPO_PRECO: Record<Exclude<TabelaPreco, 'REVENDA'>, Record<FaixaMetragem, keyof ItemGabarito>> = {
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
// As duas que o gabarito da planilha cobre. REVENDA fica fora por não ter
// contraparte no CSV do Kaique — ver a nota em CAMPO_PRECO.
const TABELAS: Exclude<TabelaPreco, 'REVENDA'>[] = ['COM_NF', 'SEM_NF']

// Tolerância de arredondamento para CUSTO (Step 3 do brief). `somarComposicao`
// arredonda o custo em 2 casas UMA vez, sem markup nenhum aplicado depois — o
// pior caso é meio centavo (R$ 0,005), e R$ 0,01 sobra folga sem esconder
// divergência de verdade.
const TOLERANCIA_CUSTO = 0.01

/**
 * Tolerância de arredondamento para PREÇO — precisa ACOMPANHAR o markup.
 *
 * ⚠️ [Fix round 1 — achado do review] A primeira versão deste teste usava
 * R$ 0,01 fixo aqui também, e isso NÃO absorve o arredondamento que existe
 * para absorver: o motor arredonda o CUSTO em 2 casas (`somarComposicao`,
 * `src/domain/custo-insumo.ts`) e SÓ DEPOIS aplica o markup
 * (`precosNaFaixa`, `src/domain/margem.ts`) — e arredonda de novo o preço
 * final. O primeiro arredondamento (até R$ 0,005 de folga) é AMPLIFICADO
 * pelo multiplicador da faixa antes do segundo arredondar de novo: meio
 * centavo de custo × 2,457 (com papel, abaixo de 50 m) = R$ 0,0123 —
 * sozinho já maior que a tolerância fixa de R$ 0,01 que a primeira versão
 * usava. Isso classificou ~231 comparações como "divergência" quando eram
 * só arredondamento se propagando pelo markup, não erro de conta.
 *
 * A tolerância certa soma os dois arredondamentos: R$ 0,005 de folga no
 * preço final + R$ 0,005 de folga no custo, amplificado pelo multiplicador
 * da própria faixa/tabela (`1 + markup/100`).
 */
function toleranciaPreco(tabela: TabelaPreco, faixa: FaixaMetragem): number {
  const markupPct = tabela === 'SEM_NF' ? margens.sem_papel[faixa] : margens.com_papel[faixa]
  return 0.005 + 0.005 * (1 + markupPct / 100)
}

// Limite para separar "diverge por centavos" (arredondamento residual, algum
// caminho de conta que a fórmula acima não previu) de "diverge de verdade"
// no resumo impresso — folgado o bastante para nunca disputar espaço com a
// tolerância calculada acima (teto 0,005 + 0,005 × 2,457 = R$ 0,0173 nas
// margens de hoje) e apertado o bastante para nunca confundir com divergência
// estrutural (o review mediu a distribuição real como bimodal: nada entre
// R$ 0,02 e R$ 0,50).
const LIMITE_ARREDONDAMENTO_RESIDUAL = 0.05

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
  tolerancia: number,
): boolean {
  const deltaAbs = obtido - esperado
  if (Math.abs(deltaAbs) <= tolerancia) return true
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

/** Separa divergências em "arredondamento residual" × "estrutural", para o resumo não conflatar as duas. */
function separarPorMagnitude(divergencias: Divergencia[]): { residuais: Divergencia[]; estruturais: Divergencia[] } {
  return {
    residuais: divergencias.filter((d) => Math.abs(d.deltaAbs) <= LIMITE_ARREDONDAMENTO_RESIDUAL),
    estruturais: divergencias.filter((d) => Math.abs(d.deltaAbs) > LIMITE_ARREDONDAMENTO_RESIDUAL),
  }
}

const pct = (parte: number, total: number) => (total > 0 ? ((parte / total) * 100).toFixed(1) : '0.0')

// ─── Sanidade das faixas escolhidas ──────────────────────────────────────────

describe('as metragens da amostra caem cada uma numa faixa diferente', () => {
  it('300 m → ACIMA_100 · 60 m → ACIMA_50 · 10 m → ABAIXO_50', () => {
    expect(faixaDeMetragem(300)).toBe('ACIMA_100')
    expect(faixaDeMetragem(60)).toBe('ACIMA_50')
    expect(faixaDeMetragem(10)).toBe('ABAIXO_50')
  })
})

// M5 (review final): a sanidade (1,15× / 1,30× / "só as TERMOPIR sem par sem
// NF") só roda em `scripts/extrair-gabarito.mjs`, na hora da extração — e o
// resultado fica congelado no JSON (ver I4, §9 do relatório: o .xlsx original
// está fora do repo). Sem isto, uma edição manual no JSON passaria batido.
describe('sanidade do gabarito (reasserida aqui porque o .xlsx fonte está fora do repo)', () => {
  it('as 4 regras de faixa batem 100% e só a TELHA TERMOPIR fica sem par sem NF', () => {
    const { sanidade } = gabarito
    expect(sanidade.tem_os_6_precos.falhas).toBe(QTD_TERMOPIR)
    expect(sanidade.faixa_50_100_e_115x_com_nf.falhas).toBe(0)
    expect(sanidade.faixa_ate_50_e_130x_com_nf.falhas).toBe(0)
    expect(sanidade.faixa_50_100_e_115x_sem_nf.falhas).toBe(0)
    expect(sanidade.faixa_ate_50_e_130x_sem_nf.falhas).toBe(0)
    expect(sanidade.invariante_sem_nf_tudo_ou_nada.falhas).toBe(0)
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
      if (
        comparar(item.produto, item.tipo, 'custo COM_NF (líquido)', item.custo_com_nf, r.custo.totalLiquido, custoDivergencias, TOLERANCIA_CUSTO)
      ) {
        custoBatidos++
      }
      if (item.tem_par_sem_nf && item.custo_sem_nf != null) {
        custoComparacoes++
        if (
          comparar(item.produto, item.tipo, 'custo SEM_NF (bruto)', item.custo_sem_nf, r.custo.totalBruto, custoDivergencias, TOLERANCIA_CUSTO)
        ) {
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

          // A margem É DO TIPO, como em produção (`precoPorInsumos`). Usar a
          // global aqui mediria um motor que não existe mais.
          const p = precoCalculado(r.custo, margensDoTipo(margens, margensPorTipo, String(item.tipo)), metros, tabela)
          precoComparacoes++
          agregado.comparacoes++

          const antes = precoDivergencias.length
          const bateu = comparar(
            item.produto,
            item.tipo,
            `preço ${tabela} @${metros}m (${faixa})`,
            esperado,
            p.cheio,
            precoDivergencias,
            toleranciaPreco(tabela, faixa),
          )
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

    const custoSep = separarPorMagnitude(custoDivergencias)
    // eslint-disable-next-line no-console
    console.log(`\nCUSTO — ${custoComparacoes} comparações (tolerância R$ ${TOLERANCIA_CUSTO.toFixed(2)}, fixa — sem markup no meio):`)
    // eslint-disable-next-line no-console
    console.log(`  bateram ................................ ${custoBatidos} (${pct(custoBatidos, custoComparacoes)}%)`)
    // eslint-disable-next-line no-console
    console.log(`  divergem por centavos (arredondamento) . ${custoSep.residuais.length}`)
    // eslint-disable-next-line no-console
    console.log(`  divergem estruturalmente ................ ${custoSep.estruturais.length}`)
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

    const precoSep = separarPorMagnitude(precoDivergencias)
    // eslint-disable-next-line no-console
    console.log(`\nPREÇO — ${precoComparacoes} comparações (3 faixas × até 2 tabelas, tolerância variável — ver toleranciaPreco()):`)
    // eslint-disable-next-line no-console
    console.log(`  bateram (dentro da tolerância de arredondamento) . ${precoBatidos} (${pct(precoBatidos, precoComparacoes)}%)`)
    // eslint-disable-next-line no-console
    console.log(
      `  divergem por centavos (arredondamento residual) .. ${precoSep.residuais.length} (${pct(precoSep.residuais.length, precoComparacoes)}%)`,
    )
    // eslint-disable-next-line no-console
    console.log(
      `  divergem ESTRUTURALMENTE (> R$ ${LIMITE_ARREDONDAMENTO_RESIDUAL.toFixed(2)}) ....... ${precoSep.estruturais.length} (${pct(precoSep.estruturais.length, precoComparacoes)}%)`,
    )
    // eslint-disable-next-line no-console
    console.log(
      `  → headline: ${precoBatidos + precoSep.residuais.length}/${precoComparacoes} (${pct(precoBatidos + precoSep.residuais.length, precoComparacoes)}%) batem dentro do que é arredondamento; a divergência REAL é ${precoSep.estruturais.length}/${precoComparacoes} (${pct(precoSep.estruturais.length, precoComparacoes)}%).`,
    )

    // eslint-disable-next-line no-console
    console.log('\nDistribuição por TIPO × TABELA (o que revela padrão x ruído; "delta médio" é só das QUE DIVERGIRAM estruturalmente):')
    for (const [grupo, agregado] of [...porTipoTabela.entries()].sort()) {
      const taxaBate = pct(agregado.batidos, agregado.comparacoes)
      const media = agregado.deltasPct.length > 0 ? agregado.deltasPct.reduce((s, v) => s + v, 0) / agregado.deltasPct.length : 0
      const min = agregado.deltasPct.length > 0 ? Math.min(...agregado.deltasPct) : 0
      const max = agregado.deltasPct.length > 0 ? Math.max(...agregado.deltasPct) : 0
      // eslint-disable-next-line no-console
      console.log(
        `  ${grupo.padEnd(32)} ${String(agregado.batidos).padStart(3)}/${String(agregado.comparacoes).padEnd(3)} bateram (${taxaBate.padStart(5)}%)` +
          (agregado.deltasPct.length > 0
            ? `  · delta médio das divergentes ${media >= 0 ? '+' : ''}${media.toFixed(2)}% (faixa ${min.toFixed(2)}% a ${max.toFixed(2)}%)`
            : ''),
      )
    }

    if (precoSep.estruturais.length > 0) {
      const piores = [...precoSep.estruturais].sort((a, b) => Math.abs(b.deltaPct) - Math.abs(a.deltaPct)).slice(0, 15)
      // eslint-disable-next-line no-console
      console.log('\n  15 maiores divergências ESTRUTURAIS de preço:')
      for (const d of piores) {
        // eslint-disable-next-line no-console
        console.log(
          `    ${d.produto} [${d.campo}]: esperado R$ ${d.esperado.toFixed(2)}, sistema R$ ${d.obtido.toFixed(2)} (${d.deltaPct >= 0 ? '+' : ''}${d.deltaPct.toFixed(2)}%)`,
        )
      }
    }
    if (precoSep.residuais.length > 0) {
      // eslint-disable-next-line no-console
      console.log(`\n  (${precoSep.residuais.length} divergência(s) de arredondamento residual, todas ≤ R$ ${LIMITE_ARREDONDAMENTO_RESIDUAL.toFixed(2)}, omitidas da lista acima.)`)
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
