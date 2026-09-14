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

/** A condição como o banco a guarda — gerada pela mesma conta do orçamento. 30% é a entrada da casa desde 14/09/2026. */
function gravada(total: number, parcelas: number, entradaPct = 30) {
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
    render(<ResumoCartao c={gravada(10_000, 6)} />)
    // saldo 7.000 + 10,2% de juro = 7.714,00 no link, 6x de 1.285,66
    expect(lido()).toMatch(/cartão em 6x/i)
    expect(lido()).toMatch(/R\$ 7\.714,00 em 6x de R\$ 1\.285,66/)
  })

  it('🔴 quando a divisão não fecha no centavo, diz quanto é a última', () => {
    const c = gravada(10_000, 3, 0) // 10.000 + 5,1% = 10.510,00 no link → 3.503,33 + 3.503,33 + 3.503,34
    render(<ResumoCartao c={c} />)
    expect(lido()).toMatch(/R\$ 10\.510,00 em 3x de R\$ 3\.503,33 \(a última de R\$ 3\.503,34\)/)
  })

  it('traz a entrada no PIX, o juro, a retenção e o que cai no extrato', () => {
    render(<ResumoCartao c={gravada(10_000, 3)} />)
    const t = lido()
    expect(t).toMatch(/PIX de entrada: R\$ 3\.000,00/)
    expect(t).toMatch(/inclui R\$ 357,00 de juro/)
    // 7.357,00 × 6,76% (CET da operadora) = 497,33.
    expect(t).toMatch(/Retenção da operadora \([\d,]+%\): − R\$ 497,33/)
    expect(t).toMatch(/No extrato, em D\+2: R\$ 6\.859,67/)
  })

  it('🔴 a porcentagem da retenção é o CET da operadora (6,76%), não o juro do comprador (5,10%)', () => {
    // Desde 14/09/2026 são dois números: o juro do cliente vem da tabela da
    // Toledo e a retenção, do CET. Até então coincidiam, e o rótulo usava o
    // juro. Mostrar "5,10%" ao lado de − R$ 497,33 faria o financeiro conferir a
    // retenção pela taxa errada e achar divergência onde não há.
    render(<ResumoCartao c={gravada(10_000, 3)} />)
    const t = lido()
    expect(t).toMatch(/Retenção da operadora \(6,76%\): − R\$ 497,33/)
    expect(t).not.toMatch(/Retenção da operadora \(5,10%\)/)
  })

  it('🔴 em 12x o juro cobrado supera a retenção — a tela não afirma que a retenção é maior', () => {
    render(<ResumoCartao c={gravada(10_000, 12)} />)
    const t = lido()
    // 8.428,00 × 15,03% = 1.266,73 de retenção contra 1.428,00 de juro.
    expect(t).toMatch(/Retenção da operadora \(15,03%\): − R\$ 1\.266,73/)
    expect(t).not.toMatch(/fica maior que ele/)
  })

  it('em 3x a retenção supera o juro, e a tela diz', () => {
    render(<ResumoCartao c={gravada(10_000, 3)} />)
    expect(lido()).toMatch(/fica maior que ele/)
  })

  it('entrada de 100% não inventa link: diz que a entrada quitou', () => {
    render(<ResumoCartao c={gravada(10_000, 3, 100)} />)
    expect(lido()).toMatch(/sem saldo no link/i)
    expect(lido()).not.toMatch(/3x de R\$/)
  })
})
