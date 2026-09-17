/**
 * A CONTA DO SISTEMA REPRODUZ A PLANILHA DOS VENDEDORES?
 *
 * Rodrigo, 17/09/2026, com o print de um orçamento em que trocar C/ Papel ↔
 * S/ Papel não mudava o preço: "analise essa planilha… tem que ficar igual ela"
 * e, logo depois: "Não preciso ficar igual a planilha. Mandei a planilha pra ver
 * se estava batendo… Os multiplicadores precisam ficar iguais da planilha pra
 * bater os valores SIM! Mas a configuração dos valores é dentro do sistema."
 *
 * ─── O QUE ESTE ARQUIVO TRAVA, E O QUE ELE SÓ INFORMA ───────────────────────
 *
 * TRAVA (falha o teste): o MOTOR. Dado o custo do cadastro e os multiplicadores
 * da planilha, o preço que sai tem que ser o da planilha, produto a produto.
 * É o que prova que custo, faixa e markup estão sendo aplicados como a casa faz.
 *
 * INFORMA (imprime, não falha): se a configuração de HOJE — Cadastros › Margens,
 * que é de quem vende — ainda está nos multiplicadores da planilha. Mudar margem
 * é decisão do Kaique, e teste não manda em preço.
 *
 * ─── A REGRA MEDIDA NA PLANILHA (conferida duas vezes em 17/09/2026) ────────
 *
 *   COM NOTA = custo LÍQUIDO × 1,65 (+100 m) · 1,8975 (+50 m) · 2,145 (−50 m)
 *   SEM NOTA = custo BRUTO   × 1,30 (+100 m) · 1,495  (+50 m) · 1,69  (−50 m)
 *   REVENDA  = custo BRUTO   × 1,25, sem escada de faixa
 *
 * A 1ª conferência foi pelo custo do sistema (357 das 358 linhas batem); a 2ª
 * refez os preços a partir das células de custo da própria planilha, sem o
 * sistema no meio (35 de 35 preços exatos).
 *
 * Lê o cadastro de PRODUÇÃO, só leitura, nenhuma escrita.
 *
 * ⚠️ DUAS LINHAS FICAM DE FORA: nos "TM100/952 – Natural 0,50" a planilha parte
 * de outro custo (parece a bobina importada: ~8% acima no sem nota, 2,75% no com
 * nota). Enquanto o Kaique não disser qual vale, comparar ali seria acusar o
 * sistema por um dado que não é dele.
 */

import { describe, it, expect, beforeAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { composicaoDaTelha, chaveDaEspessuraNominal } from '@/domain/composicao-telha'
import { margensDoTipo, precoCalculado, type Margens } from '@/domain/margem'
import type { CatalogoInsumos } from '@/lib/precificacao-insumos'

const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split('\n').filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
)
process.env.NEXT_PUBLIC_SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL
process.env.SUPABASE_SERVICE_ROLE_KEY = env.SUPABASE_SERVICE_ROLE_KEY

interface LinhaDoGabarito {
  tipo: string
  maquina: string
  espessura_mm: number | null
  cor_interna: string | null
  cor_externa: string | null
  produto: string
  nf: (number | null)[]
  sem_nf: (number | null)[]
  revenda: number | null
}

const gabarito = JSON.parse(readFileSync(new URL('./gabarito-vendedores-17-09-26.json', import.meta.url), 'utf8')) as {
  planilha: string
  linhas: LinhaDoGabarito[]
}

/** Os multiplicadores da planilha, escritos como markup por faixa. */
const DA_PLANILHA = {
  com_papel: { ACIMA_100: 65, ACIMA_50: 89.75, ABAIXO_50: 114.5 },
  sem_papel: { ACIMA_100: 30, ACIMA_50: 49.5, ABAIXO_50: 69 },
  revenda: { ACIMA_100: 25, ACIMA_50: 25, ABAIXO_50: 25 },
} as const

/** Metragem que cai em cada faixa, na ordem das colunas da planilha. */
const METROS_DA_FAIXA = [300, 57.2, 10]
/** O custo da planilha diverge do cadastro nestes — ver o cabeçalho. */
const FORA = (p: string) => p.includes('TM100/952') && p.includes('0,50')

const cent = (n: number) => Math.round(n * 100) / 100

let cat: CatalogoInsumos

beforeAll(async () => {
  const { carregarCatalogo } = await import('@/lib/precificacao-insumos')
  cat = await carregarCatalogo()
  expect(cat.origem, 'a precificação por insumos precisa estar ligada').toBe('INSUMOS')
})

function precosCom(l: LinhaDoGabarito, margens: Margens) {
  const r = composicaoDaTelha(
    {
      tipo: l.tipo,
      maquina: l.maquina,
      espessura: chaveDaEspessuraNominal(l.espessura_mm),
      cor_unica: l.cor_interna ?? l.cor_externa,
      cor_interna: l.cor_interna,
      cor_externa: l.cor_externa,
      pintura_superior: null,
      pintura_inferior: null,
    },
    { insumos: cat.insumos, pinturas: cat.pinturas, adicionalLimpeza: cat.margens.adicional_limpeza },
  )
  if (!r.ok) return null
  return METROS_DA_FAIXA.map((metros) => ({
    nf: precoCalculado(r.custo, margens, metros, 'COM_NF').cheio,
    sem: precoCalculado(r.custo, margens, metros, 'SEM_NF').cheio,
    rev: precoCalculado(r.custo, margens, metros, 'REVENDA').cheio,
  }))
}

const comOsDaPlanilha = (): Margens => ({ ...DA_PLANILHA, adicional_limpeza: cat.margens.adicional_limpeza })

describe('🔴 com os multiplicadores da planilha, o preço que sai É o da planilha', () => {
  it('as três faixas, com nota e sem nota, produto a produto', () => {
    const erros: string[] = []
    let comparados = 0
    let semComposicao = 0
    for (const l of gabarito.linhas) {
      if (FORA(l.produto)) continue
      const p = precosCom(l, comOsDaPlanilha())
      if (!p) { semComposicao++; continue }
      for (const [i, faixa] of ['+100 m', '+50 m', '-50 m'].entries()) {
        for (const [coluna, alvo, saiu] of [
          ['COM NOTA', l.nf[i], p[i].nf],
          ['SEM NOTA', l.sem_nf[i], p[i].sem],
        ] as const) {
          if (alvo == null) continue
          comparados++
          if (cent(alvo) !== saiu) erros.push(`${l.produto} · ${coluna} ${faixa}: planilha ${cent(alvo)} × sistema ${saiu}`)
        }
      }
    }
    console.log(`motor: ${comparados} preços comparados · sem composição no cadastro: ${semComposicao} · divergentes: ${erros.length}`)
    if (erros.length) console.log(erros.slice(0, 10).join('\n'))
    // Uma linha (TM100/952 Natural 0,60) não tem essa cor cadastrada; o resto tem que existir.
    expect(semComposicao, 'produtos da planilha sem composição no cadastro').toBeLessThanOrEqual(1)
    expect(comparados, 'a amostra precisa ser o catálogo, não um punhado').toBeGreaterThan(2000)
    expect(erros).toEqual([])
  })

  it('a REVENDA sai do custo bruto × 1,25 e não muda com a metragem', () => {
    const erros: string[] = []
    let comparados = 0
    for (const l of gabarito.linhas) {
      if (FORA(l.produto) || l.revenda == null) continue
      const p = precosCom(l, comOsDaPlanilha())
      if (!p) continue
      comparados++
      if (cent(l.revenda) !== p[0].rev) erros.push(`${l.produto}: planilha ${cent(l.revenda)} × sistema ${p[0].rev}`)
      expect(new Set(p.map((x) => x.rev)).size, `${l.produto}: revenda mudou de faixa`).toBe(1)
    }
    console.log(`revenda: ${comparados} produtos comparados · divergentes: ${erros.length}`)
    if (erros.length) console.log(erros.slice(0, 5).join('\n'))
    expect(erros).toEqual([])
  })

  it('🔴 as duas tabelas nunca caem no MESMO preço — foi o defeito de 17/09', () => {
    // Havia um teto que rebaixava o sem papel até o com papel: em 18 produtos os
    // dois preços viravam o mesmo número e o botão C/ Papel × S/ Papel parecia
    // morto na tela da vendedora.
    const iguais: string[] = []
    for (const l of gabarito.linhas) {
      const p = precosCom(l, comOsDaPlanilha())
      if (p && p[1].nf === p[1].sem) iguais.push(l.produto)
    }
    console.log(`produtos com as duas tabelas no mesmo preço: ${iguais.length}`)
    expect(iguais).toEqual([])
  })
})

describe('a configuração de hoje (Cadastros › Margens)', () => {
  it('INFORMA se os markups ainda são os da planilha — quem manda neles é o Kaique', () => {
    const linhas: string[] = []
    let foraDaPlanilha = 0
    for (const tabela of ['com_papel', 'sem_papel', 'revenda'] as const) {
      for (const faixa of ['ACIMA_100', 'ACIMA_50', 'ABAIXO_50'] as const) {
        const daPlanilha = DA_PLANILHA[tabela][faixa]
        const config = margensDoTipo(cat.margens, cat.margensPorTipo, 'TELHA SIMPLES')[tabela]?.[faixa] ?? null
        const bate = config != null && Math.abs(config - daPlanilha) < 0.001
        if (!bate) foraDaPlanilha++
        linhas.push(`  ${tabela} ${faixa}: planilha ${daPlanilha}% · cadastro ${config ?? 'não configurado'}${bate ? '' : '  ← diferente'}`)
      }
    }
    console.log(`markups do cadastro × planilha (${foraDaPlanilha} diferentes):\n${linhas.join('\n')}`)
    // Não falha: margem é decisão de quem vende, não do teste.
    expect(true).toBe(true)
  })
})
