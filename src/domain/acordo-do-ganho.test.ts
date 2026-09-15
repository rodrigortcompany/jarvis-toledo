import { describe, it, expect } from 'vitest'
import {
  UFS,
  linhasDoEndereco,
  linhasDoPagamentoAcordado,
  normalizarEndereco,
  validarDataPrevista,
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
    expect(faltando('cep', '1397')).toMatch(/CEP da entrega com 8 números/)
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
    for (const numero of ['s/n', 'S/N', 'sn', 's.n.', 'sem número', '45-B', 'km 12', 'Lote 3']) {
      expect(validarEntregaDoGanho({ retira: false, endereco: { ...ENDERECO, numero } }), numero).toEqual({ ok: true })
    }
    const r = validarEntregaDoGanho({ retira: false, endereco: { ...ENDERECO, numero: 'perto' } })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.motivo).toMatch(/números da placa/)
  })

  it('🔴 CEP só é obrigatório com papel — sem papel pode faltar, mas se vier tem que ser CEP', () => {
    // Rodrigo, 15/09/2026: "Tirar CEP obrigatório, tornar obrigatório se for com NF (com papel)."
    const semCep = { retira: false as const, endereco: { ...ENDERECO, cep: '' } }
    expect(validarEntregaDoGanho(semCep, { exigeCep: false })).toEqual({ ok: true })
    const comPapel = validarEntregaDoGanho(semCep, { exigeCep: true })
    expect(comPapel.ok).toBe(false)
    if (!comPapel.ok) expect(comPapel.motivo).toMatch(/CEP da entrega.*papel/)
    for (const cep of ['1397', '00000-000', '11111111']) {
      expect(validarEntregaDoGanho({ retira: false, endereco: { ...ENDERECO, cep } }, { exigeCep: false }).ok, cep).toBe(false)
    }
  })

  it('🔴 barra digitação sem sentido em rua, bairro, cidade, complemento e referência', () => {
    // Rodrigo, 15/09/2026: "evitar por exemplo 'auahushsauhasuuhasua' textos assim nada a ver".
    const lixo = (campo: keyof EnderecoDeEntrega, valor: string) => {
      const r = validarEntregaDoGanho({ retira: false, endereco: { ...ENDERECO, [campo]: valor } })
      return r.ok ? null : r.motivo
    }
    expect(lixo('logradouro', 'auahushsauhasuuhasua')).toMatch(/Confira a rua da entrega: "auahushsauhasuuhasua" não parece/)
    expect(lixo('bairro', 'asdasd')).toMatch(/bairro/)
    expect(lixo('cidade', 'kkkkkk')).toMatch(/cidade/)
    expect(lixo('complemento', 'hahaha')).toMatch(/complemento/)
    expect(lixo('referencia', 'ajsdhakjsdh')).toMatch(/referência/)
    expect(lixo('referencia', 'ok')).toMatch(/referência/)
    expect(lixo('logradouro', 'Rua 😀')).toMatch(/símbolo/)
  })

  it('endereço real de nome difícil passa', () => {
    for (const [logradouro, bairro, cidade] of [
      ['Rua Adhemar de Barros', 'Jd. Itapuã', 'Itapira'],
      ['Rua Kretzschmar', 'Vila Schmidt', 'Pomerode'],
      ['Av. Pio XII', 'Centro', 'Araraquara'],
      ["Rua D'Oeste", 'Piripiri', 'Itaquaquecetuba'],
    ]) {
      expect(validarEntregaDoGanho({ retira: false, endereco: { ...ENDERECO, logradouro, bairro, cidade } }), logradouro).toEqual({ ok: true })
    }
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

describe('validarDataPrevista — o prazo combinado no Ganho', () => {
  // Rodrigo, 15/09/2026: "Adicionar PRAZO/PREVISÃO na tela de GANHO, esse prazo deve
  // sair na folha de Produção como Data Prevista".
  const HOJE = '2026-09-15'
  const motivo = (d: string | null) => {
    const r = validarDataPrevista(d, HOJE)
    return r.ok ? null : r.motivo
  }

  it('hoje, amanhã e daqui a um ano passam', () => {
    expect(validarDataPrevista('2026-09-15', HOJE)).toEqual({ ok: true })
    expect(validarDataPrevista('2026-09-30', HOJE)).toEqual({ ok: true })
    expect(validarDataPrevista('2027-09-15', HOJE)).toEqual({ ok: true })
  })

  it('obrigatória, dia que existe, nunca no passado, e ano digitado errado não passa', () => {
    expect(motivo('')).toMatch(/Informe a data prevista/)
    expect(motivo(null)).toMatch(/Informe a data prevista/)
    expect(motivo('2026-02-31')).toMatch(/inválida/)
    expect(motivo('2026-09-14')).toMatch(/antes de hoje/)
    expect(motivo('2206-09-20')).toMatch(/mais de um ano/)
  })
})
