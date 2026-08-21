import { describe, it, expect, vi } from 'vitest'

// `precificacao-insumos.ts` importa `@/lib/data` só por causa de
// `carregarCatalogo` (que ESTE teste não chama — não há banco aqui, tudo é
// `CatalogoInsumos` construído à mão). Mas o import vive no topo do arquivo, e
// `@/lib/data` importa `server-only`, que só existe dentro do bundler do
// Next.js — o Vitest não resolve. Mockar o módulo evita puxar essa dependência
// pra suíte; se `precoPorInsumos` algum dia passar a chamar `db()`, é este
// mock que quebra o teste, deixando claro que a função deixou de ser pura.
vi.mock('@/lib/data', () => ({
  db: () => {
    throw new Error('precoPorInsumos não deveria tocar o banco — é função pura sobre o CatalogoInsumos recebido')
  },
}))

import { arredondar } from '@/domain/custo-insumo'
import { composicaoDaTelha, type InsumoCadastrado } from '@/domain/composicao-telha'
import { MARGENS_DA_CALCULADORA } from '@/domain/margem'
import { precoPorInsumos, type CatalogoInsumos } from './precificacao-insumos'

// Mesmo fixture de `domain/composicao-telha.test.ts` (calculadora do Kaique,
// 07/08/2026) — não inventar números novos para um teste de custo.
const INSUMOS: InsumoCadastrado[] = [
  {
    grupo: 'BOBINA', nome: 'Natural 0,40', chave: 'Natural 0,40', codigo: 'BOB-Natural 0,40', natural: true,
    custo_bruto: 8.1, icms_pct: 18, ipi_pct: 3.25, pis_cofins_pct: 9.25, frete: 0, unidade: 'kg', peso_kg_por_metro: 3.65,
  },
]

const CAT_INSUMOS: CatalogoInsumos = {
  insumos: INSUMOS,
  pinturas: [],
  margens: MARGENS_DA_CALCULADORA,
  margensPorTipo: {},
  origem: 'INSUMOS',
  coresBobina: [],
}

const SEL = { tipo_telha: 'TELHA SIMPLES', maquina: 'TM25/1020', cor_interna: 'Natural 0,40', cor_externa: null }

describe('🔴 o custo sai de precoPorInsumos, e só de lá', () => {
  it('caminho dos insumos: devolve custoLiquido/custoBruto — o mesmo total que composicaoDaTelha calculou', () => {
    // Não recalcular: `precoPorInsumos` tem que devolver o MESMO número que a
    // composição já produziu para formar o preço, não uma segunda conta.
    const composicao = composicaoDaTelha(
      { tipo: 'TELHA SIMPLES', maquina: 'TM25/1020', cor_unica: 'Natural 0,40' },
      { insumos: INSUMOS, pinturas: [], adicionalLimpeza: 12 },
    )
    if (!composicao.ok) throw new Error('composição de referência deveria fechar')

    const r = precoPorInsumos(SEL, 150, 'COM_NF', CAT_INSUMOS)
    expect(r).not.toBeNull()
    expect(arredondar(r!.custoLiquido)).toBe(arredondar(composicao.custo.totalLiquido))
    expect(arredondar(r!.custoBruto)).toBe(arredondar(composicao.custo.totalBruto))
    // O preço é ideal maior que o custo — senão a venda é abaixo do custo.
    expect(r!.cheio).toBeGreaterThan(r!.custoLiquido)
  })

  it('caminho da matriz: catálogo não é INSUMOS — precoPorInsumos devolve null, e é ESSE null que faz precoVigenteDoItem cair na matriz sem custo', () => {
    // `precoVigenteDoItem` (crm/actions.ts) só grava `custo: null` quando este
    // retorno é null — é o sinal que separa os dois caminhos. Provar aqui que a
    // origem MATRIZ nunca produz um custoLiquido/custoBruto por engano.
    const catMatriz: CatalogoInsumos = { ...CAT_INSUMOS, origem: 'MATRIZ' }
    const r = precoPorInsumos(SEL, 150, 'COM_NF', catMatriz)
    expect(r).toBeNull()
  })

  it('composição que não fecha (insumo faltando) também devolve null — nunca soma pela metade', () => {
    const catSemInsumo: CatalogoInsumos = { ...CAT_INSUMOS, insumos: [] }
    const r = precoPorInsumos(SEL, 150, 'COM_NF', catSemInsumo)
    expect(r).toBeNull()
  })
})
