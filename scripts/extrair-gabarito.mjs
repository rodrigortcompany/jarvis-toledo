#!/usr/bin/env node
/**
 * Extrai o gabarito de preços da planilha "Precificação 2026" (aba ITENS) e
 * grava `qa/gabarito-planilha.json`.
 *
 * Por que existe: o Rodrigo quer provar que o preço que o Toledo OS calcula é
 * o mesmo da planilha. Este script produz o GABARITO (os números da
 * planilha) — uma task futura compara o sistema contra ele.
 *
 * ⚠️ A aba ITENS tem TRÊS colunas chamadas "Multiplicador". Lemos por
 * POSIÇÃO, nunca por nome de cabeçalho:
 *
 *  0 Tipo · 1 Modelo/Maquina · 2 Espessura_mm · 3 Cor_Interna · 4 Cor_Externa
 *  5 Produto
 *  6 Custo sem imposto   7 Multiplicador   8 Preço NF +100   9 Preço NF +50   10 Preço NF -50
 *  11 Custo bruto        12 Multiplicador  13 Preço +100     14 Preço +50m    15 Preço -50m
 *  16 Multiplicador       17 Preço Revenda   (fora do escopo deste gabarito)
 *
 * Nem toda linha tem par "sem NF": as linhas TELHA TERMOPIR não existem na
 * aba `PRECIFICACAO_METRO sem NF`, então o VLOOKUP da planilha dá #N/A e as
 * colunas 11–15 ficam sem valor. Tratamos isso como "sem par" — nunca
 * estimamos um valor que a planilha não calculou.
 */

import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { writeFileSync } from 'node:fs'
import ExcelJS from 'exceljs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const RAIZ = path.resolve(__dirname, '..')

const ARQUIVO_XLSX = path.join(
  RAIZ,
  '.superpowers/sdd/2026-08-17-conferencia-precos-planilha/planilha-referencia.xlsx',
)
const ARQUIVO_SAIDA = path.join(RAIZ, 'qa/gabarito-planilha.json')
const ABA = 'ITENS'

// Índices de coluna (1-based, como o ExcelJS usa em getCell).
const COL = {
  tipo: 1,
  maquina: 2,
  espessura_mm: 3,
  cor_interna: 4,
  cor_externa: 5,
  produto: 6,
  custo_com_nf: 7,
  mult_com_nf: 8,
  preco_com_nf_mais_100m: 9,
  preco_com_nf_50_100m: 10,
  preco_com_nf_ate_50m: 11,
  custo_sem_nf: 12,
  mult_sem_nf: 13,
  preco_sem_nf_mais_100m: 14,
  preco_sem_nf_50_100m: 15,
  preco_sem_nf_ate_50m: 16,
}

const TOLERANCIA = 1e-6

/** Extrai o valor "puro" de uma célula do ExcelJS: número, texto, ou o
 * `result` cacheado de uma fórmula. Fórmulas cujo cache não tem `result`
 * (VLOOKUP que deu #N/A, por exemplo) viram `null` — nunca um valor
 * inventado. */
function valorCelula(cell) {
  const v = cell.value
  if (v === null || v === undefined) return null
  if (typeof v === 'object') {
    if (typeof v.result === 'number') return v.result
    if (typeof v.result === 'string') return v.result
    // fórmula sem resultado cacheado (ex.: erro #N/A propagado) — sem par.
    return null
  }
  return v
}

function numeroOuNull(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

function textoOuNull(v) {
  if (v === null || v === undefined) return null
  const s = String(v).trim()
  return s === '' ? null : s
}

async function main() {
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.readFile(ARQUIVO_XLSX)

  const planilha = workbook.getWorksheet(ABA)
  if (!planilha) {
    throw new Error(`Aba "${ABA}" não encontrada em ${ARQUIVO_XLSX}`)
  }

  const itens = []

  for (let linha = 2; linha <= planilha.rowCount; linha++) {
    const row = planilha.getRow(linha)
    const tipo = textoOuNull(valorCelula(row.getCell(COL.tipo)))
    if (!tipo) continue // fim dos dados / linha em branco

    const custoComNf = numeroOuNull(valorCelula(row.getCell(COL.custo_com_nf)))
    const multComNf = numeroOuNull(valorCelula(row.getCell(COL.mult_com_nf)))
    const precoComNf100 = numeroOuNull(valorCelula(row.getCell(COL.preco_com_nf_mais_100m)))
    const precoComNf50a100 = numeroOuNull(valorCelula(row.getCell(COL.preco_com_nf_50_100m)))
    const precoComNfAte50 = numeroOuNull(valorCelula(row.getCell(COL.preco_com_nf_ate_50m)))

    const custoSemNf = numeroOuNull(valorCelula(row.getCell(COL.custo_sem_nf)))
    const multSemNf = numeroOuNull(valorCelula(row.getCell(COL.mult_sem_nf)))
    const precoSemNf100 = numeroOuNull(valorCelula(row.getCell(COL.preco_sem_nf_mais_100m)))
    const precoSemNf50a100 = numeroOuNull(valorCelula(row.getCell(COL.preco_sem_nf_50_100m)))
    const precoSemNfAte50 = numeroOuNull(valorCelula(row.getCell(COL.preco_sem_nf_ate_50m)))

    // "sem par" é tudo-ou-nada: ou a planilha resolveu o VLOOKUP e populou as
    // 5 colunas sem NF, ou não resolveu e ficaram todas vazias. Guardamos os
    // dois estados sem inventar um valor no meio do caminho.
    const temParSemNf = custoSemNf !== null

    itens.push({
      linha_planilha: linha,
      produto: textoOuNull(valorCelula(row.getCell(COL.produto))),
      tipo,
      maquina: textoOuNull(valorCelula(row.getCell(COL.maquina))),
      espessura_mm: numeroOuNull(valorCelula(row.getCell(COL.espessura_mm))),
      cor_interna: textoOuNull(valorCelula(row.getCell(COL.cor_interna))),
      cor_externa: textoOuNull(valorCelula(row.getCell(COL.cor_externa))),

      custo_com_nf: custoComNf,
      mult_com_nf: multComNf,
      preco_com_nf_mais_100m: precoComNf100,
      preco_com_nf_50_100m: precoComNf50a100,
      preco_com_nf_ate_50m: precoComNfAte50,

      tem_par_sem_nf: temParSemNf,
      custo_sem_nf: custoSemNf,
      mult_sem_nf: multSemNf,
      preco_sem_nf_mais_100m: precoSemNf100,
      preco_sem_nf_50_100m: precoSemNf50a100,
      preco_sem_nf_ate_50m: precoSemNfAte50,
    })
  }

  const sanidade = checarSanidade(itens)

  const gabarito = {
    gerado_em: new Date().toISOString(),
    fonte: path.relative(RAIZ, ARQUIVO_XLSX),
    aba: ABA,
    script: 'scripts/extrair-gabarito.mjs',
    total_itens: itens.length,
    itens_com_par_sem_nf: itens.filter((i) => i.tem_par_sem_nf).length,
    itens_sem_par_sem_nf: itens.filter((i) => !i.tem_par_sem_nf).length,
    sanidade,
    itens,
  }

  writeFileSync(ARQUIVO_SAIDA, JSON.stringify(gabarito, null, 2) + '\n', 'utf8')

  relatar(gabarito)
}

/**
 * Step 3 do brief: todo item precisa ter os 6 preços (3 com NF + 3 sem NF);
 * o preço de 50–100 m é 1,15x o de 100 m; o de até 50 m é 1,30x — nas duas
 * tabelas. Reporta quantos itens falham cada regra, por linha da planilha.
 *
 * Sabemos de antemão (achado confirmado célula a célula) que 84 linhas —
 * todas TELHA TERMOPIR — não têm par sem NF. A regra "tem os 6 preços"
 * portanto DEVE falhar para essas 84 e só essas; qualquer divergência desse
 * número é sinal de erro na extração, não da planilha.
 */
function checarSanidade(itens) {
  const falhasSeisPrecos = []
  const falhas115ComNf = []
  const falhas130ComNf = []
  const falhas115SemNf = []
  const falhas130SemNf = []

  const foraDaTolerancia = (a, b) => Math.abs(a - b) > TOLERANCIA

  for (const item of itens) {
    const temSeisPrecos =
      item.preco_com_nf_mais_100m !== null &&
      item.preco_com_nf_50_100m !== null &&
      item.preco_com_nf_ate_50m !== null &&
      item.preco_sem_nf_mais_100m !== null &&
      item.preco_sem_nf_50_100m !== null &&
      item.preco_sem_nf_ate_50m !== null

    if (!temSeisPrecos) {
      falhasSeisPrecos.push({ linha_planilha: item.linha_planilha, produto: item.produto, tem_par_sem_nf: item.tem_par_sem_nf })
    }

    if (item.preco_com_nf_mais_100m !== null && item.preco_com_nf_50_100m !== null) {
      const esperado = item.preco_com_nf_mais_100m * 1.15
      if (foraDaTolerancia(item.preco_com_nf_50_100m, esperado)) {
        falhas115ComNf.push({ linha_planilha: item.linha_planilha, produto: item.produto, esperado, obtido: item.preco_com_nf_50_100m })
      }
    }
    if (item.preco_com_nf_mais_100m !== null && item.preco_com_nf_ate_50m !== null) {
      const esperado = item.preco_com_nf_mais_100m * 1.3
      if (foraDaTolerancia(item.preco_com_nf_ate_50m, esperado)) {
        falhas130ComNf.push({ linha_planilha: item.linha_planilha, produto: item.produto, esperado, obtido: item.preco_com_nf_ate_50m })
      }
    }
    if (item.preco_sem_nf_mais_100m !== null && item.preco_sem_nf_50_100m !== null) {
      const esperado = item.preco_sem_nf_mais_100m * 1.15
      if (foraDaTolerancia(item.preco_sem_nf_50_100m, esperado)) {
        falhas115SemNf.push({ linha_planilha: item.linha_planilha, produto: item.produto, esperado, obtido: item.preco_sem_nf_50_100m })
      }
    }
    if (item.preco_sem_nf_mais_100m !== null && item.preco_sem_nf_ate_50m !== null) {
      const esperado = item.preco_sem_nf_mais_100m * 1.3
      if (foraDaTolerancia(item.preco_sem_nf_ate_50m, esperado)) {
        falhas130SemNf.push({ linha_planilha: item.linha_planilha, produto: item.produto, esperado, obtido: item.preco_sem_nf_ate_50m })
      }
    }
  }

  return {
    tolerancia_absoluta: TOLERANCIA,
    tem_os_6_precos: { falhas: falhasSeisPrecos.length, linhas: falhasSeisPrecos },
    faixa_50_100_e_115x_com_nf: { falhas: falhas115ComNf.length, linhas: falhas115ComNf },
    faixa_ate_50_e_130x_com_nf: { falhas: falhas130ComNf.length, linhas: falhas130ComNf },
    faixa_50_100_e_115x_sem_nf: { falhas: falhas115SemNf.length, linhas: falhas115SemNf },
    faixa_ate_50_e_130x_sem_nf: { falhas: falhas130SemNf.length, linhas: falhas130SemNf },
  }
}

function relatar(gabarito) {
  const { sanidade } = gabarito
  console.log(`Gabarito extraído: ${gabarito.total_itens} itens (${gabarito.itens_com_par_sem_nf} com par sem NF, ${gabarito.itens_sem_par_sem_nf} sem par).`)
  console.log(`Escrito em ${path.relative(RAIZ, ARQUIVO_SAIDA)}`)
  console.log('')
  console.log('Sanidade:')
  console.log(`  tem os 6 preços .................. ${sanidade.tem_os_6_precos.falhas} falha(s)`)
  console.log(`  50–100m = 1,15x de 100m (com NF) .. ${sanidade.faixa_50_100_e_115x_com_nf.falhas} falha(s)`)
  console.log(`  até 50m = 1,30x de 100m (com NF) .. ${sanidade.faixa_ate_50_e_130x_com_nf.falhas} falha(s)`)
  console.log(`  50–100m = 1,15x de 100m (sem NF) .. ${sanidade.faixa_50_100_e_115x_sem_nf.falhas} falha(s)`)
  console.log(`  até 50m = 1,30x de 100m (sem NF) .. ${sanidade.faixa_ate_50_e_130x_sem_nf.falhas} falha(s)`)

  if (sanidade.tem_os_6_precos.falhas !== 84) {
    console.warn('')
    console.warn(
      `⚠️  Esperava exatamente 84 itens sem os 6 preços (as linhas TELHA TERMOPIR, conhecidas de antemão). Encontrei ${sanidade.tem_os_6_precos.falhas}. Investigar antes de confiar no gabarito.`,
    )
  }
  const naoTermopir = sanidade.tem_os_6_precos.linhas.filter((l) => !l.produto?.includes('TERMOPIR'))
  if (naoTermopir.length > 0) {
    console.warn('')
    console.warn(`⚠️  ${naoTermopir.length} item(ns) sem os 6 preços que NÃO são TELHA TERMOPIR:`)
    for (const l of naoTermopir) console.warn(`   linha ${l.linha_planilha}: ${l.produto}`)
  }
}

main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
