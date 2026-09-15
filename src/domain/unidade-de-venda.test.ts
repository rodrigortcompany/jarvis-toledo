import { describe, it, expect } from 'vitest'
import {
  consumoDeRevenda,
  ehPorUnidade,
  metragemTotal,
  precoFixoDoProduto,
  quantidadeDoItemDoPedido,
  textoQuantidade,
  unidadeDe,
  validarQuantidadePecas,
} from './unidade-de-venda'

describe('unidadeDe', () => {
  it('só "UN" é por unidade; o resto, inclusive vazio e lixo, é metro — o que já existia', () => {
    expect(unidadeDe('UN')).toBe('UN')
    expect(unidadeDe('M')).toBe('M')
    expect(unidadeDe(null)).toBe('M')
    expect(unidadeDe(undefined)).toBe('M')
    expect(unidadeDe('un')).toBe('M')
    expect(ehPorUnidade({ unidade: 'UN' })).toBe(true)
    expect(ehPorUnidade({ unidade: null })).toBe(false)
  })
})

describe('validarQuantidadePecas', () => {
  it('peça é inteira e maior que zero', () => {
    expect(validarQuantidadePecas(12)).toEqual({ ok: true, qtd: 12 })
    expect(validarQuantidadePecas('30')).toEqual({ ok: true, qtd: 30 })
    expect(validarQuantidadePecas(0).ok).toBe(false)
    expect(validarQuantidadePecas(-3).ok).toBe(false)
    expect(validarQuantidadePecas(2.5).ok).toBe(false)
    expect(validarQuantidadePecas('').ok).toBe(false)
    expect(validarQuantidadePecas(null).ok).toBe(false)
  })

  it('tem teto — 5000000 parafusos é dedo escorregado, não venda', () => {
    const r = validarQuantidadePecas(5_000_000)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.motivo).toMatch(/100\.000/)
  })
})

describe('textoQuantidade', () => {
  it('metro com duas casas; peça inteira com "un"', () => {
    expect(textoQuantidade(30.5, 'M')).toBe('30,50 m')
    expect(textoQuantidade(12, 'UN')).toBe('12 un')
    expect(textoQuantidade(1500, 'UN')).toBe('1.500 un')
  })
})

describe('metragemTotal', () => {
  // 🔴 O item por unidade guarda as PEÇAS em `quantidade_m` (para a conta de
  // dinheiro sair certa sem mexer nela). Somar isso na metragem transformaria 100
  // parafusos em 100 metros de telha no papel do cliente.
  it('soma só o que é vendido em metro', () => {
    expect(
      metragemTotal([
        { quantidade_m: 30.5, unidade: 'M' },
        { quantidade_m: 100, unidade: 'UN' },
        { quantidade_m: 12.25, unidade: null },
      ]),
    ).toBe(42.75)
  })
})

describe('quantidadeDoItemDoPedido', () => {
  it('metro: soma das medidas (com pingadeira); peça: a quantidade de peças', () => {
    expect(
      quantidadeDoItemDoPedido({
        unidade: 'M',
        quantidade_un: null,
        medidas: [
          { quantidade: 10, comprimento_m: 5 },
          { quantidade: 2, comprimento_m: 3, pingadeira: true, pingadeira_tamanho_cm: 5 },
        ],
      }),
    ).toBe(56.1)
    expect(quantidadeDoItemDoPedido({ unidade: 'UN', quantidade_un: 40, medidas: [] })).toBe(40)
  })

  it('peça sem quantidade gravada vale zero — nunca cai para as medidas', () => {
    expect(quantidadeDoItemDoPedido({ unidade: 'UN', quantidade_un: null, medidas: [{ quantidade: 3, comprimento_m: 2 }] })).toBe(0)
  })
})

describe('precoFixoDoProduto', () => {
  it('parafuso: o preço do cadastro vale como cheio E como mínimo — valor final, sem negociação', () => {
    expect(precoFixoDoProduto({ unidade_venda: 'UN', preco_unitario: 1.3 })).toEqual({ cheio: 1.3, piso: 1.3 })
  })

  it('cumieira (peça sem preço fixo) e telha não têm preço fixo', () => {
    expect(precoFixoDoProduto({ unidade_venda: 'UN', preco_unitario: null })).toBeNull()
    expect(precoFixoDoProduto({ unidade_venda: 'M', preco_unitario: 50 })).toBeNull()
    expect(precoFixoDoProduto({ unidade_venda: 'UN', preco_unitario: 0 })).toBeNull()
  })
})

describe('consumoDeRevenda', () => {
  const produtos = new Map([
    ['p-12x34', { material_revenda_id: 'm-12x34' }],
    ['p-costura', { material_revenda_id: 'm-costura' }],
    ['p-cumieira', { material_revenda_id: null }],
    ['p-telha', { material_revenda_id: null }],
  ])

  it('soma as peças por material, só de produto que sai do estoque pronto', () => {
    const r = consumoDeRevenda(
      [
        { produto_id: 'p-12x34', unidade: 'UN', quantidade_un: 100 },
        { produto_id: 'p-costura', unidade: 'UN', quantidade_un: 50 },
        { produto_id: 'p-12x34', unidade: 'UN', quantidade_un: 20 },
        // Cumieira é fabricada: baixa pelo consumo da OP, não aqui.
        { produto_id: 'p-cumieira', unidade: 'UN', quantidade_un: 12 },
        { produto_id: 'p-telha', unidade: 'M', quantidade_un: null },
      ],
      produtos,
    )
    expect(r).toEqual([
      { material_id: 'm-12x34', qtd: 120 },
      { material_id: 'm-costura', qtd: 50 },
    ])
  })

  it('pedido sem peça de revenda não baixa nada', () => {
    expect(consumoDeRevenda([{ produto_id: 'p-telha', unidade: 'M', quantidade_un: null }], produtos)).toEqual([])
  })
})
