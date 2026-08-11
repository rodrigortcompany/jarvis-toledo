import { describe, it, expect } from 'vitest'
import {
  atividadesDoPeriodo,
  atividadesPorUsuarioEFunil,
  cicloDeVenda,
  negociosPorSituacao,
  desempenhoPorVendedora,
  faturamentoDoPeriodo,
  negociosQueAvancaram,
  perdasPorMotivo,
  progressaoDeNegocios,
  recortarPorVendedora,
  saudeDoFunil,
  taxaConversao,
  valorPorAtividadeGlobal,
  type AtividadeBI,
  type DadosDoFunil,
  type EventoEtapaBI,
  type LigacaoBI,
  type NegocioBI,
  type PedidoBI,
} from './painel-comercial'

const INI = new Date('2026-07-01T00:00:00-03:00').getTime()
const FIM = new Date('2026-08-01T00:00:00-03:00').getTime()
const dentro = '2026-07-15T10:00:00-03:00'
const fora = '2026-06-20T10:00:00-03:00'

describe('faturamento = PEDIDO LIBERADO, não "Ganho" no funil', () => {
  // 🔴 Decisão do Rodrigo (07/08/2026). A vendedora marca Ganho quando fecha; o
  // financeiro libera depois, e é a liberação que manda produzir.
  const pedidos: PedidoBI[] = [
    { id: 'a', valor_total: 10_000, liberado_em: dentro, vendedor_id: 'v1' },
    { id: 'b', valor_total: 5_000, liberado_em: dentro, vendedor_id: 'v2' },
    { id: 'c', valor_total: 99_000, liberado_em: null, vendedor_id: 'v1' }, // ganho, NÃO liberado
    { id: 'd', valor_total: 7_000, liberado_em: fora, vendedor_id: 'v1' },
  ]

  it('só entra o que foi liberado DENTRO do período', () => {
    const f = faturamentoDoPeriodo(pedidos, INI, FIM)
    expect(f.total).toBe(15_000)
    expect(f.pedidos).toBe(2)
  })

  it('pedido ganho e ainda NÃO liberado fica de fora — receita que pode não acontecer', () => {
    expect(faturamentoDoPeriodo(pedidos, INI, FIM).total).not.toBe(114_000)
  })

  it('ticket médio', () => {
    expect(faturamentoDoPeriodo(pedidos, INI, FIM).ticketMedio).toBe(7_500)
  })

  it('mês sem venda dá 0, nunca NaN', () => {
    const f = faturamentoDoPeriodo([], INI, FIM)
    expect(f.ticketMedio).toBe(0)
    expect(Number.isNaN(f.ticketMedio)).toBe(false)
  })
})

describe('faturamento usa a MESMA competência do DRE', () => {
  /**
   * 🔴 Duas regras para o mesmo mês é como o Kaique vê dois faturamentos.
   * O DRE atribui por `vendido_em ?? liberado_em ?? criado_em`.
   */
  const AGO = [Date.parse('2026-08-01T00:00:00-03:00'), Date.parse('2026-09-01T00:00:00-03:00')] as const
  const SET = [Date.parse('2026-09-01T00:00:00-03:00'), Date.parse('2026-10-01T00:00:00-03:00')] as const

  it('vendido em agosto e liberado em setembro cai em AGOSTO, como no DRE', () => {
    const p: PedidoBI = {
      id: '1', valor_total: 1000, vendedor_id: null,
      vendido_em: '2026-08-28T10:00:00-03:00',
      liberado_em: '2026-09-02T10:00:00-03:00',
    }
    expect(faturamentoDoPeriodo([p], AGO[0], AGO[1]).total).toBe(1000)
    expect(faturamentoDoPeriodo([p], SET[0], SET[1]).total).toBe(0)
  })

  it('sem vendido_em, a liberação manda — comportamento de hoje, preservado', () => {
    const p: PedidoBI = {
      id: '1', valor_total: 500, vendedor_id: null,
      vendido_em: null, liberado_em: '2026-08-10T10:00:00-03:00',
    }
    expect(faturamentoDoPeriodo([p], AGO[0], AGO[1]).total).toBe(500)
  })

  it('orçamento NÃO liberado nunca é receita, mesmo com vendido_em preenchido', () => {
    const p: PedidoBI = {
      id: '1', valor_total: 900, vendedor_id: null,
      vendido_em: '2026-08-05T10:00:00-03:00', liberado_em: null,
    }
    expect(faturamentoDoPeriodo([p], AGO[0], AGO[1]).total).toBe(0)
    expect(faturamentoDoPeriodo([p], AGO[0], AGO[1]).pedidos).toBe(0)
  })
})

describe('negócios por situação (o empilhado Aberto/Perdido/Ganho)', () => {
  const negs: NegocioBI[] = [
    { id: 'a', etapa: 'LEAD', vendedor_id: 'v1', valor_estimado: 10, criado_em: '2026-07-05T10:00:00-03:00' },
    { id: 'b', etapa: 'VENDIDO', vendedor_id: 'v1', valor_estimado: 20, criado_em: '2026-07-05T10:00:00-03:00', ganho_em: '2026-07-20T10:00:00-03:00' },
    { id: 'c', etapa: 'PERDIDO', vendedor_id: 'v1', valor_estimado: 30, criado_em: '2026-07-05T10:00:00-03:00', perdido_em: '2026-07-21T10:00:00-03:00' },
  ]

  it('aberto é FOTO de agora; ganho e perdido são do PERÍODO', () => {
    const r = negociosPorSituacao(negs, ['LEAD'], INI, FIM)
    expect(r).toEqual({ abertos: 1, ganhos: 1, perdidos: 1 })
  })

  /**
   * ⚠️ Fechado fora do período sai da contagem, mas NÃO volta para "aberto" —
   * ele não está aberto, está fechado em outro mês. Contá-lo como aberto faria
   * a barra crescer sozinha a cada mês que passa.
   */
  it('ganho em outro mês não vira aberto', () => {
    const r = negociosPorSituacao(negs, ['LEAD'], Date.parse('2026-09-01T00:00:00-03:00'), Date.parse('2026-10-01T00:00:00-03:00'))
    expect(r).toEqual({ abertos: 1, ganhos: 0, perdidos: 0 })
  })

  it('sem negócio nenhum não quebra', () => {
    expect(negociosPorSituacao([], [], INI, FIM)).toEqual({ abertos: 0, ganhos: 0, perdidos: 0 })
  })
})

describe('duração do negócio — até a etapa GANHO', () => {
  /**
   * 🔴 Pedido do Kaique (11/08/2026): "duração do negócio, em dias + horas, das
   * vendas ETAPA Ganho". É o "Duração do negócio" do Pipedrive.
   *
   * Antes media até a LIBERAÇÃO do pedido pelo financeiro. São coisas
   * diferentes: a vendedora fecha (Ganho) e o financeiro libera dias depois. O
   * tempo DELA acaba no Ganho — cobrar dela a espera do financeiro mediria o
   * trabalho de outra pessoa. E como só 1 pedido está liberado contra vários
   * negócios ganhos, a amostra antiga era quase sempre vazia.
   */
  it('mede da criação até o ganho, não até a liberação do pedido', () => {
    const negs: NegocioBI[] = [
      {
        id: 'n1', etapa: 'VENDIDO', vendedor_id: 'v1', valor_estimado: 100,
        criado_em: '2026-07-01T10:00:00-03:00',
        ganho_em: '2026-07-11T10:00:00-03:00', // 10 dias
      },
    ]
    const c = cicloDeVenda(negs, INI, FIM)
    expect(c.mediaDias).toBe(10)
    expect(c.amostra).toBe(1)
  })

  /** Negócio ganho conta mesmo SEM pedido — o Ganho é o marco, não o documento. */
  it('negócio ganho sem pedido entra na conta', () => {
    const negs: NegocioBI[] = [
      { id: 'n1', etapa: 'VENDIDO', vendedor_id: 'v1', valor_estimado: 100, criado_em: '2026-07-01T10:00:00-03:00', ganho_em: '2026-07-03T10:00:00-03:00' },
    ]
    expect(cicloDeVenda(negs, INI, FIM).amostra).toBe(1)
  })

  it('negócio ainda aberto não tem duração', () => {
    const negs: NegocioBI[] = [
      { id: 'n1', etapa: 'LEAD', vendedor_id: 'v1', valor_estimado: 100, criado_em: '2026-07-01T10:00:00-03:00' },
    ]
    expect(cicloDeVenda(negs, INI, FIM).amostra).toBe(0)
  })

  /** Fração de dia sobrevive — é dela que sai o "7 dias, 8 horas" da tela. */
  it('guarda a fração de dia, para a tela poder mostrar as horas', () => {
    const negs: NegocioBI[] = [
      { id: 'n1', etapa: 'VENDIDO', vendedor_id: 'v1', valor_estimado: 100, criado_em: '2026-07-01T00:00:00-03:00', ganho_em: '2026-07-08T08:00:00-03:00' },
    ]
    expect(cicloDeVenda(negs, INI, FIM).mediaDias).toBe(7.33)
  })
})

describe('duração do negócio — mediana e amostra', () => {
  it('média de dois negócios ganhos', () => {
    const negs: NegocioBI[] = [
      { id: 'n1', etapa: 'VENDIDO', vendedor_id: 'v1', valor_estimado: 100, criado_em: '2026-07-01T10:00:00-03:00', ganho_em: '2026-07-11T10:00:00-03:00' },
      { id: 'n2', etapa: 'VENDIDO', vendedor_id: 'v1', valor_estimado: 100, criado_em: '2026-07-10T10:00:00-03:00', ganho_em: '2026-07-12T10:00:00-03:00' },
    ]
    const c = cicloDeVenda(negs, INI, FIM)
    expect(c.mediaDias).toBe(6) // (10 + 2) / 2
    expect(c.amostra).toBe(2)
  })

  it('a MEDIANA resiste ao negócio parado seis meses que distorce a média', () => {
    const negs: NegocioBI[] = [1, 2, 3, 180].map((d, i) => ({
      id: `n${i}`, etapa: 'VENDIDO', vendedor_id: 'v1', valor_estimado: 100,
      criado_em: new Date(new Date('2026-07-20T10:00:00-03:00').getTime() - d * 86_400_000).toISOString(),
      ganho_em: '2026-07-20T10:00:00-03:00',
    }))
    const c = cicloDeVenda(negs, INI, FIM)
    expect(c.mediaDias).toBeGreaterThan(40)
    expect(c.medianaDias).toBeLessThan(5)
  })

  it('sem venda no período não inventa número', () => {
    expect(cicloDeVenda([], INI, FIM)).toEqual({ mediaDias: 0, medianaDias: 0, amostra: 0 })
  })

  /** Ganho fora do período não entra — o recorte é a data do GANHO. */
  it('ganho em outro mês fica de fora', () => {
    const negs: NegocioBI[] = [
      { id: 'n1', etapa: 'VENDIDO', vendedor_id: 'v1', valor_estimado: 100, criado_em: '2026-07-01T10:00:00-03:00', ganho_em: '2026-08-20T10:00:00-03:00' },
    ]
    expect(cicloDeVenda(negs, INI, FIM).amostra).toBe(0)
  })
})

describe('saúde do funil é FOTO, não acumulado', () => {
  const negs: NegocioBI[] = [
    { id: '1', etapa: 'LEAD', vendedor_id: 'v1', valor_estimado: 1000, criado_em: dentro },
    { id: '2', etapa: 'LEAD', vendedor_id: 'v1', valor_estimado: 2000, criado_em: dentro },
    { id: '3', etapa: 'ORCAMENTO', vendedor_id: 'v1', valor_estimado: 5000, criado_em: dentro },
    { id: '4', etapa: 'VENDIDO', vendedor_id: 'v1', valor_estimado: 9000, criado_em: dentro, ganho_em: dentro },
  ]

  it('só conta quem está ABERTO — ganho e perdido saíram do funil', () => {
    const s = saudeDoFunil(negs, ['LEAD', 'ORCAMENTO'])
    expect(s.find((x) => x.etapa === 'LEAD')).toMatchObject({ negocios: 2, valor: 3000 })
    expect(s.reduce((a, x) => a + x.negocios, 0)).toBe(3)
  })

  it('as fatias somam 100%', () => {
    const s = saudeDoFunil(negs, ['LEAD', 'ORCAMENTO'])
    expect(Math.round(s.reduce((a, x) => a + x.fatia, 0))).toBe(100)
  })

  it('conversão = ganhos ÷ fechados, e NUNCA passa de 100%', () => {
    expect(taxaConversao(negs, INI, FIM)).toBe(100) // 1 ganho, 0 perdido
    const comPerda = [...negs, { id: '5', etapa: 'PERDIDO', vendedor_id: 'v1', valor_estimado: 0, criado_em: dentro, perdido_em: dentro }]
    expect(taxaConversao(comPerda, INI, FIM)).toBe(50)
  })

  /**
   * 🔴 SEM NEGÓCIO FECHADO NÃO HÁ TAXA — devolve `null`, não 0.
   *
   * O comentário da função já dizia isso desde 07/08 ("0% mentiria dizendo que
   * ninguém converteu") e o código devolvia 0 assim mesmo. Num mês em que nada
   * fechou, a tela estampava "0% de conversão", que lê como time que trabalhou
   * e não vendeu — quando a verdade é que não houve o que medir.
   *
   * Mesmo princípio de `valorPorAtividadeGlobal`: "não dá para dividir" é
   * diferente de "deu zero".
   */
  it('sem negócio fechado devolve null, não 0', () => {
    expect(taxaConversao([], INI, FIM)).toBeNull()
    // Negócio ABERTO não é fechado — continua sem base para a taxa.
    const soAberto: NegocioBI[] = [{ id: 'x', etapa: 'LEAD', vendedor_id: 'v1', valor_estimado: 10, criado_em: dentro }]
    expect(taxaConversao(soAberto, INI, FIM)).toBeNull()
  })

  /** Zero de verdade continua zero: fechou e nenhum foi ganho. */
  it('perdeu todos é 0%, não null — aí houve o que medir', () => {
    const soPerda: NegocioBI[] = [
      { id: 'p', etapa: 'PERDIDO', vendedor_id: 'v1', valor_estimado: 10, criado_em: dentro, perdido_em: dentro },
    ]
    expect(taxaConversao(soPerda, INI, FIM)).toBe(0)
  })

  it('a conversão da vendedora segue a mesma regra', () => {
    // Vendedora sem nada fechado no período: null, não 0.
    const semFecho: NegocioBI[] = [{ id: 'a', etapa: 'LEAD', vendedor_id: 'v9', valor_estimado: 10, criado_em: dentro }]
    expect(desempenhoPorVendedora(semFecho, [], [], INI, FIM)[0].conversao).toBeNull()
  })
})

describe('motivo de perda', () => {
  it('perda SEM motivo vira "Sem motivo informado", não some', () => {
    // É justamente o buraco que o gestor precisa enxergar para cobrar.
    const negs: NegocioBI[] = [
      { id: '1', etapa: 'PERDIDO', vendedor_id: 'v1', valor_estimado: 100, criado_em: dentro, perdido_em: dentro, motivo_perda: 'PRECO' },
      { id: '2', etapa: 'PERDIDO', vendedor_id: 'v1', valor_estimado: 200, criado_em: dentro, perdido_em: dentro, motivo_perda: null },
    ]
    const p = perdasPorMotivo(negs, INI, FIM)
    expect(p.map((x) => x.motivo)).toContain('Sem motivo informado')
    expect(p.reduce((a, x) => a + x.negocios, 0)).toBe(2)
  })
})

describe('desempenho por vendedora', () => {
  it('faturamento por atividade mostra quanto vale cada toque', () => {
    const negs: NegocioBI[] = [{ id: '1', etapa: 'VENDIDO', vendedor_id: 'v1', valor_estimado: 0, criado_em: dentro, ganho_em: dentro }]
    const peds: PedidoBI[] = [{ id: 'p', valor_total: 10_000, liberado_em: dentro, vendedor_id: 'v1' }]
    const ativ = Array.from({ length: 4 }, () => ({ usuario_id: 'v1', tipo: 'TAREFA', concluida: true, ts: dentro }))
    const d = desempenhoPorVendedora(negs, peds, ativ, INI, FIM)[0]
    expect(d.faturado).toBe(10_000)
    expect(d.atividades).toBe(4)
    expect(d.valorPorAtividade).toBe(2_500)
  })

  it('sem atividade não divide por zero', () => {
    const peds: PedidoBI[] = [{ id: 'p', valor_total: 10_000, liberado_em: dentro, vendedor_id: 'v1' }]
    expect(desempenhoPorVendedora([], peds, [], INI, FIM)[0].valorPorAtividade).toBe(0)
  })

  it('a soma do faturado por vendedora fecha com o total do painel — consistência interna', () => {
    /**
     * 🔴 Agora que faturamentoDoPeriodo usa noPeriodo (competência do DRE),
     * desempenhoPorVendedora precisa usar a mesma regra. Senão o Kaique vê
     * dois números diferentes na MESMA tela: total vs. soma por vendedora.
     */
    const AGO = [Date.parse('2026-08-01T00:00:00-03:00'), Date.parse('2026-09-01T00:00:00-03:00')] as const
    const pedidos: PedidoBI[] = [
      { id: '1', valor_total: 1000, vendedor_id: 'v1', vendido_em: '2026-08-28T10:00:00-03:00', liberado_em: '2026-09-02T10:00:00-03:00' },
      { id: '2', valor_total: 500, vendedor_id: 'v2', vendido_em: null, liberado_em: '2026-08-10T10:00:00-03:00' },
    ]
    const total = faturamentoDoPeriodo(pedidos, AGO[0], AGO[1]).total
    const somaPorVendedora = desempenhoPorVendedora([], pedidos, [], AGO[0], AGO[1]).reduce((a, d) => a + d.faturado, 0)
    expect(somaPorVendedora).toBe(total)
  })
})

describe('atividades concluídas e planejadas', () => {
  it('separa por tipo, como no print', () => {
    const a = atividadesDoPeriodo(
      [
        { usuario_id: 'v1', tipo: 'CHAMADA', concluida: true, ts: dentro },
        { usuario_id: 'v1', tipo: 'CHAMADA', concluida: false, ts: dentro },
        { usuario_id: 'v1', tipo: 'TAREFA', concluida: true, ts: dentro },
        { usuario_id: 'v1', tipo: 'TAREFA', concluida: true, ts: fora },
      ],
      [],
      INI, FIM,
    )
    expect(a.concluidas).toBe(2)
    expect(a.planejadas).toBe(1)
    expect(a.porTipo.find((x) => x.tipo === 'CHAMADA')).toEqual({ tipo: 'CHAMADA', concluidas: 1, planejadas: 1 })
  })
})

describe('R$ por atividade', () => {
  it('divide o faturamento pelas atividades realizadas', () => {
    expect(valorPorAtividadeGlobal(30000, 60)).toBe(500)
  })

  /**
   * ⚠️ `null`, não zero e não Infinity. "Não dá para dividir" é uma resposta
   * diferente de "cada atividade vale nada" — e a tela precisa poder mostrar
   * "sem atividade no período" em vez de R$ 0,00.
   */
  it('sem atividade, devolve null', () => {
    expect(valorPorAtividadeGlobal(30000, 0)).toBeNull()
    expect(valorPorAtividadeGlobal(30000, -3)).toBeNull()
    expect(valorPorAtividadeGlobal(30000, Number.NaN)).toBeNull()
  })

  it('mês sem faturamento vale zero por atividade, e isso é um número real', () => {
    expect(valorPorAtividadeGlobal(0, 40)).toBe(0)
  })

  it('arredonda em centavos', () => {
    expect(valorPorAtividadeGlobal(1000, 3)).toBe(333.33)
  })
})

describe('progressão e avanço', () => {
  const ORDEM = ['LEAD', 'PROSPECTANDO', 'ORCAMENTO', 'NEGOCIACAO', 'VENDIDO']

  it('progressão conta PASSAGENS — um negócio em cinco etapas conta cinco vezes', () => {
    const ev = [
      { entidade_id: 'n1', de: 'LEAD', para: 'PROSPECTANDO', ts: dentro },
      { entidade_id: 'n1', de: 'PROSPECTANDO', para: 'ORCAMENTO', ts: dentro },
      { entidade_id: 'n2', de: 'LEAD', para: 'PROSPECTANDO', ts: dentro },
    ]
    const p = progressaoDeNegocios(ev, INI, FIM)
    expect(p.find((x) => x.etapa === 'PROSPECTANDO')?.vezes).toBe(2)
    expect(p.reduce((a, x) => a + x.vezes, 0)).toBe(3)
  })

  it('avanço conta NEGÓCIOS, uma vez cada, por mais etapas que percorra', () => {
    const ev = [
      { entidade_id: 'n1', de: 'LEAD', para: 'PROSPECTANDO', ts: dentro },
      { entidade_id: 'n1', de: 'PROSPECTANDO', para: 'ORCAMENTO', ts: dentro },
    ]
    expect(negociosQueAvancaram(ev, ORDEM, INI, FIM)).toBe(1)
  })

  it('🔴 RETROCEDER NÃO É AVANÇO — nem perder', () => {
    // Sem isto, arrastar um card para trás inflaria o relatório.
    const ev = [
      { entidade_id: 'n1', de: 'ORCAMENTO', para: 'LEAD', ts: dentro },
      { entidade_id: 'n2', de: 'ORCAMENTO', para: 'PERDIDO', ts: dentro },
    ]
    expect(negociosQueAvancaram(ev, ORDEM, INI, FIM)).toBe(0)
  })

  it('fora do período não conta', () => {
    const ev = [{ entidade_id: 'n1', de: 'LEAD', para: 'ORCAMENTO', ts: fora }]
    expect(negociosQueAvancaram(ev, ORDEM, INI, FIM)).toBe(0)
    expect(progressaoDeNegocios(ev, INI, FIM)).toEqual([])
  })
})

describe('atividades por usuário e por funil', () => {
  const INI = Date.parse('2026-08-01T00:00:00-03:00')
  const FIM = Date.parse('2026-09-01T00:00:00-03:00')

  const NEGOCIOS: NegocioBI[] = [
    { id: 'n1', etapa: 'LEAD', vendedor_id: 'u1', valor_estimado: 0, criado_em: '2026-08-01T09:00:00-03:00', tipo_funil: 'NOVO' },
    { id: 'n2', etapa: 'LEAD', vendedor_id: 'u1', valor_estimado: 0, criado_em: '2026-08-01T09:00:00-03:00', tipo_funil: 'RECORRENCIA' },
  ]
  const at = (usuario_id: string | null, negocio_id: string | null, concluida: boolean): AtividadeBI => ({
    usuario_id, negocio_id, tipo: 'LIGACAO', concluida, ts: '2026-08-10T10:00:00-03:00',
  })

  it('separa a mesma pessoa por tipo de funil', () => {
    const r = atividadesPorUsuarioEFunil(
      [at('u1', 'n1', true), at('u1', 'n1', true), at('u1', 'n2', true)],
      NEGOCIOS, INI, FIM,
    )
    expect(r).toEqual([
      { usuario_id: 'u1', funil: 'NOVO', concluidas: 2, planejadas: 0 },
      { usuario_id: 'u1', funil: 'RECORRENCIA', concluidas: 1, planejadas: 0 },
    ])
  })

  it('conta concluída e planejada separadamente', () => {
    const r = atividadesPorUsuarioEFunil([at('u1', 'n1', true), at('u1', 'n1', false)], NEGOCIOS, INI, FIM)
    expect(r[0]).toEqual({ usuario_id: 'u1', funil: 'NOVO', concluidas: 1, planejadas: 1 })
  })

  /**
   * ⚠️ Atividade órfã não pode sumir da conta. Ela existe, alguém gastou tempo
   * nela — some do relatório é pior que aparecer num balde chamado SEM FUNIL.
   */
  it('atividade sem negócio e sem dono aparece, num balde próprio', () => {
    const r = atividadesPorUsuarioEFunil([at(null, null, true)], NEGOCIOS, INI, FIM)
    expect(r).toEqual([{ usuario_id: 'SEM DONO', funil: 'SEM FUNIL', concluidas: 1, planejadas: 0 }])
  })

  it('atividade fora do período não entra', () => {
    const fora: AtividadeBI = { usuario_id: 'u1', negocio_id: 'n1', tipo: 'LIGACAO', concluida: true, ts: '2026-07-10T10:00:00-03:00' }
    expect(atividadesPorUsuarioEFunil([fora], NEGOCIOS, INI, FIM)).toEqual([])
  })
})

describe('atividade verificável × marcada à mão', () => {
  const INI = Date.parse('2026-08-01T00:00:00-03:00')
  const FIM = Date.parse('2026-09-01T00:00:00-03:00')
  const noPrazo = '2026-08-10T10:00:00-03:00'

  const manual = (concluida: boolean): AtividadeBI => ({ usuario_id: 'u1', tipo: 'WHATSAPP', concluida, ts: noPrazo })
  const ligacao = (duracao_seg: number | null): LigacaoBI => ({ usuario_id: 'u1', duracao_seg, ts: noPrazo })

  it('ligação com duração é verificável; tarefa marcada é manual', () => {
    const r = atividadesDoPeriodo([manual(true), manual(true)], [ligacao(42)], INI, FIM)
    expect(r.concluidas).toBe(2)
    expect(r.verificaveis).toBe(1)
    expect(r.totalRealizado).toBe(3)
  })

  /**
   * ⚠️ Ligação que não completou não é atividade verificada — é tentativa.
   * Contar como feita seria o mesmo vício que ela existe para denunciar.
   */
  it('ligação sem duração não conta como verificável', () => {
    const r = atividadesDoPeriodo([], [ligacao(0), ligacao(null)], INI, FIM)
    expect(r.verificaveis).toBe(0)
    expect(r.totalRealizado).toBe(0)
  })

  it('ligação fora do período não entra', () => {
    const velha: LigacaoBI = { usuario_id: 'u1', duracao_seg: 60, ts: '2026-07-01T10:00:00-03:00' }
    expect(atividadesDoPeriodo([], [velha], INI, FIM).verificaveis).toBe(0)
  })

  it('o que já funcionava continua: planejadas e quebra por tipo', () => {
    const r = atividadesDoPeriodo([manual(true), manual(false)], [], INI, FIM)
    expect(r.concluidas).toBe(1)
    expect(r.planejadas).toBe(1)
    expect(r.porTipo).toEqual([{ tipo: 'WHATSAPP', concluidas: 1, planejadas: 1 }])
  })
})

describe('recortarPorVendedora — várias vendedoras de uma vez', () => {
  /**
   * 🔴 Pedido do Rodrigo (11/08/2026): "possibilidade de selecionar por
   * vendedoras (1 ou mais). E todos os filtros abaixo são filtrados."
   *
   * ⚠️ LISTA VAZIA É "TODAS", não "nenhuma". O filtro nasce sem marcação e o
   * padrão é a empresa inteira — tratar `[]` como "nenhuma vendedora" zeraria a
   * tela no primeiro carregamento e pareceria bug.
   */
  const negocios: NegocioBI[] = [
    { id: 'n1', etapa: 'LEAD', vendedor_id: 'v1', valor_estimado: 100, criado_em: dentro },
    { id: 'n2', etapa: 'LEAD', vendedor_id: 'v2', valor_estimado: 200, criado_em: dentro },
    { id: 'n3', etapa: 'LEAD', vendedor_id: 'v3', valor_estimado: 300, criado_em: dentro },
    { id: 'n4', etapa: 'LEAD', vendedor_id: null, valor_estimado: 400, criado_em: dentro }, // órfão
  ]
  const eventos: EventoEtapaBI[] = [
    { entidade_id: 'n1', de: null, para: 'LEAD', ts: dentro },
    { entidade_id: 'n2', de: null, para: 'LEAD', ts: dentro },
    { entidade_id: 'n3', de: null, para: 'LEAD', ts: dentro },
  ]
  const base: DadosDoFunil = {
    negocios,
    pedidos: [
      { id: 'p1', valor_total: 10, liberado_em: dentro, vendedor_id: 'v1' },
      { id: 'p2', valor_total: 20, liberado_em: dentro, vendedor_id: 'v2' },
      { id: 'p3', valor_total: 30, liberado_em: dentro, vendedor_id: 'v3' },
    ],
    atividades: [
      { usuario_id: 'v1', tipo: 'WHATSAPP', concluida: true, ts: dentro },
      { usuario_id: 'v2', tipo: 'WHATSAPP', concluida: true, ts: dentro },
      { usuario_id: 'v3', tipo: 'WHATSAPP', concluida: true, ts: dentro },
    ],
    ligacoes: [
      { usuario_id: 'v1', duracao_seg: 60, ts: dentro },
      { usuario_id: 'v3', duracao_seg: 60, ts: dentro },
    ],
    eventos,
  }

  it('duas vendedoras trazem as duas, e só elas', () => {
    const r = recortarPorVendedora(base, ['v1', 'v2'])
    expect(r.negocios.map((x) => x.id)).toEqual(['n1', 'n2'])
    expect(r.pedidos.map((x) => x.id)).toEqual(['p1', 'p2'])
    expect(r.atividades).toHaveLength(2)
    expect(r.ligacoes).toHaveLength(1) // v2 não tem ligação
  })

  /** O evento acompanha o negócio — é a única lista sem campo de pessoa. */
  it('o evento acompanha os negócios das selecionadas', () => {
    const r = recortarPorVendedora(base, ['v1', 'v3'])
    expect(r.eventos.map((e) => e.entidade_id)).toEqual(['n1', 'n3'])
  })

  it('lista vazia é TODAS, inclusive o órfão', () => {
    const r = recortarPorVendedora(base, [])
    expect(r.negocios).toHaveLength(4)
  })

  it('null continua sendo TODAS', () => {
    expect(recortarPorVendedora(base, null).negocios).toHaveLength(4)
  })

  it('uma só se comporta como antes', () => {
    const r = recortarPorVendedora(base, ['v2'])
    expect(r.negocios.map((x) => x.id)).toEqual(['n2'])
  })

  it('id que não existe devolve tudo vazio, sem quebrar', () => {
    const r = recortarPorVendedora(base, ['fantasma'])
    expect(r.negocios).toHaveLength(0)
    expect(r.eventos).toHaveLength(0)
  })
})

describe('recortarPorVendedora — a carteira aplicada uma vez, antes dos 12 indicadores', () => {
  // v1 = Vera, v2 = Ju. `null` no campo de ligação representa registro órfão
  // (negócio sem vendedor, atividade sem dono) — não é de ninguém.
  const negocios: NegocioBI[] = [
    { id: 'n1', etapa: 'LEAD', vendedor_id: 'v1', valor_estimado: 100, criado_em: dentro },
    { id: 'n2', etapa: 'LEAD', vendedor_id: 'v2', valor_estimado: 200, criado_em: dentro },
    { id: 'n3', etapa: 'LEAD', vendedor_id: null, valor_estimado: 300, criado_em: dentro }, // órfão
  ]
  const pedidos: PedidoBI[] = [
    { id: 'p1', valor_total: 1_000, liberado_em: dentro, vendedor_id: 'v1' },
    { id: 'p2', valor_total: 2_000, liberado_em: dentro, vendedor_id: 'v2' },
    { id: 'p3', valor_total: 3_000, liberado_em: dentro, vendedor_id: null }, // órfão
  ]
  const atividades: AtividadeBI[] = [
    { usuario_id: 'v1', tipo: 'TAREFA', concluida: true, ts: dentro },
    { usuario_id: 'v2', tipo: 'TAREFA', concluida: true, ts: dentro },
    { usuario_id: null, tipo: 'TAREFA', concluida: true, ts: dentro }, // órfã
  ]
  const ligacoes: LigacaoBI[] = [
    { usuario_id: 'v1', duracao_seg: 30, ts: dentro },
    { usuario_id: 'v2', duracao_seg: 45, ts: dentro },
    { usuario_id: null, duracao_seg: 60, ts: dentro }, // órfã
  ]
  // Eventos NÃO têm vendedor — `entidade_id` aponta pro negócio (n1 é do v1,
  // n2 é do v2, n3 é órfão). 'nX' não é id de negócio nenhum.
  const eventos: EventoEtapaBI[] = [
    { entidade_id: 'n1', de: null, para: 'LEAD', ts: dentro },
    { entidade_id: 'n2', de: null, para: 'LEAD', ts: dentro },
    { entidade_id: 'n3', de: null, para: 'LEAD', ts: dentro },
    { entidade_id: 'nX', de: null, para: 'LEAD', ts: dentro },
  ]
  const dados: DadosDoFunil = { negocios, pedidos, atividades, ligacoes, eventos }

  it('recorte por uma vendedora traz só o que é dela, nas cinco listas', () => {
    const r = recortarPorVendedora(dados, 'v1')
    expect(r.negocios).toEqual([negocios[0]])
    expect(r.pedidos).toEqual([pedidos[0]])
    expect(r.atividades).toEqual([atividades[0]])
    expect(r.ligacoes).toEqual([ligacoes[0]])
  })

  /**
   * 🔴 O TESTE QUE MAIS IMPORTA: evento não tem `vendedor_id` — ele se liga
   * pelo `entidade_id`, que é o id do NEGÓCIO. Um recorte ingênuo (por exemplo,
   * checar algum campo que não existe em EventoEtapaBI e deixar passar tudo)
   * vazaria a progressão de etapa da carteira da colega. O evento só pode
   * sobreviver ao recorte se o negócio dono dele sobreviveu.
   */
  it('o evento acompanha o negócio — evento de negócio de OUTRA vendedora não entra', () => {
    const r = recortarPorVendedora(dados, 'v1')
    expect(r.eventos).toEqual([eventos[0]]) // só o evento de n1 (do v1)
    expect(r.eventos.some((e) => e.entidade_id === 'n2')).toBe(false) // negócio da Ju
    expect(r.eventos.some((e) => e.entidade_id === 'n3')).toBe(false) // negócio órfão
    expect(r.eventos.some((e) => e.entidade_id === 'nX')).toBe(false) // não é negócio de ninguém
  })

  /**
   * ⚠️ `null` = gestão. O órfão (sem vendedor/sem dono) TEM que continuar
   * aparecendo aqui — é o modo gestão que existe para achar esse trabalho sem
   * dono e atribuir a alguém. Escondê-lo seria o mesmo vazamento ao contrário.
   */
  it('null devolve tudo, inclusive os registros órfãos — é o modo gestão', () => {
    const r = recortarPorVendedora(dados, null)
    expect(r.negocios).toEqual(negocios)
    expect(r.pedidos).toEqual(pedidos)
    expect(r.atividades).toEqual(atividades)
    expect(r.ligacoes).toEqual(ligacoes)
    expect(r.eventos).toEqual(eventos)
    // "mesma referência é aceitável; não copie à toa"
    expect(r.negocios).toBe(negocios)
    expect(r.eventos).toBe(eventos)
  })

  it('id que não bate com ninguém devolve tudo vazio, sem lançar', () => {
    expect(() => recortarPorVendedora(dados, 'v-fantasma')).not.toThrow()
    const r = recortarPorVendedora(dados, 'v-fantasma')
    expect(r).toEqual({ negocios: [], pedidos: [], atividades: [], ligacoes: [], eventos: [] })
  })
})
