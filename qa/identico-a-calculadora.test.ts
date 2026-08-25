// O SISTEMA TEM QUE DAR O MESMO NÚMERO DA CALCULADORA DO KAIQUE.
//
// Decisão do Rodrigo, 18/08/2026: "os cálculos têm que ficar idênticos ao dessa
// planilha, puxando somente o insumo e mais a margem, e daí cada telha tem sua
// soma — por exemplo a termoacústica vai ter duas faces de telha simples
// galvalume mais isopor mais cola, mais a margem".
//
// ── COMO ESTE TESTE FUNCIONA ────────────────────────────────────────────────
//
// Aqui embaixo está a lógica do HTML PORTADA À MÃO, e só ela: as fórmulas e a
// composição, copiadas de `Calculadora_Precificacao_Telhas.html`. Os NÚMEROS
// (custo de insumo, markup) vêm do BANCO, não daqui.
//
// Isso é de propósito. Se eu copiasse os números também, o teste viraria um
// espelho: comparar a cópia com a cópia e passar sempre. Do jeito que está, ele
// pergunta "com os insumos que o sistema tem HOJE, a conta dá o mesmo?" — e um
// reajuste de bobina feito na tela continua verde, enquanto uma mudança na
// LÓGICA fica vermelha na hora.
//
// ⚠️ Se o Kaique mandar uma calculadora nova, é ESTE arquivo que se atualiza
// primeiro. Ele é o contrato.

import { describe, it, expect, beforeAll } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  chaveDaEspessuraNominal,
  chaveIsolanteEfetiva,
  composicaoDaTelha,
  opcoesDaVenda,
  TIPOS_TELHA,
  type InsumoCadastrado,
} from '@/domain/composicao-telha'
import { extratoDoPreco, margensDoTipo } from '@/domain/margem'
import { carregarCatalogo, maquinasAtivas } from '@/lib/precificacao-insumos'

const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split('\n').filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)

// `carregarCatalogo` monta o cliente Supabase a partir de `process.env`, como em
// produção. Sem isto ele sobe com a URL vazia e quebra antes do primeiro teste.
for (const [k, v] of Object.entries(env)) process.env[k] ||= v

// ─── A LÓGICA DO HTML, PORTADA ──────────────────────────────────────────────

/** `derived()` do HTML, linha por linha. */
function derived(m: { bruto: number; icms: number; ipi: number; pis: number; frete: number; peso: number | null; unidade: 'kg' | 'pc' }) {
  const custoLiquido = m.bruto * (1 - m.icms / 100) * (1 - m.pis / 100) + m.bruto * (m.ipi / 100)
  const custoLiquidoFrete = custoLiquido + m.frete
  if (m.unidade === 'kg') {
    const peso = m.peso ?? 0
    return { custoPorM: peso * custoLiquidoFrete, custoBruto: (m.bruto + m.bruto * (m.ipi / 100) + m.frete) * peso }
  }
  return { custoPorM: custoLiquido, custoBruto: m.bruto + m.bruto * (m.ipi / 100) + m.frete }
}

/**
 * `custoNaModalidade` do HTML, agora SEM divergência nenhuma.
 *
 * O HTML faz `regimeKey === 'a' ? d.custoPorM : d.custoBruto` (linha 703):
 * custo líquido no faturado, custo BRUTO no não faturado. É o que o sistema
 * passou a fazer também.
 *
 * 🔴 AQUI MOROU A ÚNICA DIVERGÊNCIA, E ELA ERA MINHA. Entre 17 e 18/08 eu fiz as
 * duas modalidades saírem do líquido, para tapar o sintoma de que o SEM NOTA
 * saía mais caro que o com nota em 98 de 371 produtos. O sintoma é real, mas a
 * causa é a MARGEM (1,25 × 1,33 > 1,50), não a base — e apagar a base destruía a
 * diferença de imposto, que existe de verdade: compra sem nota não gera crédito.
 *
 * Rodrigo desfez em 25/08: "sem nota fiscal tem que puxar do valor bruto".
 *
 * A partir daqui o sistema é IDÊNTICO à calculadora, sem asterisco. Se algum dia
 * voltar a divergir de propósito, é esta função que documenta o porquê.
 */
const naModalidade = (m: Parameters<typeof derived>[0], regime: 'A' | 'B') =>
  regime === 'A' ? derived(m).custoPorM : derived(m).custoBruto

/** `faixaAtual()` do HTML. */
const faixaHtml = (metros: number) => (metros >= 100 ? 't100' : metros >= 50 ? 't50' : 't0')

// ─── OS INSUMOS SAEM DO BANCO ───────────────────────────────────────────────

type Insumo = Parameters<typeof derived>[0]
let BOBINAS: Record<string, Insumo> = {}
let ISOLANTES: Record<string, Insumo> = {}
let COLA: Insumo
let MARKUP: { A: Record<string, number>; B: Record<string, number> }
let PINTURAS: Record<string, number> = {}
let LIMPEZA = 0

// O lado do SISTEMA vem do MESMO carregador que a tela usa em produção. Montar
// os insumos à mão aqui testaria a minha montagem, não a do sistema.
let INSUMOS_SISTEMA: InsumoCadastrado[] = []
let MARGEM_PADRAO: Parameters<typeof margensDoTipo>[0]
let MARGENS_POR_TIPO: Parameters<typeof margensDoTipo>[1]
let PINTURAS_SISTEMA: { nome: string; valor: number }[] = []
let MAQUINAS: string[] = []

const buscar = async (rota: string) => {
  const r = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/${rota}`, {
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
  })
  return (await r.json()) as Record<string, number | string | null>[]
}
const n = (v: unknown) => Number(v ?? 0)

beforeAll(async () => {
  // ⚠️ OS INSUMOS VÊM DO MESMO CARREGADOR QUE A TELA USA.
  //
  // A primeira versão deste teste lia `toledo_cores` e `toledo_materiais` na
  // mão. Errado por dois motivos: (1) eu recriava o mapeamento do sistema e
  // errei nele — peguei `peso_kg_por_unidade` onde a cola usa peso por metro, e
  // a Termoacústica saiu 19% fora; (2) mesmo acertando, eu estaria testando a
  // MINHA leitura do banco, não a do sistema.
  //
  // O que este teste precisa comparar é a LÓGICA: mesma matéria-prima entrando,
  // a conta do sistema tem que dar o mesmo número da conta do HTML.
  const cat = await carregarCatalogo()
  INSUMOS_SISTEMA = cat.insumos
  MARGEM_PADRAO = cat.margens
  MARGENS_POR_TIPO = cat.margensPorTipo

  const paraHtml = (i: InsumoCadastrado): Insumo => ({
    bruto: n(i.custo_bruto), icms: n(i.icms_pct), ipi: n(i.ipi_pct), pis: n(i.pis_cofins_pct),
    frete: n(i.frete), peso: n(i.peso_kg_por_metro), unidade: i.unidade === 'kg' ? 'kg' : 'pc',
  })
  for (const i of cat.insumos) {
    if (i.grupo === 'BOBINA') BOBINAS[i.nome] = paraHtml(i)
    else if (i.grupo === 'COLA') COLA = paraHtml(i)
    else if (String(i.grupo).startsWith('ISOLANTE')) ISOLANTES[`${i.grupo}|${i.chave}`] = paraHtml(i)
  }

  PINTURAS_SISTEMA = cat.pinturas
  for (const t of cat.pinturas) PINTURAS[t.nome] = n(t.valor)
  MAQUINAS = await maquinasAtivas()

  const [cfg] = await buscar('toledo_precificacao_config?select=*&id=eq.1')
  LIMPEZA = n(cfg.adicional_limpeza)
  MARKUP = {
    A: { t100: n(cfg.markup_com_papel_acima_100), t50: n(cfg.markup_com_papel_acima_50), t0: n(cfg.markup_com_papel_abaixo_50) },
    B: { t100: n(cfg.markup_sem_papel_acima_100), t50: n(cfg.markup_sem_papel_acima_50), t0: n(cfg.markup_sem_papel_abaixo_50) },
  }
})

/**
 * `calcularItens()` + `itensPintura()` + `precosPorFaixa()` do HTML, portados.
 *
 * A composição é a do HTML linha por linha: 1 ou 2 bobinas, mais EPS e cola
 * quando a telha isola, mais as tintas, mais a limpeza da Simples pintada dos
 * dois lados. A elegibilidade de pintura é a dele (`pinturaElegivelSuperior` /
 * `Inferior`): só sobre base Natural, e nem toda telha tem face de baixo.
 */
function precoHtml(
  tipoId: string,
  maquina: string,
  espessura: string | null,
  cores: { interna?: string; externa?: string; unica?: string },
  pintura: { superior?: string | null; inferior?: string | null },
  metros: number,
  regime: 'A' | 'B',
) {
  const tipo = TIPOS_TELHA.find((t) => t.id === tipoId)!
  let custo = 0

  if (tipo.faces === 1) custo += naModalidade(BOBINAS[cores.unica!], regime)
  else {
    custo += naModalidade(BOBINAS[cores.interna!], regime)
    custo += naModalidade(BOBINAS[cores.externa!], regime)
  }

  if (tipo.isolante) {
    const chave = chaveIsolanteEfetiva(tipo.isolante, espessura, maquina)
    custo += naModalidade(ISOLANTES[`${tipo.isolante}|${chave}`], regime)
    custo += naModalidade(COLA, regime)
  }

  // ── Pintura: `isNatural(cor)` no HTML é "começa com natural". ──────────────
  const ehNatural = (c?: string | null) => String(c ?? '').trim().toLowerCase().startsWith('natural')
  const elegivelSup =
    tipo.faces === 1 ? ehNatural(cores.unica) : ehNatural(cores.externa)
  const elegivelInf =
    tipoId === 'TELHA SIMPLES' ? ehNatural(cores.unica)
    : tipoId === 'TELHA TERMO' ? ehNatural(cores.interna)
    : false // Termoforro e Semitermo não têm face de baixo para pintar

  let pintouSup = false
  let pintouInf = false
  if (elegivelSup && pintura.superior && PINTURAS[pintura.superior]) { custo += PINTURAS[pintura.superior]; pintouSup = true }
  if (elegivelInf && pintura.inferior && PINTURAS[pintura.inferior]) { custo += PINTURAS[pintura.inferior]; pintouInf = true }

  // A limpeza do HTML olha o STATE (`state.pintura.superior && .inferior`), não
  // a elegibilidade — mas na Simples as duas faces são elegíveis juntas, então
  // dá no mesmo. Aqui uso o que EFETIVAMENTE pintou, que é o mesmo conjunto.
  if (tipoId === 'TELHA SIMPLES' && pintouSup && pintouInf) custo += LIMPEZA

  return custo * (1 + MARKUP[regime][faixaHtml(metros)] / 100)
}

// ─── A MATRIZ ───────────────────────────────────────────────────────────────
//
// 🔴 EXAUSTIVA, NÃO AMOSTRAL (19/08/2026).
//
// A primeira versão testava 1.296 casos e eu chamei isso de "a matriz inteira".
// Não era: ela fixava a MESMA cor nas duas faces e deixava a TM40/1100 de fora.
// O universo real é 6.240 — cobria 21%. Amostra apresentada como cobertura é o
// mesmo defeito de "a suíte está verde" apresentado como "os preços estão
// certos" (ver `feedback_teste_que_mede_nao_barra`).
//
// Agora as opções saem de `opcoesDaVenda`, que é a MESMA função que monta a
// tela: o que a vendedora consegue escolher é exatamente o que entra aqui. As
// duas faces variam INDEPENDENTES — telha branca por fora e natural por dentro
// é o caso mais vendido, e era o que faltava.

const METRAGENS = [10, 60, 300] // uma de cada faixa: <50 · 50–100 · >100
const TABELAS = [['A', 'COM_NF'], ['B', 'SEM_NF']] as const

/** Todas as seleções válidas de produto, sem pintura. */
function todosOsProdutos() {
  const combos: { tipo: string; maquina: string; esp: string | null; interna: string | null; externa: string | null; unica: string | null }[] = []
  for (const tipo of TIPOS_TELHA) {
    const o = opcoesDaVenda({ tipo: tipo.id }, INSUMOS_SISTEMA, MAQUINAS)
    // ⚠️ A TELA MOSTRA "30 mm" E O INSUMO SE CHAMA "28".
    // `opcoesDaVenda` devolve o NOMINAL (30/50) — que é o que a vendedora vê e o
    // que o item grava —, mas `composicaoDaTelha` quer a CHAVE do insumo
    // (28/48). A tela converte em `painel-negocio.tsx:1511`, e aqui tem que ser
    // igual: sem isso NENHUMA telha com isolante compunha, o teste pulava em
    // silêncio e media 288 casos dizendo que estava tudo certo.
    const espessuras: (string | null)[] = o.exigeEspessura
      ? o.espessuras.map((e) => chaveDaEspessuraNominal(Number(e.valor)))
      : [null]
    for (const maquina of o.maquinas)
      for (const esp of espessuras)
        if (o.faces === 1) for (const c of o.cores) combos.push({ tipo: tipo.id, maquina, esp, unica: c, interna: null, externa: null })
        else for (const ci of o.cores) for (const ce of o.cores) combos.push({ tipo: tipo.id, maquina, esp, unica: null, interna: ci, externa: ce })
  }
  return combos
}

const selDe = (c: ReturnType<typeof todosOsProdutos>[number], pintura: { superior?: string | null; inferior?: string | null } = {}) => ({
  tipo: c.tipo, maquina: c.maquina, espessura: c.esp,
  cor_unica: c.unica, cor_interna: c.interna, cor_externa: c.externa,
  pintura_superior: pintura.superior ?? null, pintura_inferior: pintura.inferior ?? null,
})

/** Compara os dois motores para UMA seleção, nas 3 faixas × 2 tabelas. */
function conferir(
  c: ReturnType<typeof todosOsProdutos>[number],
  pintura: { superior?: string | null; inferior?: string | null },
  erros: string[],
  naoCompuseram: string[],
): number {
  const comp = composicaoDaTelha(selDe(c, pintura) as never, { insumos: INSUMOS_SISTEMA, pinturas: PINTURAS_SISTEMA, adicionalLimpeza: LIMPEZA } as never)
  if (!comp.ok) {
    // 🔴 NUNCA PULAR EM SILÊNCIO. Combinação que `opcoesDaVenda` ofereceu e
    // `composicaoDaTelha` recusa é contradição entre a tela e o cálculo — a
    // vendedora consegue escolher e o preço não sai. Vira vermelho, não buraco.
    naoCompuseram.push(`${c.tipo} ${c.maquina} ${c.esp ?? '—'} ${c.unica ?? `${c.interna}/${c.externa}`}: ${comp.faltando.join(', ')}`)
    return 0
  }
  const margens = margensDoTipo(MARGEM_PADRAO, MARGENS_POR_TIPO, c.tipo)
  let n = 0
  for (const metros of METRAGENS)
    for (const [regime, tabela] of TABELAS) {
      const sistema = extratoDoPreco(comp.custo, margens, metros, tabela).preco
      const html = Math.round(precoHtml(c.tipo, c.maquina, c.esp, { interna: c.interna ?? undefined, externa: c.externa ?? undefined, unica: c.unica ?? undefined }, pintura, metros, regime) * 100) / 100
      n++
      if (Math.abs(sistema - html) > 0.005) {
        const cor = c.unica ?? `${c.interna} / ${c.externa}`
        const tinta = pintura.superior || pintura.inferior ? ` [tinta ${pintura.superior ?? '—'} / ${pintura.inferior ?? '—'}]` : ''
        erros.push(`${c.tipo} ${c.maquina} ${c.esp ?? '—'} ${cor}${tinta} @${metros}m ${tabela}: sistema R$ ${sistema.toFixed(2)} × calculadora R$ ${html.toFixed(2)}`)
      }
    }
  return n
}

describe('sistema × calculadora do Kaique', () => {
  it('a base carregou (senão o teste passa vazio e não protege nada)', () => {
    expect(Object.keys(BOBINAS).length).toBeGreaterThanOrEqual(8)
    expect(Object.keys(ISOLANTES).length).toBeGreaterThanOrEqual(5)
    expect(Object.keys(PINTURAS).length).toBeGreaterThanOrEqual(15)
    expect(COLA).toBeDefined()
    expect(MARKUP.A.t100).toBeGreaterThan(0)
    expect(LIMPEZA).toBeGreaterThan(0)
    expect(MAQUINAS.length).toBeGreaterThanOrEqual(6)
  })

  it('🔴 TODO produto vendável bate — as duas tabelas, as três faixas', () => {
    const produtos = todosOsProdutos()
    const erros: string[] = []
    let comparados = 0
    const naoCompuseram: string[] = []
    for (const c of produtos) comparados += conferir(c, {}, erros, naoCompuseram)

    // eslint-disable-next-line no-console
    console.log(`\n  📐 ${produtos.length} produtos × 3 faixas × 2 tabelas = ${comparados} comparações de preço.\n`)

    // O piso alto é a rede contra o pior modo de falha deste arquivo: alguém
    // quebra a montagem, a matriz encolhe para 12 casos e o verde diz "tudo
    // igual". 6.240 é o universo medido em 19/08.
    expect(naoCompuseram.slice(0, 10), `a tela oferece mas o cálculo recusa:\n  ${naoCompuseram.slice(0, 10).join('\n  ')}`).toEqual([])
    expect(comparados, `a matriz encolheu — comparou só ${comparados}`).toBeGreaterThanOrEqual(6240)
    expect(erros.slice(0, 15), `${erros.length} de ${comparados} divergiram:\n  ${erros.slice(0, 15).join('\n  ')}`).toEqual([])
  })

  it('🔴 TODA pintura eletrostática bate — nas duas faces e com a limpeza', () => {
    // A tinta entra por face e só sobre base Natural; a Simples pintada dos dois
    // lados ainda cobra a limpeza. Varre as 15 tintas em cada posição, em cada
    // tipo de telha, sobre as três bases Naturais.
    const naturais = Object.keys(BOBINAS).filter((c) => /^natural/i.test(c))
    const tintas = [null, ...Object.keys(PINTURAS)]
    const erros: string[] = []
    const naoCompuseram: string[] = []
    let comparados = 0

    for (const tipo of TIPOS_TELHA) {
      const o = opcoesDaVenda({ tipo: tipo.id }, INSUMOS_SISTEMA, MAQUINAS)
      const esp = o.exigeEspessura ? chaveDaEspessuraNominal(Number(o.espessuras[0]?.valor)) : null
      const maquina = o.maquinas[0]
      if (!maquina) continue
      for (const base of naturais)
        for (const sup of tintas)
          for (const inf of tintas) {
            const c = o.faces === 1
              ? { tipo: tipo.id, maquina, esp, unica: base, interna: null, externa: null }
              : { tipo: tipo.id, maquina, esp, unica: null, interna: base, externa: base }
            comparados += conferir(c, { superior: sup, inferior: inf }, erros, naoCompuseram)
          }
    }

    // eslint-disable-next-line no-console
    console.log(`\n  🎨 ${comparados} comparações com pintura (15 tintas × 2 faces × 4 telhas × 3 bases naturais).\n`)
    // Piso medido em 19/08: 4 telhas × 3 bases naturais × 16 × 16 × 3 × 2.
    // Alto de propósito — a versão anterior deste arquivo silenciosamente
    // comparava 288 casos e se dizia completa.
    expect(comparados, `a varredura de pintura encolheu — só ${comparados}`).toBeGreaterThanOrEqual(18432)
    expect(erros.slice(0, 15), `${erros.length} de ${comparados} divergiram:\n  ${erros.slice(0, 15).join('\n  ')}`).toEqual([])
  })
})
