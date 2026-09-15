import { describe, it, expect } from 'vitest'
import {
  sugerirVeiculo,
  chaveCidade,
  ehRetirada,
  pedidoProntoParaCarga,
  pedidosProntosParaCarregar,
  motivoDeRecusaNaCarga,
  comPedidosSemProducao,
  pedidosComProducaoPronta,
  type VeiculoCapacidade,
} from './carga'

const frota: VeiculoCapacidade[] = [
  { id: 'p', identificacao: 'Toco', capacidadeKg: 4000 },
  { id: 'm', identificacao: 'Truck', capacidadeKg: 12000 },
  { id: 'g', identificacao: 'Carreta', capacidadeKg: 27000 },
]

describe('sugerirVeiculo', () => {
  it('escolhe o MENOR que comporta o peso', () => {
    expect(sugerirVeiculo(3500, frota)?.veiculo.identificacao).toBe('Toco')
    expect(sugerirVeiculo(9000, frota)).toMatchObject({ veiculo: { identificacao: 'Truck' }, cabe: true })
  })
  it('se nada comporta, sugere o MAIOR (vai dividir)', () => {
    expect(sugerirVeiculo(30000, frota)).toMatchObject({ veiculo: { identificacao: 'Carreta' }, cabe: false })
  })
  it('sem capacidade cadastrada → 1º veículo, cabe=false', () => {
    const r = sugerirVeiculo(5000, [{ id: 'x', identificacao: 'Sem cap', capacidadeKg: null }])
    expect(r).toMatchObject({ veiculo: { identificacao: 'Sem cap' }, cabe: false })
  })
  it('sem frota → null', () => {
    expect(sugerirVeiculo(1000, [])).toBeNull()
  })
})

describe('chaveCidade', () => {
  it('normaliza e trata vazio', () => {
    expect(chaveCidade(' Ribeirão Preto ')).toBe('RIBEIRÃO PRETO')
    expect(chaveCidade(null)).toBe('SEM CIDADE')
    expect(chaveCidade('')).toBe('SEM CIDADE')
  })
})

describe('pedidoProntoParaCarga — meio pedido não sobe no caminhão', () => {
  it('todas finalizadas: pronto', () => {
    expect(pedidoProntoParaCarga(['FINALIZADO', 'FINALIZADO'])).toBe(true)
  })

  it('UMA finalizada e outra em produção: NÃO está pronto (era o bug do meio pedido)', () => {
    expect(pedidoProntoParaCarga(['FINALIZADO', 'EM_PRODUCAO'])).toBe(false)
    expect(pedidoProntoParaCarga(['FINALIZADO', 'PENDENTE'])).toBe(false)
  })

  it('OP cancelada não prende o pedido fora da carga', () => {
    expect(pedidoProntoParaCarga(['FINALIZADO', 'CANCELADO'])).toBe(true)
  })

  it('só cancelada não é pronto — não há o que entregar', () => {
    expect(pedidoProntoParaCarga(['CANCELADO'])).toBe(false)
  })

  it('sem OP nenhuma não é pronto (nada foi produzido)', () => {
    expect(pedidoProntoParaCarga([])).toBe(false)
  })
})

describe('quem retira na fábrica não entra na fila do caminhão', () => {
  /**
   * 🔴 Auditoria de 11/08/2026, reproduzida com escrita real no banco.
   *
   * `alocarPedidoEmCarga` nunca lia campo de retirada nenhum. Pedido de retirada
   * não grava endereço (por regra), então caía no balde `[AUTO:SEM CIDADE]` em
   * status MONTANDO, esperando um caminhão que não vem — e a régua do romaneio
   * não tem atalho (MONTANDO → CARREGANDO → EM_ROTA → ENTREGUE, sem pular).
   * O pedido ficava preso para sempre, a menos que alguém fingisse um frete.
   *
   * ⚠️ SÃO DOIS CAMPOS, e eles nascem DESSINCRONIZADOS: `cliente_retira` é o que
   * a venda marca; `retirada_cliente` é o que o PCP marca ao programar. Criar o
   * pedido com um NÃO preenche o outro. Por isso a leitura é fail-safe: se
   * QUALQUER um dos dois diz retirada, não se manda caminhão. O erro de não
   * mandar caminhão para quem queria entrega aparece na hora (o cliente cobra);
   * o de mandar caminhão para quem ia buscar prende o pedido em silêncio.
   */
  it('a venda marcou retirada', () => {
    expect(ehRetirada({ cliente_retira: true, retirada_cliente: false })).toBe(true)
  })

  it('só o PCP marcou retirada — vale igual', () => {
    expect(ehRetirada({ cliente_retira: false, retirada_cliente: true })).toBe(true)
  })

  it('ninguém marcou: é entrega, e o caminhão vai', () => {
    expect(ehRetirada({ cliente_retira: false, retirada_cliente: false })).toBe(false)
  })

  it('campo ausente ou nulo não vira retirada por engano', () => {
    expect(ehRetirada({})).toBe(false)
    expect(ehRetirada({ cliente_retira: null, retirada_cliente: null })).toBe(false)
  })
})

// 🔴 O PORTÃO DO LADO DA ESCRITA (auditoria 21/08/2026). A regra existia e as
// LEITURAS a usavam; quem escrevia em `toledo_romaneio_pedidos` não. Estes
// testes travam a decisão que `criarRomaneio`/`adicionarPedidoRomaneio` agora
// consultam antes de inserir.
describe('motivoDeRecusaNaCarga', () => {
  const entrega = { cliente_retira: false, retirada_cliente: false }

  it('pedido inteiro finalizado passa', () => {
    expect(motivoDeRecusaNaCarga(entrega, ['FINALIZADO', 'FINALIZADO'])).toBeNull()
  })

  it('🔴 UMA parte ainda na máquina RECUSA — é o meio pedido no caminhão', () => {
    expect(motivoDeRecusaNaCarga(entrega, ['FINALIZADO', 'EM_PRODUCAO'])).toBe('PRODUCAO_EM_ANDAMENTO')
  })

  it('pedido que nunca foi para produção recusa por outro motivo', () => {
    expect(motivoDeRecusaNaCarga(entrega, [])).toBe('SEM_OP')
  })

  it('OP cancelada não segura o pedido, mas sozinha não o libera', () => {
    expect(motivoDeRecusaNaCarga(entrega, ['FINALIZADO', 'CANCELADO'])).toBeNull()
    expect(motivoDeRecusaNaCarga(entrega, ['CANCELADO'])).toBe('SEM_OP')
  })

  it('🔴 retirada vence até com a produção pronta — não sobe em caminhão', () => {
    expect(motivoDeRecusaNaCarga({ cliente_retira: true }, ['FINALIZADO'])).toBe('E_RETIRADA')
    expect(motivoDeRecusaNaCarga({ retirada_cliente: true }, ['FINALIZADO'])).toBe('E_RETIRADA')
  })

  it('concorda com pedidoProntoParaCarga em todo caso de entrega', () => {
    for (const st of [[], ['FINALIZADO'], ['EM_PRODUCAO'], ['FINALIZADO', 'CANCELADO'], ['CANCELADO'], ['FINALIZADO', 'PENDENTE']]) {
      expect(motivoDeRecusaNaCarga(entrega, st) === null).toBe(pedidoProntoParaCarga(st))
    }
  })
})

// ── PRONTOS PARA CARREGAR — a conta que a tela de Carregamento e a parede da TV
// dividem (onda final do Painel TV, 13/09/2026).
//
// 🔴 POR QUE EXISTE: a parede contava "aguardando carga" como todo pedido
// LIBERADO sem caminhão — inclusive o que ainda estava na máquina. No mesmo dia,
// a TV dizia 1 e a tela de Carregamento dizia 0 prontos. Duas verdades para a
// mesma pergunta. A regra saiu de dentro de `listarPedidosProntos` (logistica/
// dados.ts) para cá, e as duas portas passam por ela.
describe('pedidosProntosParaCarregar — a mesma conta da tela de Carregamento', () => {
  const entrega = (id: string) => ({ id, cliente_retira: false, retirada_cliente: false })
  const op = (pedido_id: string, status: string) => ({ pedido_id, status })
  const vinculo = (pedido_id: string, status: string | null, romaneio_id = `rom-${pedido_id}-${status}`) => ({
    pedido_id,
    romaneio_id,
    romaneio: status ? { status } : null,
  })
  const ids = (xs: { id: string }[]) => xs.map((p) => p.id)

  it('🔴 pedido liberado ainda em produção NÃO conta — era o "aguardando carga" que mentia', () => {
    const r = pedidosProntosParaCarregar({
      pedidos: [entrega('na-maquina'), entrega('meio-pedido'), entrega('sem-op')],
      ops: [op('na-maquina', 'EM_PRODUCAO'), op('meio-pedido', 'FINALIZADO'), op('meio-pedido', 'PENDENTE')],
      vinculos: [],
    })
    expect(ids(r)).toEqual([])
  })

  it('pronto e sem carga conta; OP cancelada não prende o pedido', () => {
    const r = pedidosProntosParaCarregar({
      pedidos: [entrega('pronto'), entrega('com-cancelada')],
      ops: [op('pronto', 'FINALIZADO'), op('com-cancelada', 'FINALIZADO'), op('com-cancelada', 'CANCELADO')],
      vinculos: [],
    })
    expect(ids(r)).toEqual(['pronto', 'com-cancelada'])
  })

  it('🔴 carga ativa segura o pedido; carga CANCELADA e carga ENTREGUE não seguram (regra de listarPedidosProntos)', () => {
    const pedidos = ['montando', 'carregando', 'em-rota', 'cancelada', 'entregue', 'cancelada-e-remontada'].map(entrega)
    const r = pedidosProntosParaCarregar({
      pedidos,
      ops: pedidos.map((p) => op(p.id, 'FINALIZADO')),
      vinculos: [
        vinculo('montando', 'MONTANDO'),
        vinculo('carregando', 'CARREGANDO'),
        vinculo('em-rota', 'EM_ROTA'),
        // Cancelar a carga não apaga o vínculo: o pedido volta a esperar.
        vinculo('cancelada', 'CANCELADO'),
        // ⚠️ ENTREGUE também não segura AQUI — é a regra da tela de Carregamento
        // desde antes da parede. Quem tira o pedido entregue da conta da TV é a
        // LEITURA (só pedidos em aberto), não esta função.
        vinculo('entregue', 'ENTREGUE'),
        vinculo('cancelada-e-remontada', 'CANCELADO'),
        vinculo('cancelada-e-remontada', 'EM_ROTA'),
      ],
    })
    expect(ids(r)).toEqual(['cancelada', 'entregue'])
  })

  it('🔴 retirada na fábrica não conta, por qualquer um dos dois campos', () => {
    const r = pedidosProntosParaCarregar({
      pedidos: [
        { id: 'retira-venda', cliente_retira: true, retirada_cliente: false },
        { id: 'retira-pcp', cliente_retira: null, retirada_cliente: true },
        entrega('entrega'),
      ],
      ops: [op('retira-venda', 'FINALIZADO'), op('retira-pcp', 'FINALIZADO'), op('entrega', 'FINALIZADO')],
      vinculos: [],
    })
    expect(ids(r)).toEqual(['entrega'])
  })

  it('a carga que está sendo editada não prende os próprios pedidos', () => {
    const r = pedidosProntosParaCarregar({
      pedidos: [entrega('nesta'), entrega('noutra')],
      ops: [op('nesta', 'FINALIZADO'), op('noutra', 'FINALIZADO')],
      vinculos: [vinculo('nesta', 'MONTANDO', 'rom-1'), vinculo('noutra', 'MONTANDO', 'rom-2')],
      incluirRomaneioId: 'rom-1',
    })
    expect(ids(r)).toEqual(['nesta'])
  })

  it('🔴 vínculo lido SEM romaneio_id continua segurando o pedido quando não há carga em edição', () => {
    // A parede não lê `romaneio_id`. Um `undefined !== undefined` ingênuo
    // soltaria todo pedido que está num caminhão.
    const r = pedidosProntosParaCarregar({
      pedidos: [entrega('em-rota')],
      ops: [op('em-rota', 'FINALIZADO')],
      vinculos: [{ pedido_id: 'em-rota', romaneio: { status: 'EM_ROTA' } }],
    })
    expect(ids(r)).toEqual([])
  })

  describe('equivalência com listarPedidosProntos antes da extração', () => {
    /**
     * COMO ERA — a decisão de `listarPedidosProntos`
     * (`src/app/painel/logistica/dados.ts:22-43` e `:68-69` em 68e0cb5), copiada
     * LETRA POR LETRA. Só as consultas mudam de forma: os dois `.in(...)` do
     * banco viram `.filter(... includes)`, e o `map` final devolve só o id.
     * Oráculo da equivalência: a tela de Carregamento não muda de lista por
     * causa da parede. Não "melhore" esta cópia.
     */
    function prontosComoEra(
      ops: { pedido_id: string; status: string }[],
      emCarga: { pedido_id: string; romaneio_id: string; romaneio: { status: string } | null }[],
      peds: { id: string; cliente_retira: boolean | null; retirada_cliente: boolean | null }[],
      incluirRomaneioId?: string | null,
    ): string[] {
      const statusPorPedido = new Map<string, string[]>()
      for (const o of ops ?? []) {
        const id = o.pedido_id as string
        if (!id) continue
        const lista = statusPorPedido.get(id) ?? []
        lista.push(o.status as string)
        statusPorPedido.set(id, lista)
      }
      const finalizados = [...statusPorPedido.entries()].filter(([, st]) => pedidoProntoParaCarga(st)).map(([id]) => id)
      if (finalizados.length === 0) return []
      const presos = new Set<string>()
      for (const r of (emCarga ?? []).filter((v) => finalizados.includes(v.pedido_id))) {
        const st = (r as unknown as { romaneio: { status: string } | null }).romaneio?.status
        if (st && st !== 'ENTREGUE' && st !== 'CANCELADO' && r.romaneio_id !== incluirRomaneioId) presos.add(r.pedido_id as string)
      }
      const livres = finalizados.filter((id) => !presos.has(id))
      if (livres.length === 0) return []
      return (peds ?? [])
        .filter((p) => livres.includes(p.id))
        .filter((p) => !ehRetirada(p as { cliente_retira?: boolean | null; retirada_cliente?: boolean | null }))
        .map((p) => p.id)
    }

    function sorteador(semente: number) {
      let s = semente >>> 0
      return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0
        return s / 2 ** 32
      }
    }

    it('🔴 2.000 cenários sorteados dão a MESMA lista, na mesma ordem', () => {
      const STATUS_OP = ['PENDENTE', 'EM_PRODUCAO', 'FINALIZADO', 'FINALIZADO', 'CANCELADO']
      const STATUS_CARGA = ['MONTANDO', 'CARREGANDO', 'EM_ROTA', 'ENTREGUE', 'CANCELADO', null]
      const BOOL = [true, false, false, null]
      for (let semente = 1; semente <= 2000; semente++) {
        const rnd = sorteador(semente)
        const escolhe = <T,>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)]
        const nPedidos = Math.floor(rnd() * 6)
        const pedidoIds = Array.from({ length: nPedidos }, (_, i) => `p${i}`)
        const peds = pedidoIds.map((id) => ({ id, cliente_retira: escolhe(BOOL), retirada_cliente: escolhe(BOOL) }))
        const ops = pedidoIds.flatMap((id) => Array.from({ length: Math.floor(rnd() * 3) }, () => ({ pedido_id: id, status: escolhe(STATUS_OP) })))
        const romaneios = ['r1', 'r2', 'r3']
        const emCarga = pedidoIds.flatMap((id) =>
          Array.from({ length: Math.floor(rnd() * 3) }, () => {
            const st = escolhe(STATUS_CARGA)
            return { pedido_id: id, romaneio_id: escolhe(romaneios), romaneio: st ? { status: st } : null }
          }),
        )
        const incluir = escolhe([undefined, null, 'r1', 'r2'])

        const novo = pedidosProntosParaCarregar({ ops, vinculos: emCarga, pedidos: peds, incluirRomaneioId: incluir }).map((p) => p.id)
        expect(novo, `semente ${semente}`).toEqual(prontosComoEra(ops, emCarga, peds, incluir))
      }
    })
  })
})

describe('comPedidosSemProducao — pedido só de peças de revenda (15/09/2026)', () => {
  // 🔴 Pedido só de parafusos não gera OP. A carga decide "pronto" pelas OPs, e
  // sem esta regra ele nunca subia no caminhão — nem baixava o estoque.
  it('conta como produção pronta quem não tem nada a fabricar', () => {
    const ops = comPedidosSemProducao([{ pedido_id: 'telha', status: 'FINALIZADO' }], ['parafuso'])
    expect(pedidosComProducaoPronta(ops)).toEqual(['telha', 'parafuso'])
  })

  it('não mascara OP de verdade: se o pedido tem OP, vale a OP', () => {
    const ops = comPedidosSemProducao([{ pedido_id: 'p1', status: 'EM_PRODUCAO' }], ['p1'])
    expect(pedidosComProducaoPronta(ops)).toEqual([])
  })

  it('entra na lista de prontos para carregar, e retirada continua fora', () => {
    const ops = comPedidosSemProducao([], ['entrega', 'retira'])
    const prontos = pedidosProntosParaCarregar({
      ops,
      vinculos: [],
      pedidos: [{ id: 'entrega' }, { id: 'retira', cliente_retira: true }],
    })
    expect(prontos.map((p) => p.id)).toEqual(['entrega'])
    expect(motivoDeRecusaNaCarga({}, ops.filter((o) => o.pedido_id === 'entrega').map((o) => o.status))).toBeNull()
  })
})
