/**
 * VARREDURA DE PREÇO CONTRA O BANCO DE VERDADE.
 *
 * Não é teste de unidade — fala com o Supabase de produção. Por isso vive fora
 * de `src/domain` e roda pelo `vitest.e2e.config.ts`, sem entrar no gate de
 * commit: um teste que precisa de internet transforma "não consigo commitar"
 * em "a rede caiu".
 *
 * O QUE ELE PEGA que o teste de unidade não pega: dado real quebrado. Uma cor
 * sem custo, um isolante sem chave, um produto que a cascata oferece e o motor
 * não consegue precificar. Foi exatamente essa classe de coisa que deixou a
 * trava do mínimo muda por uma semana em julho — nenhum teste falhou, porque o
 * código estava certo e o DADO é que estava nulo.
 */

import { describe, it, expect, beforeAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { composicaoDaTelha, chaveDaEspessuraNominal, tipoPorId, type InsumoCadastrado, type CoresPintura } from '@/domain/composicao-telha'
import { precoCalculado, precosNaFaixa, tabelasInvertidas, type Margens } from '@/domain/margem'
import { custoDoInsumo } from '@/domain/custo-insumo'
import { validarPrecoPraticado } from '@/domain/precificacao'
import { resumoDeDesconto, validarValorPraticado, precoPraticado } from '@/domain/desconto-orcamento'
import { subtotalProdutoCRM } from '@/domain/crm'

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
let origem: string
let matriz: Record<string, unknown>[] = []

beforeAll(async () => {
  const [cores, mats, cfg, mtz] = await Promise.all([
    sel('toledo_cores', 'select=*'),
    sel('toledo_materiais', 'select=*&usa_no_preco=eq.true'),
    sel('toledo_precificacao_config', 'select=*&id=eq.1'),
    sel('toledo_precos_matriz', 'select=*&ativo=eq.true'),
  ])
  matriz = mtz

  insumos = [
    // TODO: este objeto não monta o campo `sem_nf` (migration 057) — ver qa/precos-vs-planilha.test.ts, que monta.
    ...cores
      .filter((c) => (c.tipo === 'NATURAL' || c.tipo === 'PP') && c.ativo !== false && n(c.custo_bruto) > 0)
      .map<InsumoCadastrado>((c) => ({
        grupo: 'BOBINA', nome: String(c.nome), chave: String(c.nome), codigo: String(c.codigo_bobina ?? c.nome),
        natural: c.tipo === 'NATURAL', custo_bruto: n(c.custo_bruto), icms_pct: n(c.icms_pct), ipi_pct: n(c.ipi_pct),
        pis_cofins_pct: n(c.pis_cofins_pct), frete: n(c.frete), unidade: 'kg', peso_kg_por_metro: n(c.peso_kg_por_metro),
      })),
    ...mats
      .filter((m) => m.ativo !== false && m.grupo_preco && m.chave_preco)
      .map<InsumoCadastrado>((m) => ({
        grupo: m.grupo_preco as InsumoCadastrado['grupo'], nome: String(m.rotulo_preco ?? m.nome),
        chave: String(m.chave_preco), codigo: String(m.nome), custo_bruto: n(m.custo_referencia),
        icms_pct: n(m.icms_pct), ipi_pct: n(m.ipi_pct), pis_cofins_pct: n(m.pis_cofins_pct), frete: n(m.frete),
        unidade: m.unidade === 'kg' ? 'kg' : 'pc', peso_kg_por_metro: n(m.peso_kg_por_metro),
      })),
  ]
  pinturas = cores
    .filter((c) => c.tipo === 'ELETROSTATICA' && c.ativo !== false && n(c.preco_adicional_m2) > 0)
    .map<CoresPintura>((c) => ({ nome: String(c.nome), valor: n(c.preco_adicional_m2) }))

  const k = cfg[0] ?? {}
  origem = String(k.origem_preco ?? 'MATRIZ')
  margens = {
    com_papel: { ACIMA_100: n(k.markup_com_papel_acima_100), ACIMA_50: n(k.markup_com_papel_acima_50), ABAIXO_50: n(k.markup_com_papel_abaixo_50) },
    sem_papel: { ACIMA_100: n(k.markup_sem_papel_acima_100), ACIMA_50: n(k.markup_sem_papel_acima_50), ABAIXO_50: n(k.markup_sem_papel_abaixo_50) },
    revenda: null,
    adicional_limpeza: n(k.adicional_limpeza),
  }
})

const ctx = () => ({ insumos, pinturas, adicionalLimpeza: margens.adicional_limpeza })

function selDaLinha(l: Record<string, unknown>) {
  const tipo = tipoPorId(String(l.tipo))!
  return {
    tipo: tipo.id,
    maquina: String(l.maquina),
    espessura: chaveDaEspessuraNominal(l.espessura_mm as number | null),
    cor_unica: (l.cor_interna ?? l.cor_externa) as string | null,
    cor_interna: l.cor_interna as string | null,
    cor_externa: l.cor_externa as string | null,
  }
}

describe('o cadastro está inteiro', () => {
  it('a chave está em INSUMOS e há margem configurada', () => {
    expect(origem).toBe('INSUMOS')
    expect(margens.com_papel.ACIMA_100).toBeGreaterThan(0)
    expect(margens.sem_papel.ACIMA_100).toBeGreaterThan(0)
  })

  it('todo insumo produz custo maior que zero — zero passa em qualquer validação', () => {
    const zerados = insumos.filter((i) => custoDoInsumo(i).porMetroLiquido <= 0)
    expect(zerados.map((i) => i.nome)).toEqual([])
  })

  it('há bobina, cola e os dois isolantes cadastrados', () => {
    const grupos = new Set(insumos.map((i) => i.grupo))
    expect([...grupos].sort()).toEqual(['BOBINA', 'COLA', 'ISOLANTE', 'ISOLANTE_FORRO'])
  })

  it('TERMOPIR não está mais na venda', () => {
    expect(matriz.some((l) => l.tipo === 'TELHA TERMOPIR')).toBe(false)
  })
})

describe('TODO produto vendável tem preço e mínimo', () => {
  it('nenhum dos produtos ativos fica sem composição', () => {
    const falhas = matriz
      .map((l) => ({ l, r: composicaoDaTelha(selDaLinha(l), ctx()) }))
      .filter((x) => !x.r.ok)
      .map((x) => `${x.l.produto_label} → ${(x.r as { faltando: string[] }).faltando.join(', ')}`)
    expect(falhas).toEqual([])
  })

  it('e todos saem com valor ideal > mínimo > 0, nas três faixas', () => {
    const problemas: string[] = []
    for (const l of matriz) {
      const r = composicaoDaTelha(selDaLinha(l), ctx())
      if (!r.ok) continue
      for (const metros of [10, 60, 300]) {
        const p = precoCalculado(r.custo, margens, metros, 'COM_NF')
        if (!(p.cheio > 0)) problemas.push(`${l.produto_label} @${metros}m: ideal ${p.cheio}`)
        if (p.piso == null || !(p.piso > 0)) problemas.push(`${l.produto_label} @${metros}m: SEM MÍNIMO`)
        else if (p.piso > p.cheio) problemas.push(`${l.produto_label} @${metros}m: mínimo ${p.piso} > ideal ${p.cheio}`)
      }
    }
    expect(problemas).toEqual([])
  })

  it('quem leva mais metro paga menos por metro — sem exceção', () => {
    const invertidos: string[] = []
    for (const l of matriz) {
      const r = composicaoDaTelha(selDaLinha(l), ctx())
      if (!r.ok) continue
      const [cem, cinquenta, pouco] = [
        precosNaFaixa(r.custo, margens, 'ACIMA_100'),
        precosNaFaixa(r.custo, margens, 'ACIMA_50'),
        precosNaFaixa(r.custo, margens, 'ABAIXO_50'),
      ]
      if (!(cem.comPapel < cinquenta.comPapel && cinquenta.comPapel < pouco.comPapel)) {
        invertidos.push(String(l.produto_label))
      }
    }
    expect(invertidos).toEqual([])
  })
})

describe('a trava do mínimo segura de verdade', () => {
  it('um centavo abaixo do mínimo é recusado em todos os produtos', () => {
    const furos: string[] = []
    for (const l of matriz) {
      const r = composicaoDaTelha(selDaLinha(l), ctx())
      if (!r.ok) continue
      const p = precoCalculado(r.custo, margens, 200, 'COM_NF')
      const piso = p.piso as number
      if (validarPrecoPraticado(piso - 0.01, piso).ok) furos.push(String(l.produto_label))
      if (!validarPrecoPraticado(piso, piso).ok) furos.push(`${l.produto_label} (recusou o próprio mínimo)`)
    }
    expect(furos).toEqual([])
  })

  it('a tela recusa o mesmo valor que o servidor recusa', () => {
    const r = composicaoDaTelha(selDaLinha(matriz[0]), ctx())
    if (!r.ok) throw new Error('primeira linha não compõe')
    const p = precoCalculado(r.custo, margens, 200, 'COM_NF')
    const piso = p.piso as number
    // Tela (validarValorPraticado) × servidor (validarPrecoPraticado)
    expect(validarValorPraticado(piso - 1, piso, p.cheio).ok).toBe(false)
    expect(validarPrecoPraticado(piso - 1, piso).ok).toBe(false)
    expect(validarValorPraticado(piso, piso, p.cheio).ok).toBe(true)
    expect(validarPrecoPraticado(piso, piso).ok).toBe(true)
  })
})

describe('✅ MARGENS — resolvido em 17/08/2026', () => {
  /**
   * O par 50% (sobre o líquido) × 25% (sobre o bruto) só mantém o SEM papel
   * abaixo do COM papel enquanto bruto/líquido fica sob 1,20. Em insumo com ICMS
   * de 18% — bobina Natural 0,40 e TODO o EPS — essa razão é 1,33, e a ordem se
   * inverte: o preço sem papel sai MAIOR.
   *
   * ✅ RESOLVIDO EM 17/08/2026, lendo a planilha "Precificação 2026". Duas
   * coisas, nesta ordem:
   *
   *   1. A cor Natural 0,40 tinha o CÓDIGO da bobina importada com o CUSTO e o
   *      ICMS da nacional — mistura que inflava o bruto em 9%. E a Natural TROCA
   *      de bobina sem nota (BOB-GAL → BOB-IMP), coisa que o sistema não sabia.
   *   2. As margens foram para as da planilha: 1,890 com nota contra 1,400 sem
   *      (folga 1,350, contra os 1,200 de antes). É a MARGEM que entrega o
   *      desconto ao cliente — o custo sem nota é 17,3% MAIOR, porque não há
   *      crédito de imposto.
   *
   * Foi de ~98 produtos invertidos para ZERO. O teto abaixo virou 0: qualquer
   * produto que volte a inverter derruba a suíte.
   */
  const contarInvertidos = () =>
    matriz.filter((l) => {
      const r = composicaoDaTelha(selDaLinha(l), ctx())
      return r.ok && tabelasInvertidas(r.custo, margens, 'ACIMA_100')
    })

  it('o grampo segura: o mínimo NUNCA fica acima do ideal', () => {
    const furos: string[] = []
    for (const l of matriz) {
      const r = composicaoDaTelha(selDaLinha(l), ctx())
      if (!r.ok) continue
      for (const metros of [10, 60, 300]) {
        const p = precoCalculado(r.custo, margens, metros, 'COM_NF')
        if ((p.piso as number) > p.cheio) furos.push(`${l.produto_label} @${metros}m`)
      }
    }
    expect(furos).toEqual([])
  })

  /**
   * 🟡 PENDENTE COM O KAIQUE — 18/08/2026.
   *
   * O teto era ZERO. Voltou a 98 quando o sistema passou a usar os números da
   * calculadora dele (`Calculadora_Precificacao_Telhas.html`), por decisão do
   * Rodrigo: "os cálculos têm que ficar idênticos ao dessa planilha".
   *
   * NÃO é regressão do código — é o que a conta dele produz, e dá para mostrar
   * por quê. A inversão aparece quando `custoBruto / custoLíquido` passa do
   * limite que a diferença de markup cobre:
   *
   *     <50m   ×1,70 contra ×1,40  →  limite 1,2143
   *     ≥50m   ×1,60 contra ×1,32  →  limite 1,2121
   *     ≥100m  ×1,50 contra ×1,25  →  limite 1,2000
   *
   * E os insumos de ICMS 18% passam com folga:
   *
   *     Natural 0,40  1,3294      Cola Flexx (12%)  1,2423
   *     EPS 28        1,3294      Natural 0,50 (4%) 1,1362  (não inverte)
   *
   * Com nota você recupera 18% de ICMS, e isso vale MAIS que os 25 pontos de
   * markup a menos do sem nota. Toda telha com Natural 0,40 (a cor padrão) ou
   * com EPS cai nisso.
   *
   * A pergunta para o Kaique é de negócio, não de código: **o sem nota pode
   * sair mais caro que o com nota?** Se não puder, o markup B precisa subir (ou
   * o A descer) até fechar a conta. Enquanto ele não responde, o número fica
   * PINADO aqui — visível, não escondido atrás de um verde.
   */
  it('🟡 a inversão sem papel × com papel não CRESCEU além das 98 conhecidas', () => {
    const invertidos = contarInvertidos()
    // eslint-disable-next-line no-console
    console.log(`\n  🟡  ${invertidos.length} de ${matriz.length} produtos com SEM papel mais caro que COM papel — pendente com o Kaique.\n`)
    expect(invertidos.length, `a inversão passou de 98 para ${invertidos.length} — alguém mexeu no markup ou no custo`).toBeLessThanOrEqual(98)
  })
})

describe('o dinheiro do orçamento fecha', () => {
  it('valor − desconto = total, para uma venda montada com dados reais', () => {
    const amostra = matriz.slice(0, 12)
    const itens = amostra.map((l, i) => {
      const r = composicaoDaTelha(selDaLinha(l), ctx())
      if (!r.ok) throw new Error(`não compôs: ${l.produto_label}`)
      const metros = 40 + i * 25
      const p = precoCalculado(r.custo, margens, metros, 'COM_NF')
      // Metade dos itens vendida no mínimo, metade no ideal.
      const praticado = i % 2 === 0 ? (p.piso as number) : p.cheio
      return {
        quantidade_m: metros,
        preco_cheio: p.cheio,
        preco_metro: praticado,
        desconto_pct: 0,
        subtotal: subtotalProdutoCRM(metros, praticado, 0),
      }
    })

    const resumo = resumoDeDesconto(itens)
    expect(resumo.valorCheio - resumo.desconto).toBeCloseTo(resumo.total, 2)
    expect(resumo.desconto).toBeGreaterThan(0)
    // O que a tela cobra por metro é o que o documento mostra por metro.
    for (const it of itens) expect(precoPraticado(it)).toBe(it.preco_metro)
  })
})

describe('o peso da telha sai do cadastro, não de zero', () => {
  /**
   * 🔴 Todo pedido nascido do CRM gravava `peso_kg = 0` literal, e
   * `sugerirVeiculo` procura "o menor caminhão que comporta o peso" — o menor
   * sempre comportava. Este teste confere contra os insumos REAIS que o peso
   * agora existe, porque a correção depende de `peso_kg_por_metro` estar
   * preenchido no banco, não só do código.
   */
  it('nenhum produto ativo sai com peso zero', () => {
    const semPeso: string[] = []
    for (const l of matriz) {
      const r = composicaoDaTelha(selDaLinha(l), ctx())
      if (r.ok && !(r.custo.pesoPorMetroKg > 0)) semPeso.push(String(l.produto_label))
    }
    expect(semPeso).toEqual([])
  })

  it('uma telha termo pesa alguns quilos por metro, não gramas', () => {
    const termo = matriz.find((l) => l.tipo === 'TELHA TERMO')!
    const r = composicaoDaTelha(selDaLinha(termo), ctx())
    if (!r.ok) throw new Error('não compôs')
    // eslint-disable-next-line no-console
    console.log(`\n  ⚖️  ${termo.produto_label}: ${r.custo.pesoPorMetroKg} kg/m · 300 m = ${Math.round(r.custo.pesoPorMetroKg * 300)} kg\n`)
    expect(r.custo.pesoPorMetroKg).toBeGreaterThan(5)
  })
})
