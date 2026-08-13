// Testes do Kanban PCP — spec-kanban.md §10.
// Fixtures reais lidos card a card nos prints 023–028b (spec §4).

import { describe, it, expect } from 'vitest'
import { areaMedida } from './area'
import {
  agruparKanban,
  avaliarRegraDestaque,
  badgeDoCard,
  calcularKpis,
  categoriaDoTipo,
  colunasDoBoard,
  dataCurta,
  diffDias,
  escolherMaquina,
  filtrarCards,
  formatarTotalizador,
  grupoCategoria,
  hojeSP,
  janelaFinalizados,
  maquinaDoPerfil,
  maquinasOrdenadas,
  ordenarCards,
  tagsDoItem,
  textoBadgeAtraso,
  EXPEDICAO_HABILITADA,
  type CardOP,
  type ItemCard,
  type MaquinaCapaz,
  pedidosSemProducao,
} from './kanban'

function item(sobre: Partial<ItemCard> = {}): ItemCard {
  return {
    produtoNome: 'TELHA GALVALUME SIMPLES',
    produtoTipo: 'OUTRO',
    cor: null,
    isolanteEspessuraMm: null,
    pinturaFace: null,
    pinturaCor: null,
    comFilme: false,
    areaM2: 10,
    telhas: 5,
    regrasDestaque: [],
    ...sobre,
  }
}

let seq = 0
function card(sobre: Partial<CardOP> = {}): CardOP {
  seq += 1
  return {
    id: `op-${seq}`,
    pedidoId: `ped-${seq}`,
    numero: 13000 + seq,
    cliente: 'Cliente Teste',
    status: 'PENDENTE',
    prioridade: false,
    previsao: '2026-07-20',
    entradaTs: null,
    finalizadoTs: null,
    maquinaId: null,
    itens: [item()],
    ...sobre,
  }
}

const HOJE = '2026-07-17' // data dos prints de referência

// ─── Agrupamento duplo — somas fecham com o grupo de data (prints) ──────────
describe('agrupamento duplo', () => {
  it('20/07 dos prints: 6,00 + 217,80 + 22,17 = 245,97 fecha no grupo da data', () => {
    const cards = [
      card({ numero: 13332, previsao: '2026-07-20', itens: [item({ produtoNome: 'TELHA FORRO AÇO BRANCO', produtoTipo: 'FORRO', areaM2: 6.0, telhas: 3, isolanteEspessuraMm: 30 })] }),
      card({ numero: 13348, previsao: '2026-07-20', itens: [item({ produtoNome: 'TELHA SANDUICHE TRADICIONAL', produtoTipo: 'SANDUICHE', areaM2: 2.4, telhas: 2, isolanteEspessuraMm: 30, cor: 'CERÂMICA' })] }),
      card({ numero: 13338, previsao: '2026-07-20', itens: [item({ produtoNome: 'TELHA SANDUICHE TRADICIONAL', produtoTipo: 'SANDUICHE', areaM2: 215.4, telhas: 41, isolanteEspessuraMm: 30 })] }),
      card({ numero: 13268, previsao: '2026-07-20', itens: [item({ produtoNome: 'TELHA FORRO AÇO AMADEIRADO ESCURO 3D', produtoTipo: 'FORRO', areaM2: 22.17, telhas: 5, isolanteEspessuraMm: 50 })] }),
    ]
    const [pendente] = agruparKanban(cards, HOJE)
    expect(pendente.datas).toHaveLength(1)
    const grupo = pendente.datas[0]
    expect(grupo.data).toBe('2026-07-20')
    expect(grupo.m2).toBe(245.97)
    // subgrupo = nome do produto DENTRO da data; sanduíche soma 2,40 + 215,40
    const sanduiche = grupo.tipos.find((t) => t.nome === 'TELHA SANDUICHE TRADICIONAL')!
    expect(sanduiche.totais).toEqual({ peds: 2, telhas: 43, m2: 217.8 })
    expect(grupo.tipos.reduce((acc, t) => acc + t.totais.m2, 0)).toBeCloseTo(grupo.m2, 2)
  })

  it('21/07 (127,50) e 23/07 (290,64) fecham; datas em ordem ascendente', () => {
    const cards = [
      card({ previsao: '2026-07-23', itens: [item({ areaM2: 97.6 })] }),
      card({ previsao: '2026-07-21', itens: [item({ produtoNome: 'AMADEIRADO CLARO', areaM2: 37.5, telhas: 5 })] }),
      card({ previsao: '2026-07-23', itens: [item({ produtoNome: 'OUTRA TELHA', areaM2: 193.04 })] }),
      card({ previsao: '2026-07-21', itens: [item({ produtoNome: 'SANDUICHE TRADICIONAL', produtoTipo: 'SANDUICHE', areaM2: 90.0 })] }),
    ]
    const [pendente] = agruparKanban(cards, HOJE)
    expect(pendente.datas.map((g) => g.data)).toEqual(['2026-07-21', '2026-07-23'])
    expect(pendente.datas[0].m2).toBe(127.5)
    expect(pendente.datas[1].m2).toBe(290.64)
  })

  it('atrasado sobe pro topo agrupado por CATEGORIA, fora dos grupos de data', () => {
    const cards = [
      card({ numero: 13289, status: 'EM_PRODUCAO', previsao: '2026-07-15', itens: [item({ areaM2: 288.5, telhas: 51 })] }),
      card({ numero: 13290, status: 'EM_PRODUCAO', previsao: '2026-07-20', itens: [item({ areaM2: 9.0 })] }),
    ]
    const colunas = agruparKanban(cards, HOJE)
    const emProducao = colunas.find((c) => c.status === 'EM_PRODUCAO')!
    expect(emProducao.atrasados).toHaveLength(1)
    expect(emProducao.atrasados[0].categoria).toBe('TELHAS SIMPLES')
    expect(formatarTotalizador(emProducao.atrasados[0].totais)).toBe('1 PED · 51 TELHAS · 288,50 M²')
    // o atrasado NÃO aparece nos grupos de data
    expect(emProducao.datas.flatMap((g) => g.tipos.flatMap((t) => t.cards.map((c) => c.numero)))).toEqual([13290])
  })

  it('OP sem data prometida cai no grupo final SEM DATA (null por último)', () => {
    const cards = [card({ previsao: null }), card({ previsao: '2026-07-20' })]
    const [pendente] = agruparKanban(cards, HOJE)
    expect(pendente.datas.map((g) => g.data)).toEqual(['2026-07-20', null])
  })

  it('FINALIZADO não tem grupo de atrasados nem badges', () => {
    const cards = [card({ status: 'FINALIZADO', previsao: '2026-07-10', finalizadoTs: '2026-07-16T12:00:00Z' })]
    const fin = agruparKanban(cards, HOJE).find((c) => c.status === 'FINALIZADO')!
    expect(fin.atrasados).toHaveLength(0)
    expect(fin.nCards).toBe(1)
    expect(badgeDoCard('2026-07-10', 'FINALIZADO', HOJE)).toBeNull()
  })

  it('ordenação dos cards: prioridade primeiro, depois nº ascendente', () => {
    const ordenados = ordenarCards([
      card({ numero: 13350 }),
      card({ numero: 13340, prioridade: true }),
      card({ numero: 13320 }),
    ])
    expect(ordenados.map((c) => c.numero)).toEqual([13340, 13320, 13350])
  })
})

// ─── Golden test do pedido 13315 (bate com area.ts) ─────────────────────────
describe('pedido 13315', () => {
  it('6 telhas de 4,85 m = 29,10 m² (golden de area.ts alimenta o card)', () => {
    const area = areaMedida({ quantidade: 6, comprimento_m: 4.85 }, 1.0)
    expect(area).toBe(29.1)
    const c = card({ numero: 13315, previsao: '2026-07-20', itens: [item({ produtoNome: 'TELHA FORRO AÇO AMADEIRADO ESCURO 3D', produtoTipo: 'FORRO', areaM2: area, telhas: 6, isolanteEspessuraMm: 30 })] })
    const [pendente] = agruparKanban([c], HOJE)
    expect(pendente.datas[0].m2).toBe(29.1)
    expect(formatarTotalizador(pendente.datas[0].tipos[0].totais)).toBe('1 PED · 6 TELHAS · 29,10 M²')
  })
})

// ─── Badges e datas ─────────────────────────────────────────────────────────
describe('badges', () => {
  it('HOJE quando previsao = hoje e OP não finalizada', () => {
    expect(badgeDoCard(HOJE, 'PENDENTE', HOJE)).toBe('HOJE')
    expect(badgeDoCard(HOJE, 'EM_PRODUCAO', HOJE)).toBe('HOJE')
  })

  it('N DIAS ATRÁS com singular correto', () => {
    expect(badgeDoCard('2026-07-15', 'EM_PRODUCAO', HOJE)).toEqual({ diasAtras: 2 })
    expect(textoBadgeAtraso(2)).toBe('2 DIAS ATRÁS')
    expect(textoBadgeAtraso(1)).toBe('1 DIA ATRÁS')
  })

  it('sem badge para data futura ou sem previsao', () => {
    expect(badgeDoCard('2026-07-20', 'PENDENTE', HOJE)).toBeNull()
    expect(badgeDoCard(null, 'PENDENTE', HOJE)).toBeNull()
  })

  it('diffDias atravessa virada de mês sem aritmética de Date local', () => {
    expect(diffDias('2026-06-30', '2026-07-02')).toBe(2)
    expect(diffDias('2026-12-31', '2027-01-01')).toBe(1)
  })

  it('hojeSP retorna yyyy-mm-dd no fuso da fábrica', () => {
    // 23:30 UTC de 17/07 ainda é 17/07 20:30 em São Paulo (UTC-3)
    expect(hojeSP(new Date('2026-07-17T23:30:00Z'))).toBe('2026-07-17')
    // 02:30 UTC de 18/07 é 23:30 de 17/07 em São Paulo — virada de dia SP
    expect(hojeSP(new Date('2026-07-18T02:30:00Z'))).toBe('2026-07-17')
  })

  it('dataCurta formata sem criar Date', () => {
    expect(dataCurta('2026-07-17')).toBe('17/07/2026')
  })
})

// ─── KPIs (cruzam colunas; valores dos prints de 17/07) ─────────────────────
describe('KPIs', () => {
  it('PARA HOJE cruza colunas: 5,90 + 9,00 = 14,90 (print 17/07)', () => {
    const cards = [
      card({ status: 'PENDENTE', previsao: HOJE, itens: [item({ areaM2: 5.9 })] }),
      card({ status: 'EM_PRODUCAO', previsao: HOJE, itens: [item({ areaM2: 9.0 })] }),
      card({ status: 'EM_PRODUCAO', previsao: '2026-07-15', itens: [item({ areaM2: 288.5 })] }),
      card({ status: 'FINALIZADO', previsao: HOJE, itens: [item({ areaM2: 100 })] }),
    ]
    const kpis = calcularKpis(cards, HOJE)
    expect(kpis.paraHoje).toEqual({ n: 2, m2: 14.9 })
    expect(kpis.atrasados).toEqual({ n: 1, m2: 288.5 })
  })

  it('PENDENTES soma a coluna exata: 5,90 + 265,50 = 271,40 (print 17/07)', () => {
    const cards = [
      card({ status: 'PENDENTE', numero: 13346, previsao: HOJE, itens: [item({ areaM2: 5.9 })] }),
      card({ status: 'PENDENTE', numero: 13118, previsao: '2026-07-22', itens: [item({ areaM2: 265.5 })] }),
      card({ status: 'EM_PRODUCAO', itens: [item({ areaM2: 50 })] }),
    ]
    const kpis = calcularKpis(cards, HOJE)
    expect(kpis.pendentes).toEqual({ n: 2, m2: 271.4 })
    // badge de contagem no header da coluna = mesmo nº do KPI
    const [pendente] = agruparKanban(cards, HOJE)
    expect(pendente.nCards).toBe(kpis.pendentes.n)
  })
})

// ─── Filtros e janela de finalizados ────────────────────────────────────────
describe('filtros', () => {
  const cards = [
    card({ numero: 13341, cliente: 'Jose de Arimateia', previsao: '2026-07-20', itens: [item({ produtoTipo: 'FORRO' })] }),
    card({ numero: 13400, cliente: 'Maria Souza', previsao: '2026-07-21', itens: [item({ produtoTipo: 'SANDUICHE' })] }),
  ]

  it('busca por nº do pedido ou nome do cliente no mesmo campo', () => {
    expect(filtrarCards(cards, { q: '13341' })).toHaveLength(1)
    expect(filtrarCards(cards, { q: 'maria' })).toHaveLength(1)
    expect(filtrarCards(cards, { q: 'nada' })).toHaveLength(0)
  })

  it('filtra por data prometida e por tipo', () => {
    expect(filtrarCards(cards, { data: '2026-07-20' })[0].numero).toBe(13341)
    expect(filtrarCards(cards, { tipo: 'SANDUICHE' })[0].numero).toBe(13400)
    expect(filtrarCards(cards, {})).toHaveLength(2)
  })

  it('janela de 7 dias esconde finalizado velho e mantém o recente', () => {
    const agora = Date.parse('2026-07-17T12:00:00Z')
    const lista = [
      card({ status: 'FINALIZADO', finalizadoTs: '2026-07-16T10:00:00Z' }),
      card({ status: 'FINALIZADO', finalizadoTs: '2026-07-01T10:00:00Z' }),
      card({ status: 'PENDENTE' }),
    ]
    const visiveis = janelaFinalizados(lista, agora)
    expect(visiveis).toHaveLength(2)
    expect(visiveis.some((c) => c.finalizadoTs === '2026-07-01T10:00:00Z')).toBe(false)
  })
})

// ─── Tags, categorias, máquinas, flag ───────────────────────────────────────
describe('tags e regras de destaque', () => {
  it('tag de cor aparece com cor OU pintura; COM FILME quando com_filme', () => {
    expect(tagsDoItem(item({ cor: 'PRETO' }))[0]).toEqual({ texto: 'PRETO', cor: '#262626' })
    expect(tagsDoItem(item({ pinturaFace: 'SUPERIOR', pinturaCor: 'Cerâmica' }))[0].texto).toBe('CERÂMICA')
    expect(tagsDoItem(item({ comFilme: true })).map((t) => t.texto)).toContain('COM FILME')
    expect(tagsDoItem(item())).toHaveLength(0)
  })

  it('regras_destaque: SEMPRE, COR=, COM_FILME, PINTURA; desconhecida não exibe', () => {
    const i = item({ cor: 'PRETO', comFilme: true })
    expect(avaliarRegraDestaque({ quando: 'SEMPRE', texto: 'ATENÇÃO' }, i)).toBe(true)
    expect(avaliarRegraDestaque({ quando: 'COR=PRETO', texto: 'PRETO EM CIMA' }, i)).toBe(true)
    expect(avaliarRegraDestaque({ quando: 'COR=BRANCO', texto: 'X' }, i)).toBe(false)
    expect(avaliarRegraDestaque({ quando: 'COM_FILME', texto: 'FILME' }, i)).toBe(true)
    expect(avaliarRegraDestaque({ quando: 'PINTURA', texto: 'X' }, i)).toBe(false)
    expect(avaliarRegraDestaque({ quando: 'INVENTADA', texto: 'X' }, i)).toBe(false)
    expect(avaliarRegraDestaque({ quando: 'SEMPRE' }, i)).toBe(false) // sem texto
  })

  it('categorias por tipo (pill do título e grupo de atrasados)', () => {
    expect(categoriaDoTipo('SANDUICHE')).toBe('SANDUICHE')
    expect(categoriaDoTipo('TRAPEZIO_40')).toBe('TRAPÉZIO 40')
    expect(grupoCategoria('OUTRO')).toBe('TELHAS SIMPLES')
  })

  it('máquinas sugeridas por tipo vêm primeiro', () => {
    const ordenadas = maquinasOrdenadas(
      [
        { id: 'm1', nome: 'Zipada', tipos: ['TRAPEZIO_40'] },
        { id: 'm2', nome: 'Forradeira', tipos: ['FORRO'] },
      ],
      ['FORRO'],
    )
    expect(ordenadas[0].id).toBe('m2')
    expect(ordenadas[0].sugerida).toBe(true)
    expect(ordenadas[1].sugerida).toBe(false)
  })

  it('EXPEDIÇÃO fica atrás da flag (decisão pendente do cliente)', () => {
    expect(EXPEDICAO_HABILITADA).toBe(false)
    expect(colunasDoBoard()).toEqual(['PENDENTE', 'EM_PRODUCAO', 'FINALIZADO'])
  })
})

// ─── Máquina pelo PERFIL vendido (08/08/2026) ───────────────────────────────

describe('a OP vai para a perfiladeira que a venda escolheu', () => {
  const FROTA: MaquinaCapaz[] = [
    { id: 'm25', nome: 'TM25/1020', ativo: true, tipos_produto: ['TRAPEZIO_25'], status_operacional: 'OPERANDO' },
    { id: 'm40', nome: 'TM40/980', ativo: true, tipos_produto: ['TRAPEZIO_40'], status_operacional: 'OPERANDO' },
    { id: 'm100', nome: 'TM100/952', ativo: true, tipos_produto: ['TRAPEZIO_100'], status_operacional: 'PARADA' },
    { id: 'velha', nome: 'TM17/980', ativo: false, tipos_produto: ['TRAPEZIO_17'], status_operacional: 'OPERANDO' },
  ]

  /**
   * 🔴 O ERRO QUE ISTO IMPEDE: o cadastro "Telha Termo" tem tipo TRAPEZIO_25,
   * então `escolherMaquina` mandava TODA telha termo para o TM25/1020 — mesmo
   * quando vendida em TM40/980. A fábrica rodaria o perfil errado.
   */
  it('vendeu TM40/980, a OP vai para o TM40/980 — não para o tipo do cadastro', () => {
    expect(maquinaDoPerfil('TM40/980', FROTA)?.id).toBe('m40')
    // O caminho antigo, pelo tipo do produto, mandaria para outra máquina.
    expect(escolherMaquina('TRAPEZIO_25', FROTA)?.id).toBe('m25')
  })

  it('não se importa com espaço nem caixa', () => {
    expect(maquinaDoPerfil('  tm40/980 ', FROTA)?.id).toBe('m40')
  })

  it('perfil parado NÃO cai no automático — é decisão do PCP', () => {
    expect(maquinaDoPerfil('TM100/952', FROTA)).toBeNull()
  })

  it('perfil desativado também não', () => {
    expect(maquinaDoPerfil('TM17/980', FROTA)).toBeNull()
  })

  it('sem perfil no item, quem responde é o tipo (pedido antigo e item livre)', () => {
    expect(maquinaDoPerfil(null, FROTA)).toBeNull()
    expect(maquinaDoPerfil('', FROTA)).toBeNull()
  })
})

describe('pedido liberado que não virou produção não pode sumir', () => {
  /**
   * 🔴 13/08/2026: o Rodrigo liberou o pedido 10043 e ele NÃO caiu no PCP.
   * `liberado_em` preenchido, `producao_gerada_em` nulo, zero OPs — e nenhuma
   * tela mostrava isso. O Kanban lê `toledo_ordens_producao`: pedido sem OP é
   * invisível por construção.
   *
   * O comercial acha que mandou para a fábrica. A fábrica não sabe que existe
   * venda. Ninguém está errado, e o pedido não anda.
   *
   * Rodrigo: "nenhuma etapa não pode falhar na lógica". Quando a corrente
   * arrebenta, ela tem que arrebentar À VISTA.
   */
  it('liberado e sem OP é pendência', () => {
    const r = pedidosSemProducao([
      { id: 'a', numero: 10043, liberado_em: '2026-08-13T12:17:00Z', producao_gerada_em: null, temOp: false },
    ])
    expect(r.map((p) => p.numero)).toEqual([10043])
  })

  it('liberado COM OP está no fluxo — não é pendência', () => {
    const r = pedidosSemProducao([
      { id: 'a', numero: 10001, liberado_em: '2026-08-04T18:50:00Z', producao_gerada_em: '2026-08-04T18:51:00Z', temOp: true },
    ])
    expect(r).toEqual([])
  })

  /** Orçamento não liberado ainda não deveria estar produzindo. */
  it('não liberado não é pendência', () => {
    const r = pedidosSemProducao([
      { id: 'a', numero: 10044, liberado_em: null, producao_gerada_em: null, temOp: false },
    ])
    expect(r).toEqual([])
  })

  /**
   * ⚠️ `producao_gerada_em` carimbado mas SEM OP é o caso mais traiçoeiro: o
   * sistema acha que já gerou e não tenta de novo, e a fábrica continua sem
   * ordem. Some do radar dos dois lados.
   */
  it('marcado como gerado mas sem OP nenhuma continua sendo pendência', () => {
    const r = pedidosSemProducao([
      { id: 'a', numero: 10045, liberado_em: '2026-08-13T10:00:00Z', producao_gerada_em: '2026-08-13T10:00:01Z', temOp: false },
    ])
    expect(r.map((p) => p.numero)).toEqual([10045])
  })

  it('mais antigo primeiro — é quem está esperando há mais tempo', () => {
    const r = pedidosSemProducao([
      { id: 'b', numero: 10050, liberado_em: '2026-08-13T12:00:00Z', producao_gerada_em: null, temOp: false },
      { id: 'a', numero: 10043, liberado_em: '2026-08-13T09:00:00Z', producao_gerada_em: null, temOp: false },
    ])
    expect(r.map((p) => p.numero)).toEqual([10043, 10050])
  })
})
