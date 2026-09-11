// O CARTÃO COMBINADO NO ORÇAMENTO, NA TELA DE QUEM RECEBE O DINHEIRO.
//
// Rodrigo, 11/09/2026, no bloco Pagamento: "mas cadê as x do cartão, quantidade
// de parcelas, etc?". A condição existia só no quadro de Liberação, e sumia
// depois de liberar — justo quando o link do cartão cai (D+2).

import { describe, it, expect, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import { ResumoCartao } from './resumo-cartao'
import { condicaoCartao } from '@/domain/taxa-cartao'

afterEach(cleanup)

const lido = () => (document.body.textContent ?? '').replace(/\s+/g, ' ')

/** A condição como o banco a guarda — gerada pela mesma conta do orçamento. */
function gravada(total: number, parcelas: number, entradaPct = 40) {
  const c = condicaoCartao({ total, parcelas, entradaPct })
  if (!c) throw new Error('condição inválida no teste')
  return {
    parcelas: c.parcelas,
    taxaPct: c.taxaPct,
    entrada: c.entrada,
    acrescimo: c.acrescimoDoCliente,
    saldoNoLink: c.saldoNoLink,
    retencao: c.retencaoDaOperadora,
  }
}

describe('🔴 as vezes do cartão aparecem no pagamento', () => {
  it('mostra em quantas vezes e o valor de cada parcela do link', () => {
    render(<ResumoCartao c={gravada(10_000, 5)} />)
    // saldo 6.000 + 8,56% de juro = 6.513,60 no link, 5x de 1.302,72
    expect(lido()).toMatch(/cartão em 5x/i)
    expect(lido()).toMatch(/R\$ 6\.513,60 em 5x de R\$ 1\.302,72/)
  })

  it('🔴 quando a divisão não fecha no centavo, diz quanto é a última', () => {
    const c = gravada(10_000, 3, 0) // 10.000 + 6,76% = 10.676,00 no link → 3.558,66 + 3.558,66 + 3.558,68
    render(<ResumoCartao c={c} />)
    expect(lido()).toMatch(/R\$ 10\.676,00 em 3x de R\$ 3\.558,66 \(a última de R\$ 3\.558,68\)/)
  })

  it('traz a entrada no PIX, o juro, a retenção e o que cai no extrato', () => {
    render(<ResumoCartao c={gravada(10_000, 5)} />)
    const t = lido()
    expect(t).toMatch(/PIX de entrada: R\$ 4\.000,00/)
    expect(t).toMatch(/inclui R\$ 513,60 de juro/)
    expect(t).toMatch(/Retenção da operadora \(8,56%\): − R\$ 557,56/)
    expect(t).toMatch(/No extrato, em D\+2: R\$ 5\.956,04/)
  })

  it('entrada de 100% não inventa link: diz que a entrada quitou', () => {
    render(<ResumoCartao c={gravada(10_000, 3, 100)} />)
    expect(lido()).toMatch(/sem saldo no link/i)
    expect(lido()).not.toMatch(/3x de R\$/)
  })
})
