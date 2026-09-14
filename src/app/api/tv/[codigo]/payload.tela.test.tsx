// A FALHA DE LEITURA DE UM PAINEL NÃO PODE VIRAR NÚMERO NA PAREDE.
//
// 🔴 POR QUE EXISTE (revisão da Task 3, 13/09/2026): o PostgREST devolve falha
// como `{ data: null, error }`, sem lançar. Lida com `?? []`, a parede desenhava
// "0 ordens rodando", "0 m²" e — pior — "Nenhuma máquina parada" em verde, a
// afirmação de segurança, por 3 minutos numa tela que ninguém recarrega. Os
// outros quatro painéis têm cada um a sua versão do mesmo defeito: "Tudo acima
// do mínimo", "Nada vencido", "Nenhuma prevista para hoje", funil caindo nas
// etapas do código porque a configuração "veio vazia".
//
// Fica na suíte de TELA porque `payload.ts` é server-only (o alias do stub mora
// no vitest.tela.config.ts) e porque a prova só fecha quando a parede desenha.
// As consultas são INJETADAS como função — nada de mock do Supabase.

import { describe, it, expect, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import { lerLinhasEntregas, lerLinhasVisaoGeral, montarDadosTv, type LeitoresTv, type LeiturasVisaoGeral } from '@/app/api/tv/[codigo]/payload'
import type { MaterialEmEstoque } from '@/domain/visao-geral'
import { lerLinhasEstoque, lerLinhasFinanceiro, lerLinhasFunil, lerLinhasProducao } from '@/app/painel/dashboards/metricas'
import { hojeSP } from '@/domain/kanban'
import type { ChavePainelTv } from '@/domain/painel-tv'
import { Parede } from '@/app/tv/[codigo]/parede'

afterEach(cleanup)

const VAZIO = { data: [], error: null }
const FALHA = { data: null, error: { message: 'canceling statement due to statement timeout' } }

const config = (chave: ChavePainelTv) => ({ paineis: [chave], segundosPorTela: 45 })

/**
 * Leitores que ANOTAM se foram chamados. Painel desligado não pode nem ser
 * lido: um throw aqui seria engolido pelo `lerIsolado`, e o teste passaria sem
 * provar nada — por isso a prova é a lista `lidos`, conferida no fim.
 */
function leitores(trocar: Partial<LeitoresTv>): { leitores: LeitoresTv; lidos: string[] } {
  const lidos: string[] = []
  const anota = (nome: string) => async (): Promise<never> => {
    lidos.push(nome)
    throw new Error(`${nome} não devia ser lido com o painel desligado`)
  }
  return {
    lidos,
    leitores: {
      vendasMes: anota('vendasMes'),
      linhasProducao: anota('linhasProducao'),
      linhasEntregas: anota('linhasEntregas'),
      linhasFunil: anota('linhasFunil'),
      linhasFinanceiro: anota('linhasFinanceiro'),
      linhasEstoque: anota('linhasEstoque'),
      linhasVisaoGeral: anota('linhasVisaoGeral'),
      ...trocar,
    },
  }
}

describe('produção na parede quando o banco falha', () => {
  it('🔴 uma consulta que volta com erro some do pacote e a parede diz que não leu', async () => {
    // Só as máquinas falham: é o pior caso, porque as outras duas listas vêm
    // "boas" e a lista de máquinas vazia leria como "nenhuma parada".
    const { leitores: l, lidos } = leitores({ linhasProducao: () => lerLinhasProducao(async () => [VAZIO, FALHA, VAZIO]) })
    const dados = await montarDadosTv(config('PRODUCAO'), l)

    expect(dados.telas).toEqual(['PRODUCAO'])
    expect(dados).not.toHaveProperty('producao')
    expect(lidos).toEqual([])

    render(<Parede inicial={dados} codigo="ABC234" />)
    expect(document.body.textContent).toMatch(/não consegui ler/i)
    expect(document.body.textContent).not.toMatch(/nenhuma máquina marcada como parada/i)
    expect(document.body.textContent).not.toMatch(/ordens rodando/i)
  })

  it('leitura boa monta o painel com as contas da produção', async () => {
    const { leitores: l } = leitores({
      linhasProducao: () =>
        lerLinhasProducao(async () => [
          { data: [{ status: 'EM_PRODUCAO' }, { status: 'PENDENTE' }, { status: 'PENDENTE' }], error: null },
          { data: [{ nome: 'TM40/980', status_operacional: 'PARADA', status_motivo: null }], error: null },
          VAZIO,
        ]),
    })
    const dados = await montarDadosTv(config('PRODUCAO'), l)

    expect(dados.producao).toEqual({
      emProducao: 1,
      naFila: 2,
      produzidoM2: 0,
      maquinasFora: 1,
      maquinas: [{ nome: 'TM40/980', operando: false }],
    })
  })
})

describe('🔴 os outros quatro painéis: consulta com erro some do pacote, nunca vira afirmação', () => {
  it('entregas: pedidos que não foram lidos não viram "0 prontos para carregar"', async () => {
    const { leitores: l, lidos } = leitores({ linhasEntregas: (hoje) => lerLinhasEntregas(hoje, async () => [VAZIO, VAZIO, FALHA, VAZIO, VAZIO]) })
    const dados = await montarDadosTv(config('ENTREGAS'), l)

    expect(dados).not.toHaveProperty('entregas')
    expect(lidos).toEqual([])
    render(<Parede inicial={dados} codigo="ABC234" />)
    expect(document.body.textContent).toMatch(/não consegui ler/i)
    expect(document.body.textContent).not.toMatch(/nenhuma prevista/i)
  })

  it('🔴 entregas: OPs que não foram lidas não fazem pedido na máquina parecer pronto (nem zero)', async () => {
    const { leitores: l } = leitores({
      linhasEntregas: (hoje) =>
        lerLinhasEntregas(hoje, async () => [VAZIO, VAZIO, { data: [{ id: 'p1', cliente_retira: false, retirada_cliente: false }], error: null }, FALHA, VAZIO]),
    })
    const dados = await montarDadosTv(config('ENTREGAS'), l)
    expect(dados).not.toHaveProperty('entregas')
  })

  it('funil: configuração de etapas que não foi lida não cai nas etapas do código', async () => {
    // Falha lida como lista vazia ativaria o fallback "sem configuração" e a
    // parede mostraria as etapas que o Kaique DESLIGOU, com nome que ele trocou.
    const { leitores: l } = leitores({ linhasFunil: () => lerLinhasFunil(async () => [VAZIO, FALHA]) })
    const dados = await montarDadosTv(config('FUNIL'), l)

    expect(dados).not.toHaveProperty('funil')
    render(<Parede inicial={dados} codigo="ABC234" />)
    expect(document.body.textContent).toMatch(/não consegui ler/i)
  })

  it('financeiro: parcelas que não foram lidas não mudam o vencido em silêncio', async () => {
    const { leitores: l } = leitores({ linhasFinanceiro: () => lerLinhasFinanceiro(async () => [VAZIO, VAZIO, FALHA]) })
    const dados = await montarDadosTv(config('FINANCEIRO'), l)

    expect(dados).not.toHaveProperty('financeiro')
    render(<Parede inicial={dados} codigo="ABC234" />)
    expect(document.body.textContent).toMatch(/não consegui ler/i)
    expect(document.body.textContent).not.toMatch(/nada vencido/i)
  })

  it('estoque: materiais que não foram lidos não viram "tudo acima do mínimo" em verde', async () => {
    const { leitores: l } = leitores({ linhasEstoque: () => lerLinhasEstoque(async () => FALHA) })
    const dados = await montarDadosTv(config('ESTOQUE'), l)

    expect(dados).not.toHaveProperty('estoque')
    render(<Parede inicial={dados} codigo="ABC234" />)
    expect(document.body.textContent).toMatch(/não consegui ler/i)
    expect(document.body.textContent).not.toMatch(/tudo acima do mínimo/i)
  })

  it('um painel que cai não derruba o vizinho', async () => {
    const { leitores: l } = leitores({
      linhasEstoque: () => lerLinhasEstoque(async () => FALHA),
      linhasFinanceiro: () => lerLinhasFinanceiro(async () => [VAZIO, VAZIO, VAZIO]),
    })
    const dados = await montarDadosTv({ paineis: ['ESTOQUE', 'FINANCEIRO'], segundosPorTela: 45 }, l)

    expect(dados).not.toHaveProperty('estoque')
    expect(dados.financeiro).toEqual({ aReceber: 0, vencido: 0, recebidoNoMes: 0 })
  })
})

describe('leitura boa monta os quatro pacotes com as contas do domínio', () => {
  // A parede lê com a data REAL de hoje (`hojeSP()` dentro de `montarDadosTv`);
  // os dados de exemplo são montados em cima dela para o teste não quebrar na
  // virada do mês.
  const hoje = hojeSP()
  const mes = hoje.slice(0, 7)

  it('entregas', async () => {
    const { leitores: l } = leitores({
      linhasEntregas: (dia) =>
        lerLinhasEntregas(dia, async () => [
          {
            data: [
              { id: 'r1', status: 'EM_ROTA', data_prevista: hoje, entregue_em: null },
              { id: 'r2', status: 'MONTANDO', data_prevista: hoje, entregue_em: null },
            ],
            error: null,
          },
          { data: [{ id: 'r3', status: 'ENTREGUE', data_prevista: null, entregue_em: `${mes}-01T15:00:00+00:00` }], error: null },
          {
            data: [
              { id: 'p1', cliente_retira: false, retirada_cliente: false },
              { id: 'p2', cliente_retira: false, retirada_cliente: false },
              { id: 'p3', cliente_retira: true, retirada_cliente: false },
              { id: 'p4', cliente_retira: false, retirada_cliente: false },
            ],
            error: null,
          },
          {
            data: [
              { pedido_id: 'p1', status: 'FINALIZADO' },
              { pedido_id: 'p2', status: 'FINALIZADO' },
              { pedido_id: 'p3', status: 'FINALIZADO' },
              // p4 ainda está na máquina: liberado, sem carga, e NÃO está pronto.
              { pedido_id: 'p4', status: 'EM_PRODUCAO' },
            ],
            error: null,
          },
          { data: [{ pedido_id: 'p2', romaneio: { status: 'MONTANDO' } }], error: null },
        ]),
    })
    const dados = await montarDadosTv(config('ENTREGAS'), l)
    expect(dados.entregas).toEqual({ emRota: 1, entreguesNoMes: 1, prontosParaCarregar: 1, previstasHoje: 2 })
  })

  it('funil', async () => {
    const { leitores: l } = leitores({
      linhasFunil: () =>
        lerLinhasFunil(async () => [
          {
            data: [
              { etapa: 'LEAD', valor_estimado: 10_000 },
              { etapa: 'ORCAMENTO', valor_estimado: '2500.50' },
              { etapa: 'VENDIDO', valor_estimado: 90_000 },
            ],
            error: null,
          },
          {
            data: [
              { chave: 'LEAD', rotulo: 'Novo lead', ordem: 10, ativo: true, sistema: false },
              { chave: 'ORCAMENTO', rotulo: 'Em orçamento', ordem: 40, ativo: true, sistema: false },
              { chave: 'NEGOCIACAO', rotulo: 'Em Negociação', ordem: 50, ativo: true, sistema: false },
              { chave: 'FECHAMENTO', rotulo: 'Fechamento', ordem: 60, ativo: false, sistema: false },
              { chave: 'VENDIDO', rotulo: 'Ganho', ordem: 70, ativo: true, sistema: true },
            ],
            error: null,
          },
        ]),
    })
    const dados = await montarDadosTv(config('FUNIL'), l)
    expect(dados.funil).toEqual([
      { etapa: 'Novo lead', valor: 10_000, quantidade: 1 },
      { etapa: 'Em orçamento', valor: 2500.5, quantidade: 1 },
      { etapa: 'Em Negociação', valor: 0, quantidade: 0 },
    ])
  })

  it('financeiro', async () => {
    const { leitores: l } = leitores({
      linhasFinanceiro: () =>
        lerLinhasFinanceiro(async () => [
          {
            data: [
              { id: 'a', status_pagamento: 'PARCIAL', valor_total: 1000, prioridade: false, previsao_entrega: '2020-01-01' },
              { id: 'b', status_pagamento: 'PAGO', valor_total: 500, prioridade: false, previsao_entrega: null },
            ],
            error: null,
          },
          {
            data: [
              { pedido_id: 'a', valor: 300, data: `${mes}-01` },
              { pedido_id: 'b', valor: '500', data: '2020-01-01' },
            ],
            error: null,
          },
          VAZIO,
        ]),
    })
    const dados = await montarDadosTv(config('FINANCEIRO'), l)
    expect(dados.financeiro).toEqual({ aReceber: 700, vencido: 700, recebidoNoMes: 300 })
  })

  it('estoque — os mais urgentes primeiro', async () => {
    const { leitores: l } = leitores({
      linhasEstoque: () =>
        lerLinhasEstoque(async () => ({
          data: [
            { nome: 'Cola PU', categoria: 'COLA', estoque_atual: 10, min_kg: null },
            { nome: 'Bobina pintada', categoria: 'BOBINA', estoque_atual: '2500.000', min_kg: '5000.00' },
            { nome: 'Bobina galvalume', categoria: 'BOBINA', estoque_atual: 0, min_kg: 20_000 },
          ],
          error: null,
        })),
    })
    const dados = await montarDadosTv(config('ESTOQUE'), l)
    expect(dados.estoque).toEqual({
      abaixoDoMinimo: 2,
      comMinimo: 2,
      itens: [
        { nome: 'Bobina galvalume', atual: 0, minimo: 20_000 },
        { nome: 'Bobina pintada', atual: 2500, minimo: 5000 },
      ],
    })
  })
})

describe('🔴 visão geral: a primeira tela não afirma nada que não leu', () => {
  const vendas = {
    data: [
      { id: 'n1', vendedor_id: 'kaique', valor_estimado: '9181.20' },
      { id: 'n2', vendedor_id: 'julia', valor_estimado: 3779.56 },
    ],
    error: null,
  }
  const produtos = {
    data: [
      { negocio_id: 'n1', produto_id: 'p-forro', quantidade_m: 70, subtotal: 9181.2, produto: { nome: 'Telha Termoforro' } },
      { negocio_id: 'n2', produto_id: 'p-termo', quantidade_m: '44.02', subtotal: '3779.56', produto: { nome: 'Telha Termo' } },
    ],
    error: null,
  }
  const perfis = { data: [{ user_id: 'kaique', nome: 'Kaique' }, { user_id: 'julia', nome: 'Júlia Lima' }], error: null }
  const catalogo = { data: [{ id: 'p-termo', nome: 'Telha Termo' }, { id: 'p-simples', nome: 'Telha Simples' }], error: null }
  const comMovimentacao = { data: [{ id: 'm1' }], error: null }
  const materiais = [{ nome: 'Bobina galvalume', categoria: 'BOBINA', unidade: 'kg', estoque_atual: 1200, min_kg: null }]

  // As leituras chegam como `unknown[]` de propósito: o teste monta o formato
  // que o banco devolve, inclusive o de falha, e o cast é o mesmo da consulta real.
  const ler = (leituras: unknown[], mats: () => Promise<MaterialEmEstoque[]> = async () => materiais) => ({
    linhasVisaoGeral: (hoje: string) => lerLinhasVisaoGeral(hoje, async () => leituras as LeiturasVisaoGeral, mats),
  })

  it('leitura boa monta vendas, ranking, produtos e estoque com a conta do domínio', async () => {
    const { leitores: l } = leitores(ler([vendas, produtos, VAZIO, perfis, catalogo, comMovimentacao]))
    const dados = await montarDadosTv(config('VISAO_GERAL'), l)
    expect(dados.visaoGeral).toEqual({
      vendas: { quantidade: 2, valor: 12960.76 },
      porVendedor: {
        itens: [
          { nome: 'Kaique', quantidade: 1, valor: 9181.2 },
          { nome: 'Júlia Lima', quantidade: 1, valor: 3779.56 },
        ],
        alem: 0,
      },
      porProduto: {
        itens: [
          { nome: 'Telha Termoforro', metros: 70, valor: 9181.2 },
          { nome: 'Telha Termo', metros: 44.02, valor: 3779.56 },
          { nome: 'Telha Simples', metros: 0, valor: 0 },
        ],
        alem: 0,
      },
      estoque: [{ rotulo: 'Bobina', unidade: 'kg', quantidade: 1200 }],
      estoqueLancado: true,
    })
  })

  it('🔴 ranking comprido viaja CORTADO — nome e valor de quem cai no "+N" não vão no JSON público', async () => {
    const muitas = { data: Array.from({ length: 9 }, (_, i) => ({ id: `n${i}`, vendedor_id: `v${i}`, valor_estimado: 1000 - i })), error: null }
    const nomes = { data: Array.from({ length: 9 }, (_, i) => ({ user_id: `v${i}`, nome: `Vendedora ${i}` })), error: null }
    const { leitores: l } = leitores(ler([muitas, VAZIO, VAZIO, nomes, catalogo, comMovimentacao]))
    const dados = await montarDadosTv(config('VISAO_GERAL'), l)
    expect(dados.visaoGeral?.porVendedor.itens).toHaveLength(4)
    expect(dados.visaoGeral?.porVendedor.alem).toBe(5)
    expect(JSON.stringify(dados)).not.toMatch(/Vendedora 8/)
  })

  it('🔴 estoque sem nenhuma movimentação e tudo em zero viaja como NÃO LANÇADO', async () => {
    const zerado = [{ nome: 'Bobina galvalume', categoria: 'BOBINA', unidade: 'kg', estoque_atual: 0, min_kg: null }]
    const { leitores: l } = leitores(ler([vendas, produtos, VAZIO, perfis, catalogo, VAZIO], async () => zerado))
    const dados = await montarDadosTv(config('VISAO_GERAL'), l)
    expect(dados.visaoGeral?.estoqueLancado).toBe(false)
  })

  it('🔴 vendas que não foram lidas não viram "nenhuma venda no mês"', async () => {
    const { leitores: l, lidos } = leitores(ler([FALHA, VAZIO, VAZIO, VAZIO, catalogo, comMovimentacao]))
    const dados = await montarDadosTv(config('VISAO_GERAL'), l)

    expect(dados).not.toHaveProperty('visaoGeral')
    expect(lidos).toEqual([])
    render(<Parede inicial={dados} codigo="ABC234" />)
    expect(document.body.textContent).toMatch(/não consegui ler/i)
    expect(document.body.textContent).not.toMatch(/nenhuma venda/i)
  })

  it('🔴 itens, apelidos, nomes, catálogo ou movimentação que não foram lidos tiram o painel do pacote — cada um vira uma afirmação falsa se lido como vazio', async () => {
    const casos: [string, unknown[]][] = [
      ['itens → "nenhum produto vendido"', [vendas, FALHA, VAZIO, perfis, catalogo, comMovimentacao]],
      ['apelidos → apelido trocado pelo nome', [vendas, produtos, FALHA, perfis, catalogo, comMovimentacao]],
      ['nomes → "Vendedor sem cadastro"', [vendas, produtos, VAZIO, FALHA, catalogo, comMovimentacao]],
      ['catálogo → produto sem venda some', [vendas, produtos, VAZIO, perfis, FALHA, comMovimentacao]],
      ['movimentação → "estoque não lançado" falso', [vendas, produtos, VAZIO, perfis, catalogo, FALHA]],
    ]
    for (const [caso, leituras] of casos) {
      const { leitores: l } = leitores(ler(leituras))
      const dados = await montarDadosTv(config('VISAO_GERAL'), l)
      expect(dados, caso).not.toHaveProperty('visaoGeral')
    }
  })

  it('🔴 leitura que CHEGA NO TETO de linhas do banco tira o painel — soma cortada pela metade é número errado com cara de certo', async () => {
    const mil = { data: Array.from({ length: 1000 }, (_, i) => ({ id: `n${i}`, vendedor_id: null, valor_estimado: 10 })), error: null }
    const { leitores: l } = leitores(ler([mil, VAZIO, VAZIO, VAZIO, catalogo, comMovimentacao]))
    const dados = await montarDadosTv(config('VISAO_GERAL'), l)
    expect(dados).not.toHaveProperty('visaoGeral')
  })

  it('🔴 estoque que não foi lido derruba a visão geral em vez de mostrar "0 kg"', async () => {
    const { leitores: l } = leitores(ler([vendas, produtos, VAZIO, perfis, catalogo, comMovimentacao], () => lerLinhasEstoque(async () => FALHA)))
    const dados = await montarDadosTv(config('VISAO_GERAL'), l)
    expect(dados).not.toHaveProperty('visaoGeral')
  })

  it('🔴 visão geral desligada não é lida nem viaja', async () => {
    const { leitores: l, lidos } = leitores({ linhasFinanceiro: () => lerLinhasFinanceiro(async () => [VAZIO, VAZIO, VAZIO]) })
    const dados = await montarDadosTv(config('FINANCEIRO'), l)
    expect(dados).not.toHaveProperty('visaoGeral')
    expect(lidos).toEqual([])
  })
})
