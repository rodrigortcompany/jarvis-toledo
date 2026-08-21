import { describe, it, expect } from 'vitest'
import { sugerirVeiculo, chaveCidade, ehRetirada, pedidoProntoParaCarga, motivoDeRecusaNaCarga, type VeiculoCapacidade } from './carga'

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
