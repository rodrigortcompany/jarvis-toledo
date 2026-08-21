// O QUE DESTRAVA A PRODUÇÃO.
//
// Rodrigo, 19/08/2026, depois de testar no cockpit: "na lógica, quando foi pago
// algum PARCIAL, já deve transformar em pedido e ir pro PCP."
//
// A versão anterior deste arquivo só liberava ao cobrir a entrada acordada. Era
// restritivo demais para este negócio: cliente que põe dinheiro na mesa comprou.

import { describe, it, expect } from 'vitest'
import { liberaComORecebimento } from './pagamento'

describe('liberaComORecebimento', () => {
  it('🔴 QUALQUER valor recebido libera — vira PEDIDO e vai pro PCP', () => {
    expect(liberaComORecebimento({ combinada: 5000, pago: 1, total: 13514 })).toEqual({
      libera: true, motivo: 'PARCIAL_RECEBIDO',
    })
  })

  it('cobrir a entrada acordada libera, e o motivo diz isso', () => {
    // O motivo importa: é ele que vai para o log e para a mensagem da tela.
    // "Entrada acordada recebida" e "recebimento parcial" contam histórias
    // diferentes para quem audita o pedido depois.
    expect(liberaComORecebimento({ combinada: 5000, pago: 5000, total: 13514 })).toEqual({
      libera: true, motivo: 'ENTRADA_COBERTA',
    })
  })

  it('quitar libera, e ganha o motivo mais forte', () => {
    expect(liberaComORecebimento({ combinada: 5000, pago: 13514, total: 13514 })).toEqual({
      libera: true, motivo: 'QUITADO',
    })
  })

  it('sem entrada acordada, o parcial libera do mesmo jeito', () => {
    expect(liberaComORecebimento({ combinada: null, pago: 100, total: 13514 })).toEqual({
      libera: true, motivo: 'PARCIAL_RECEBIDO',
    })
  })

  it('🔴 ZERO recebido NÃO libera — é a única coisa que segura a fila', () => {
    expect(liberaComORecebimento({ combinada: 5000, pago: 0, total: 13514 })).toEqual({
      libera: false, motivo: 'NADA_RECEBIDO', falta: 5000,
    })
  })

  it('um centavo de arredondamento de PIX conta como entrada coberta', () => {
    expect(liberaComORecebimento({ combinada: 5000, pago: 4999.996, total: 13514 })).toMatchObject({
      motivo: 'ENTRADA_COBERTA',
    })
  })

  it('não explode com valor inválido nem com pedido zerado', () => {
    expect(liberaComORecebimento({ combinada: undefined, pago: NaN, total: 100 }).libera).toBe(false)
    expect(liberaComORecebimento({ combinada: null, pago: 0, total: 0 }).libera).toBe(false)
  })
})
