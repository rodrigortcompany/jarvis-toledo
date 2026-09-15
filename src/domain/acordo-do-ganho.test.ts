import { describe, it, expect } from 'vitest'
import {
  UFS,
  linhasDoEndereco,
  linhasDoPagamentoAcordado,
  normalizarEndereco,
  validarEntregaDoGanho,
  validarMeiosDoGanho,
  type EnderecoDeEntrega,
} from './acordo-do-ganho'

const ENDERECO: EnderecoDeEntrega = {
  cep: '13970-000',
  logradouro: 'Rua das Palmeiras',
  numero: '120',
  complemento: 'Galpão 2',
  bairro: 'Centro',
  cidade: 'Itapira',
  uf: 'sp',
  referencia: 'Portão azul ao lado do mercado',
}

describe('validarEntregaDoGanho', () => {
  it('sem resposta não fecha — "dali pra frente já tem que ter todos os dados"', () => {
    const r = validarEntregaDoGanho(null)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.motivo).toMatch(/endereço de entrega ou se o cliente retira/)
  })

  it('cliente retira na fábrica dispensa endereço', () => {
    expect(validarEntregaDoGanho({ retira: true })).toEqual({ ok: true })
  })

  it('endereço completo, com referência, passa', () => {
    expect(validarEntregaDoGanho({ retira: false, endereco: ENDERECO })).toEqual({ ok: true })
  })

  it('cada campo que falta diz qual é', () => {
    const faltando = (campo: keyof EnderecoDeEntrega, valor = '') => {
      const r = validarEntregaDoGanho({ retira: false, endereco: { ...ENDERECO, [campo]: valor } })
      return r.ok ? null : r.motivo
    }
    expect(faltando('cep')).toMatch(/CEP/)
    expect(faltando('cep', '1397')).toMatch(/CEP com 8 números/)
    expect(faltando('logradouro')).toMatch(/rua/i)
    expect(faltando('numero')).toMatch(/número/)
    expect(faltando('bairro')).toMatch(/bairro/)
    expect(faltando('cidade')).toMatch(/cidade/)
    expect(faltando('uf', 'XX')).toMatch(/estado/)
    // "Endereço completo da entrega (com referência)" — Rodrigo, 15/09/2026.
    expect(faltando('referencia')).toMatch(/referência/)
  })

  it('complemento é opcional', () => {
    expect(validarEntregaDoGanho({ retira: false, endereco: { ...ENDERECO, complemento: '' } })).toEqual({ ok: true })
  })

  it('"s/n" vale como número — obra de chácara não tem', () => {
    expect(validarEntregaDoGanho({ retira: false, endereco: { ...ENDERECO, numero: 's/n' } })).toEqual({ ok: true })
  })
})

describe('normalizarEndereco', () => {
  it('limpa espaços, deixa o CEP só com números e o estado em maiúscula', () => {
    expect(normalizarEndereco({ ...ENDERECO, cep: ' 13.970-000 ', uf: ' sp ', complemento: '  ', cidade: ' Itapira ' })).toEqual({
      ...ENDERECO,
      cep: '13970000',
      uf: 'SP',
      complemento: null,
      cidade: 'Itapira',
    })
  })

  it('conhece os 27 estados', () => {
    expect(UFS).toHaveLength(27)
    expect(UFS).toContain('SP')
    expect(UFS).toContain('DF')
  })
})

describe('linhasDoEndereco — o que sai no pedido e no romaneio', () => {
  it('rua com número e complemento, bairro/cidade/estado/CEP, e a referência numa linha própria', () => {
    expect(linhasDoEndereco(normalizarEndereco(ENDERECO))).toEqual([
      'Rua das Palmeiras, 120 — Galpão 2',
      'Centro · Itapira/SP · CEP 13970-000',
      'Referência: Portão azul ao lado do mercado',
    ])
  })

  it('endereço antigo (sem referência nem complemento) não imprime linha vazia', () => {
    expect(linhasDoEndereco({ logradouro: 'Av. Brasil', numero: '9', bairro: null, cidade: 'Mogi Mirim', uf: 'SP', cep: null, complemento: null, referencia: null })).toEqual([
      'Av. Brasil, 9',
      'Mogi Mirim/SP',
    ])
  })
})

describe('validarMeiosDoGanho', () => {
  it('entrada com valor precisa do meio da entrada', () => {
    const r = validarMeiosDoGanho({ total: 10_000, entrada: 3_000, entradaForma: null, saldoForma: 'CARTAO' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.motivo).toMatch(/como a entrada vai ser paga/)
  })

  it('saldo precisa do meio do saldo', () => {
    const r = validarMeiosDoGanho({ total: 10_000, entrada: 3_000, entradaForma: 'PIX', saldoForma: null })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.motivo).toMatch(/como o saldo vai ser pago/)
  })

  it('sem entrada, só o saldo; tudo na entrada, só a entrada', () => {
    expect(validarMeiosDoGanho({ total: 10_000, entrada: 0, entradaForma: null, saldoForma: 'PIX' })).toEqual({ ok: true })
    expect(validarMeiosDoGanho({ total: 10_000, entrada: 10_000, entradaForma: 'PIX', saldoForma: null })).toEqual({ ok: true })
  })
})

describe('linhasDoPagamentoAcordado — o combinado, como o cliente lê', () => {
  it('entrada no PIX + saldo no cartão em 6x, com a parcela do link', () => {
    expect(
      linhasDoPagamentoAcordado({ total: 10_000, entrada: 3_000, entradaForma: 'PIX', saldoForma: 'CARTAO', parcelas: 6, saldoNoLink: 7_476, obs: null }),
    ).toEqual(['Entrada: R$ 3.000,00 no PIX', 'Saldo: R$ 7.000,00 no cartão em 6x de R$ 1.246,00'])
  })

  it('entrada em dinheiro + saldo no PIX, com o combinado escrito', () => {
    expect(
      linhasDoPagamentoAcordado({ total: 5_000, entrada: 1_000, entradaForma: 'DINHEIRO', saldoForma: 'PIX', parcelas: null, saldoNoLink: null, obs: 'Saldo na entrega' }),
    ).toEqual(['Entrada: R$ 1.000,00 em dinheiro', 'Saldo: R$ 4.000,00 no PIX', 'Combinado: Saldo na entrega'])
  })

  it('sem entrada e pagamento integral na entrada', () => {
    expect(linhasDoPagamentoAcordado({ total: 5_000, entrada: 0, entradaForma: null, saldoForma: 'PIX', parcelas: null, saldoNoLink: null, obs: null })).toEqual([
      'Sem entrada',
      'Saldo: R$ 5.000,00 no PIX',
    ])
    expect(linhasDoPagamentoAcordado({ total: 5_000, entrada: 5_000, entradaForma: 'PIX', saldoForma: null, parcelas: null, saldoNoLink: null, obs: null })).toEqual([
      'Pagamento integral: R$ 5.000,00 no PIX',
    ])
  })
})
