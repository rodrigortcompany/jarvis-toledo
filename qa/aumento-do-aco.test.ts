// 🔴 O AÇO SUBIU 30% — O QUE JÁ FOI VENDIDO NÃO PODE MUDAR.
//
// Rodrigo, 24/08/2026:
//
//   "Hoje está sendo vendido a cem reais o metro. Amanhã teve aumento de trinta
//    por cento no aço e vai ser vendido a cento e trinta. Os que foram vendidos
//    hoje têm que ficar no sistema tudo certinho e amarrado que foi vendido a
//    cem. No sistema deles, mudavam o valor de um insumo e todas as vendas
//    anteriores também eram alteradas. Isso não pode acontecer."
//
// Este teste FAZ o aumento, contra o banco de verdade, e mede os dois lados:
//
//   · toda venda já registrada continua com o MESMO número — byte a byte
//   · a régua de preço de HOJE sobe — senão o teste passaria com o sistema
//     inteiro congelado, que seria o defeito oposto e igualmente grave
//
// ⚠️ ESTE TESTE ESCREVE NO CADASTRO DE PREÇO DE PRODUÇÃO. É de propósito: a
// pergunta é exatamente "o que acontece quando o custo muda", e cenário de
// mentira responde mentira. O custo volta ao valor original num `finally`, e a
// última asserção CONFERE que voltou — se este teste falhar dizendo que não
// restaurou, leia o valor na mensagem e devolva à mão, é uma linha.
//
// A janela em que o custo fica alterado é de poucos segundos. Rodar com o
// pessoal usando o sistema pode gerar UM orçamento com preço 30% acima; rode com
// a fábrica parada, como em 24/08.

import { describe, it, expect } from 'vitest'
import { readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs'
import { chaveDaEspessuraNominal, composicaoDaTelha, tipoDoNomeDoProduto } from '@/domain/composicao-telha'
import { extratoDoPreco, margensDoTipo } from '@/domain/margem'
import { carregarCatalogo, type CatalogoInsumos } from '@/lib/precificacao-insumos'
import { precoPraticado } from '@/domain/desconto-orcamento'
import { motivoDaTrava, vendaTravada } from '@/domain/venda-travada'

const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split('\n').filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)
for (const [k, v] of Object.entries(env)) process.env[k] ||= v

const U = `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1`
const H = {
  apikey: env.SUPABASE_SERVICE_ROLE_KEY!,
  Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
  'Content-Type': 'application/json',
}
const get = async (q: string) => {
  const r = await fetch(`${U}/${q}`, { headers: H })
  const j = await r.json()
  if (!Array.isArray(j)) throw new Error(`GET ${q}: ${JSON.stringify(j)}`)
  return j as Record<string, unknown>[]
}

/** A bobina do aço — a mesma que forma o preço de quase tudo que a Toledo vende. */
const BOBINA = 'Natural 0,40'
const AUMENTO = 1.3

async function lerCustoDaBobina(): Promise<number> {
  const [c] = await get(`toledo_cores?select=custo_bruto&nome=eq.${encodeURIComponent(BOBINA)}`)
  return Number(c.custo_bruto)
}

/**
 * A REDE PARA O CTRL-C.
 *
 * O `finally` cobre exceção, mas não cobre o processo morto no meio — e aí o aço
 * ficaria 30% mais caro em silêncio, formando preço errado até alguém notar.
 * Antes de mexer, o valor original vai para disco; depois de restaurar, o arquivo
 * some. Se ele existir no começo de uma rodada, a rodada anterior foi
 * interrompida: restaura e falha alto, em vez de mexer de novo por cima.
 */
const EM_TRANSITO = new URL('./.custo-em-transito.json', import.meta.url)

async function gravarCustoDaBobina(valor: number): Promise<void> {
  const r = await fetch(`${U}/toledo_cores?nome=eq.${encodeURIComponent(BOBINA)}`, {
    method: 'PATCH',
    headers: { ...H, Prefer: 'return=representation' },
    body: JSON.stringify({ custo_bruto: valor }),
  })
  if (!r.ok) throw new Error(`PATCH custo da bobina: ${await r.text()}`)
}

/**
 * A FOTO DE TUDO QUE JÁ FOI VENDIDO.
 *
 * As duas tabelas, porque são dois documentos da mesma venda: o item do negócio
 * (o que o PDF do orçamento mostra ao cliente) e o item do pedido (o que a
 * fábrica e o financeiro leem). Um mexer sem o outro é o pior caso — dois papéis
 * da mesma venda com preços diferentes.
 */
async function fotoDosPrecos() {
  const doNegocio = await get('toledo_negocio_produtos?select=id,preco_metro,preco_cheio,desconto_pct,subtotal,quantidade_m&order=id')
  const doPedido = await get('toledo_itens_pedido?select=id,preco_m2,desconto_pct&order=id')
  return {
    negocio: doNegocio.map((p) => ({
      id: p.id,
      preco_metro: p.preco_metro,
      preco_cheio: p.preco_cheio,
      subtotal: p.subtotal,
      // O número que o cliente lê no PDF sai daqui — ver `orcamento/[id]/page.tsx`.
      praticado: precoPraticado({
        preco_metro: p.preco_metro as number,
        desconto_pct: p.desconto_pct as number,
        quantidade_m: Number(p.quantidade_m ?? 0),
        subtotal: Number(p.subtotal ?? 0),
      }),
    })),
    pedido: doPedido.map((i) => ({ id: i.id, preco_m2: i.preco_m2 })),
  }
}

/** O preço que a régua de HOJE daria para cada item já vendido. */
function reguaDeHoje(cat: CatalogoInsumos, itens: Record<string, unknown>[]) {
  const fora: { id: string; nome: string; preco: number }[] = []
  for (const raw of itens) {
    const it = raw as unknown as {
      id: string; cor_superior: string | null; cor_inferior: string | null; cor: string | null
      maquina: string | null; isolante_espessura_mm: number | null; produto: { nome: string } | null
      medidas: { quantidade: number; comprimento_m: number }[]
    }
    const tipo = tipoDoNomeDoProduto(it.produto?.nome)
    if (!tipo || !it.maquina) continue
    const metros = (it.medidas ?? []).reduce((a, m) => a + Number(m.quantidade) * Number(m.comprimento_m), 0)
    const r = composicaoDaTelha(
      {
        tipo: tipo.id,
        maquina: it.maquina,
        espessura: chaveDaEspessuraNominal(it.isolante_espessura_mm != null ? Number(it.isolante_espessura_mm) : null),
        cor_unica: it.cor_inferior ?? it.cor_superior ?? it.cor,
        cor_interna: it.cor_inferior ?? it.cor,
        cor_externa: it.cor_superior ?? it.cor,
        pintura_superior: null,
        pintura_inferior: null,
      },
      { insumos: cat.insumos, pinturas: cat.pinturas, adicionalLimpeza: cat.margens.adicional_limpeza },
    )
    if (!r.ok) continue
    const m = margensDoTipo(cat.margens, cat.margensPorTipo, tipo.id)
    fora.push({
      id: it.id,
      nome: `${it.produto?.nome ?? 'item'} ${it.cor_superior ?? it.cor ?? ''}`.trim(),
      preco: extratoDoPreco(r.custo, m, metros, 'COM_NF').preco,
    })
  }
  return fora
}

const SELECT_ITENS =
  'toledo_itens_pedido?select=id,preco_m2,cor,cor_superior,cor_inferior,maquina,isolante_espessura_mm,medidas:toledo_medidas(quantidade,comprimento_m),produto:produto_id(nome)&order=id'

describe('🔴 aumento de 30% no aço, contra o banco de produção', () => {
  it('as vendas registradas NÃO se mexem — e a régua de hoje sobe', async () => {
    if (existsSync(EM_TRANSITO)) {
      const pendente = JSON.parse(readFileSync(EM_TRANSITO, 'utf8')) as { bobina: string; original: number }
      await gravarCustoDaBobina(pendente.original)
      unlinkSync(EM_TRANSITO)
      throw new Error(
        `🚨 A RODADA ANTERIOR FOI INTERROMPIDA com o custo alterado. Devolvi "${pendente.bobina}" para ` +
          `${pendente.original} agora. Confira o cadastro e rode de novo.`,
      )
    }
    const itens = await get(SELECT_ITENS)
    const antes = await fotoDosPrecos()
    const reguaAntes = reguaDeHoje(await carregarCatalogo(), itens)
    const custoOriginal = await lerCustoDaBobina()
    expect(custoOriginal, 'custo da bobina não pode ser zero/nulo').toBeGreaterThan(0)

    let depois: Awaited<ReturnType<typeof fotoDosPrecos>> | null = null
    let reguaDepois: { id: string; nome: string; preco: number }[] = []
    writeFileSync(EM_TRANSITO, JSON.stringify({ bobina: BOBINA, original: custoOriginal }))
    try {
      await gravarCustoDaBobina(Math.round(custoOriginal * AUMENTO * 100) / 100)
      // As duas medidas com o aço caro, na mesma janela.
      reguaDepois = reguaDeHoje(await carregarCatalogo(), itens)
      depois = await fotoDosPrecos()
    } finally {
      await gravarCustoDaBobina(custoOriginal)
      if (existsSync(EM_TRANSITO)) unlinkSync(EM_TRANSITO)
    }

    // ── 1. NENHUMA venda se mexeu ────────────────────────────────────────────
    // `toEqual` no objeto inteiro, não campo a campo: assim um preço novo que
    // apareça amanhã entra na comparação sozinho, sem ninguém lembrar de somar
    // à lista (ver `feedback_dominio_que_ninguem_chama`).
    expect(depois!.pedido, 'um item de PEDIDO mudou de preço quando o aço subiu').toEqual(antes.pedido)
    expect(depois!.negocio, 'um item de ORÇAMENTO mudou de preço quando o aço subiu').toEqual(antes.negocio)

    // ── 2. …mas a régua de hoje SUBIU ────────────────────────────────────────
    // Sem esta metade, o teste passaria com o sistema todo travado — que é o
    // defeito oposto: venda nova sairia pelo custo velho, no prejuízo.
    const subiram = reguaDepois.filter((d) => {
      const a = reguaAntes.find((x) => x.id === d.id)
      return a && d.preco > a.preco + 0.01
    })
    expect(
      subiram.length,
      `o aço subiu 30% e NENHUM preço de referência subiu — o cadastro não está chegando na conta`,
    ).toBeGreaterThan(0)

    // ── 3. o cadastro voltou ao que era ──────────────────────────────────────
    const restaurado = await lerCustoDaBobina()
    expect(
      restaurado,
      `🚨 O CUSTO DA BOBINA "${BOBINA}" NÃO VOLTOU. Devolva à mão para ${custoOriginal}.`,
    ).toBe(custoOriginal)

    // ── 4. e as vendas continuam onde estavam, depois de tudo ────────────────
    expect(await fotoDosPrecos()).toEqual(antes)

    // A telha SIMPLES é quase só aço, então ela sobe perto dos 30%. A TERMO
    // leva EPS e cola junto, e sobe menos — o aumento do aço diluído na
    // composição. Mostrar os dois evita a leitura errada de que "30% no aço = 30%
    // no preço".
    const exemplos = subiram
      .map((d) => ({ d, a: reguaAntes.find((x) => x.id === d.id)! }))
      .sort((x, y) => (y.d.preco - y.a.preco) / y.a.preco - (x.d.preco - x.a.preco) / x.a.preco)
      .filter((v, i, arr) => arr.findIndex((o) => o.d.nome === v.d.nome) === i)
      .slice(0, 4)
    console.log(
      `\n  🏗️  aço ${custoOriginal.toFixed(2)} → ${(custoOriginal * AUMENTO).toFixed(2)} por kg (+30%)\n` +
        exemplos
          .map(
            ({ a, d }) =>
              `      ${a.nome.padEnd(26)} régua hoje R$ ${a.preco.toFixed(2).padStart(7)} → R$ ${d.preco
                .toFixed(2)
                .padStart(7)}  (+${(((d.preco - a.preco) / a.preco) * 100).toFixed(1)}%)`,
          )
          .join('\n') +
        `\n\n      vendas registradas: ${antes.pedido.length} itens de pedido + ${antes.negocio.length} de orçamento` +
        ` — TODOS intactos\n      custo restaurado: ${restaurado}\n`,
    )
  }, 180000)
})

// ── A TRAVA, CONTRA OS NEGÓCIOS REAIS ───────────────────────────────────────
//
// O teste acima prova que o custo mudar não mexe na venda. Este prova a outra
// metade: que a trava sabe QUAIS vendas estão fechadas, lendo o banco de
// verdade. A regra é pura e tem teste próprio (`domain/venda-travada`); o que
// falta é a LEITURA — negócio → pedido → `liberado_em` — bater com a realidade.
//
// Sem isto, um join errado ou uma coluna trocada faria a trava responder "pode
// mexer" para toda venda fechada, e os 8 testes de unidade continuariam verdes.
describe('a trava sabe quais vendas já estão fechadas', () => {
  it('todo negócio com pedido liberado é recusado; os demais seguem editáveis', async () => {
    const negocios = await get('toledo_negocios?select=id,etapa,pedido_id,cliente:cliente_id(nome)&order=criado_em')
    const pedidos = await get('toledo_pedidos?select=id,numero,liberado_em')
    const porId = new Map(pedidos.map((p) => [p.id as string, p as { numero: number; liberado_em: string | null }]))

    const linhas = negocios.map((n) => {
      const doc = n.pedido_id ? porId.get(n.pedido_id as string) ?? null : null
      return {
        cliente: ((n.cliente as { nome: string } | null)?.nome ?? '—').slice(0, 26),
        etapa: n.etapa as string,
        numero: doc?.numero ?? null,
        liberado: Boolean(doc?.liberado_em),
        travado: vendaTravada(doc),
        motivo: motivoDaTrava(doc),
      }
    })

    // A trava tem que concordar com o banco, negócio por negócio.
    for (const l of linhas) {
      expect(l.travado, `negócio de ${l.cliente} (pedido ${l.numero}) — trava e banco discordam`).toBe(l.liberado)
      expect(l.motivo !== null).toBe(l.liberado)
      if (l.travado) expect(l.motivo).toContain(String(l.numero))
    }

    const fechadas = linhas.filter((l) => l.travado)
    // Se NENHUMA venda estiver fechada, o teste passou sem exercitar a trava —
    // verde vazio, que é o pior tipo de verde.
    expect(fechadas.length, 'nenhuma venda liberada no banco: este teste não provou nada').toBeGreaterThan(0)

    console.log(
      `\n  🔒 ${fechadas.length} de ${linhas.length} negócios estão TRAVADOS:\n` +
        fechadas.map((l) => `      pedido ${l.numero} · ${l.cliente} · ${l.etapa}`).join('\n') +
        `\n\n      exemplo do recado: "${fechadas[0].motivo}"\n`,
    )
  }, 120000)
})
