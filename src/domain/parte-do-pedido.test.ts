import { describe, it, expect } from 'vitest'
import { faltamPartesNaCarga, rotuloParte, temMaisDeUmaParte, textoParte } from './parte-do-pedido'
import { pedidoProntoParaCarga } from './carga'

describe('rótulo da parte', () => {
  it('🔴 diz QUANTOS existem, não só qual é: "1 de 2"', () => {
    // Rodrigo, 19/08/2026: "se tivesse cinco tipos de telha, três de cinco,
    // quatro de cinco. Acho mais interessante dessa forma do que só o barra
    // dois." `10076/3` diz qual lote é e esconde quantos faltam.
    expect(textoParte({ numeroPedido: 10076, parte: 1, partesTotal: 2 })).toBe('1 de 2')
    expect(textoParte({ numeroPedido: 10076, parte: 2, partesTotal: 2 })).toBe('2 de 2')
  })

  it('funciona no caso que ele citou: cinco tipos de telha', () => {
    const cinco = [1, 2, 3, 4, 5].map((n) => textoParte({ numeroPedido: 10080, parte: n, partesTotal: 5 }))
    expect(cinco).toEqual(['1 de 5', '2 de 5', '3 de 5', '4 de 5', '5 de 5'])
  })

  it('🔴 pedido de uma parte só não diz nada', () => {
    // "1 de 1" em tudo vira ruído e para de avisar quando importa.
    expect(textoParte({ numeroPedido: 10066, parte: 1, partesTotal: 1 })).toBeNull()
    expect(temMaisDeUmaParte({ numeroPedido: 10066, parte: 1, partesTotal: 1 })).toBe(false)
  })

  it('o rótulo de uma linha só junta número e parte', () => {
    expect(rotuloParte({ numeroPedido: 10076, parte: 2, partesTotal: 3 })).toBe('10076 · 2 de 3')
    expect(rotuloParte({ numeroPedido: 10066, parte: 1, partesTotal: 1 })).toBe('10066')
  })

  it('sem o dado da parte, mostra o número puro em vez de "10076 · null"', () => {
    expect(rotuloParte({ numeroPedido: 10076, parte: null, partesTotal: null })).toBe('10076')
    expect(textoParte({ numeroPedido: 10076, parte: null, partesTotal: null })).toBeNull()
  })
})

describe('🔴 a segunda conferência da carga', () => {
  it('acusa o pedido que entrou pela metade no caminhão', () => {
    // O caso que o Rodrigo disse acontecer muito: carregam a Telha Simples,
    // conferem "10076" e vão embora sem a Telha Termo.
    expect(faltamPartesNaCarga([{ numeroPedido: 10076, parte: 1, partesTotal: 2 }])).toEqual([
      { numeroPedido: 10076, carregadas: [1], faltando: [2], partesTotal: 2 },
    ])
  })

  it('carga completa não gera aviso', () => {
    expect(
      faltamPartesNaCarga([
        { numeroPedido: 10076, parte: 1, partesTotal: 2 },
        { numeroPedido: 10076, parte: 2, partesTotal: 2 },
      ]),
    ).toEqual([])
  })

  it('pedido de parte única nunca entra na conferência', () => {
    expect(faltamPartesNaCarga([{ numeroPedido: 10066, parte: 1, partesTotal: 1 }])).toEqual([])
  })

  it('acha o buraco no MEIO, não só a última', () => {
    // Três partes com a do meio faltando: se a conta olhasse só "quantas tem",
    // 2 de 3 passaria como "falta a 3" e o pátio procuraria a telha errada.
    expect(faltamPartesNaCarga([
      { numeroPedido: 10080, parte: 1, partesTotal: 3 },
      { numeroPedido: 10080, parte: 3, partesTotal: 3 },
    ])).toEqual([{ numeroPedido: 10080, carregadas: [1, 3], faltando: [2], partesTotal: 3 }])
  })

  it('separa pedidos diferentes na mesma carga', () => {
    const r = faltamPartesNaCarga([
      { numeroPedido: 10076, parte: 1, partesTotal: 2 },
      { numeroPedido: 10080, parte: 1, partesTotal: 2 },
      { numeroPedido: 10080, parte: 2, partesTotal: 2 },
    ])
    expect(r).toHaveLength(1)
    expect(r[0].numeroPedido).toBe(10076)
  })

  it('linha com total desatualizado não esconde parte no pátio', () => {
    // Errar para MAIS gera um aviso a mais; errar para menos deixa telha
    // parada sem ninguém saber.
    expect(faltamPartesNaCarga([
      { numeroPedido: 10076, parte: 1, partesTotal: 2 },
      { numeroPedido: 10076, parte: 2, partesTotal: 3 },
    ])).toEqual([{ numeroPedido: 10076, carregadas: [1, 2], faltando: [3], partesTotal: 3 }])
  })

  it('carga vazia não explode', () => {
    expect(faltamPartesNaCarga([])).toEqual([])
  })
})

// ─────────────────────────────────────────────────────────────────────────────

/**
 * O CENÁRIO QUE O RODRIGO IA SIMULAR À MÃO (19/08/2026): "vou simular aqui que
 * entrou na produção e finalizou só um, e depois a gente vê como é que vai
 * parar aqui."
 *
 * A resposta é boa: o pedido NÃO chega ao romaneio pela metade. `pedidoProntoParaCarga`
 * exige que TODAS as OPs não canceladas estejam FINALIZADO. Este teste existe
 * para essa garantia não sumir num refactor — é ela que impede o caminhão de
 * sair com meia obra, e ela vive longe daqui, em `domain/carga`.
 */
describe('🔴 pedido partido só entra na carga INTEIRO', () => {
  it('uma parte finalizada e a outra em produção: NÃO vai para o romaneio', () => {
    expect(pedidoProntoParaCarga(['FINALIZADO', 'EM_PRODUCAO'])).toBe(false)
  })

  it('uma finalizada e a outra nem começou: também não', () => {
    expect(pedidoProntoParaCarga(['FINALIZADO', 'PENDENTE'])).toBe(false)
  })

  it('as duas finalizadas: aí sim', () => {
    expect(pedidoProntoParaCarga(['FINALIZADO', 'FINALIZADO'])).toBe(true)
  })

  it('parte CANCELADA não segura o pedido — ela deixou de existir', () => {
    // Cancelar uma das produções (item removido, erro de lançamento) não pode
    // prender para sempre o que sobrou.
    expect(pedidoProntoParaCarga(['FINALIZADO', 'CANCELADO'])).toBe(true)
  })

  it('tudo cancelado NÃO é "pronto" — é pedido sem produção nenhuma', () => {
    expect(pedidoProntoParaCarga(['CANCELADO', 'CANCELADO'])).toBe(false)
  })

  it('cinco partes com uma pendente segura a carga', () => {
    expect(pedidoProntoParaCarga(['FINALIZADO', 'FINALIZADO', 'FINALIZADO', 'FINALIZADO', 'PENDENTE'])).toBe(false)
  })
})
