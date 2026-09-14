import { describe, it, expect } from 'vitest'
import { agregarVisaoGeral, inicioDoMesSP, type LinhasVisaoGeral } from '@/domain/visao-geral'

const linhas = (parcial: Partial<LinhasVisaoGeral>): LinhasVisaoGeral => ({
  vendas: [],
  produtos: [],
  vendedores: [],
  perfis: [],
  catalogo: [],
  materiais: [],
  ...parcial,
})

describe('visão geral — vendas do mês', () => {
  it('conta as vendas e soma o valor de todos os vendedores, inclusive quem não tem vendedor', () => {
    const v = agregarVisaoGeral(
      linhas({
        vendas: [
          { id: 'n1', vendedor_id: 'k', valor_estimado: '9181.20' },
          { id: 'n2', vendedor_id: 'k', valor_estimado: 3779.56 },
          { id: 'n3', vendedor_id: null, valor_estimado: null },
        ],
      }),
    )
    expect(v.vendas).toEqual({ quantidade: 3, valor: 12960.76 })
  })

  it('🔴 o ranking soma exatamente o total — duas contas na mesma tela não podem divergir', () => {
    const v = agregarVisaoGeral(
      linhas({
        vendas: [
          { id: 'n1', vendedor_id: 'a', valor_estimado: 100.1 },
          { id: 'n2', vendedor_id: 'b', valor_estimado: 200.2 },
          { id: 'n3', vendedor_id: 'a', valor_estimado: 0.3 },
          { id: 'n4', vendedor_id: null, valor_estimado: 50 },
        ],
      }),
    )
    const soma = v.porVendedor.reduce((a, x) => a + x.valor, 0)
    expect(Math.round(soma * 100) / 100).toBe(v.vendas.valor)
    expect(v.porVendedor.reduce((a, x) => a + x.quantidade, 0)).toBe(v.vendas.quantidade)
  })
})

describe('visão geral — vendas por vendedor', () => {
  it('do maior valor para o menor, com o apelido na frente do nome do perfil', () => {
    const v = agregarVisaoGeral(
      linhas({
        vendas: [
          { id: 'n1', vendedor_id: 'julia', valor_estimado: 1000 },
          { id: 'n2', vendedor_id: 'kaique', valor_estimado: 5000 },
          { id: 'n3', vendedor_id: 'julia', valor_estimado: 1500 },
        ],
        vendedores: [{ user_id: 'julia', apelido: 'Jú' }, { user_id: 'kaique', apelido: null }],
        perfis: [{ user_id: 'julia', nome: 'Júlia Lima' }, { user_id: 'kaique', nome: 'Kaique' }],
      }),
    )
    expect(v.porVendedor).toEqual([
      { nome: 'Kaique', quantidade: 1, valor: 5000 },
      { nome: 'Jú', quantidade: 2, valor: 2500 },
    ])
  })

  it('🔴 venda sem vendedor e vendedor sem cadastro aparecem com nome que diz isso — nunca somem do ranking', () => {
    const v = agregarVisaoGeral(
      linhas({
        vendas: [
          { id: 'n1', vendedor_id: null, valor_estimado: 10 },
          { id: 'n2', vendedor_id: 'fantasma', valor_estimado: 20 },
        ],
      }),
    )
    expect(v.porVendedor.map((x) => x.nome)).toEqual(['Vendedor sem cadastro', 'Sem vendedor'])
  })

  it('empate no valor desempata pela quantidade e depois pelo nome — a ordem não pula a cada leitura', () => {
    const v = agregarVisaoGeral(
      linhas({
        vendas: [
          { id: 'n1', vendedor_id: 'b', valor_estimado: 100 },
          { id: 'n2', vendedor_id: 'a', valor_estimado: 100 },
          { id: 'n3', vendedor_id: 'c', valor_estimado: 50 },
          { id: 'n4', vendedor_id: 'c', valor_estimado: 50 },
        ],
        perfis: [
          { user_id: 'a', nome: 'Ana' },
          { user_id: 'b', nome: 'Bia' },
          { user_id: 'c', nome: 'Cida' },
        ],
      }),
    )
    expect(v.porVendedor.map((x) => x.nome)).toEqual(['Cida', 'Ana', 'Bia'])
  })
})

describe('visão geral — produtos mais vendidos no mês', () => {
  it('agrupa pelo nome do produto, do que mais vendeu em metros para o que menos vendeu', () => {
    const v = agregarVisaoGeral(
      linhas({
        vendas: [
          { id: 'n1', vendedor_id: 'k', valor_estimado: 1 },
          { id: 'n2', vendedor_id: 'k', valor_estimado: 1 },
        ],
        produtos: [
          { negocio_id: 'n1', quantidade_m: '44.02', subtotal: '3779.56', produto: { nome: 'Telha Termo' }, descricao: null },
          { negocio_id: 'n1', quantidade_m: 70, subtotal: 9181.2, produto: { nome: 'Telha Termoforro' }, descricao: null },
          { negocio_id: 'n2', quantidade_m: 10, subtotal: 900, produto: { nome: 'Telha Termo' }, descricao: null },
        ],
      }),
    )
    expect(v.porProduto).toEqual([
      { nome: 'Telha Termoforro', metros: 70, valor: 9181.2 },
      { nome: 'Telha Termo', metros: 54.02, valor: 4679.56 },
    ])
  })

  it('🔴 item de negócio fora das vendas do mês não entra — a lista é das vendas que a tela contou', () => {
    const v = agregarVisaoGeral(
      linhas({
        vendas: [{ id: 'n1', vendedor_id: 'k', valor_estimado: 1 }],
        produtos: [
          { negocio_id: 'n1', quantidade_m: 5, subtotal: 50, produto: { nome: 'Telha Simples' }, descricao: null },
          { negocio_id: 'outro', quantidade_m: 999, subtotal: 9999, produto: { nome: 'Telha Simples' }, descricao: null },
        ],
      }),
    )
    expect(v.porProduto).toEqual([{ nome: 'Telha Simples', metros: 5, valor: 50 }])
  })

  it('item sem produto cadastrado usa a descrição do orçamento, e sem as duas diz que não tem cadastro', () => {
    const v = agregarVisaoGeral(
      linhas({
        vendas: [{ id: 'n1', vendedor_id: 'k', valor_estimado: 1 }],
        produtos: [
          { negocio_id: 'n1', quantidade_m: 3, subtotal: 30, produto: null, descricao: '  Rufo sob medida ' },
          { negocio_id: 'n1', quantidade_m: 2, subtotal: 20, produto: null, descricao: null },
        ],
      }),
    )
    expect(v.porProduto.map((p) => p.nome)).toEqual(['Rufo sob medida', 'Produto sem cadastro'])
  })

  it('🔴 produto ativo do catálogo que não vendeu aparece no fim, com zero — o menos vendido também é resposta', () => {
    const v = agregarVisaoGeral(
      linhas({
        vendas: [{ id: 'n1', vendedor_id: 'k', valor_estimado: 1 }],
        produtos: [{ negocio_id: 'n1', quantidade_m: 70, subtotal: 9181.2, produto: { nome: 'Telha Termoforro' }, descricao: null }],
        catalogo: [{ nome: 'Telha Termoforro' }, { nome: 'Telha Simples' }, { nome: ' Telha Semi Termo ' }],
      }),
    )
    expect(v.porProduto).toEqual([
      { nome: 'Telha Termoforro', metros: 70, valor: 9181.2 },
      { nome: 'Telha Semi Termo', metros: 0, valor: 0 },
      { nome: 'Telha Simples', metros: 0, valor: 0 },
    ])
  })

  it('mês sem venda ainda lista o catálogo com zero — e sem catálogo, lista vazia', () => {
    expect(agregarVisaoGeral(linhas({ catalogo: [{ nome: 'Telha Termo' }] })).porProduto).toEqual([{ nome: 'Telha Termo', metros: 0, valor: 0 }])
    expect(agregarVisaoGeral(linhas({})).porProduto).toEqual([])
  })

  it('empate em metros desempata pelo valor e depois pelo nome', () => {
    const v = agregarVisaoGeral(
      linhas({
        vendas: [{ id: 'n1', vendedor_id: 'k', valor_estimado: 1 }],
        produtos: [
          { negocio_id: 'n1', quantidade_m: 10, subtotal: 100, produto: { nome: 'B' }, descricao: null },
          { negocio_id: 'n1', quantidade_m: 10, subtotal: 100, produto: { nome: 'A' }, descricao: null },
          { negocio_id: 'n1', quantidade_m: 10, subtotal: 500, produto: { nome: 'C' }, descricao: null },
        ],
      }),
    )
    expect(v.porProduto.map((p) => p.nome)).toEqual(['C', 'A', 'B'])
  })
})

describe('visão geral — estoque de agora', () => {
  it('soma por categoria na unidade de cada uma, na ordem de sempre (bobina, isolante, cola, filme)', () => {
    const v = agregarVisaoGeral(
      linhas({
        materiais: [
          { categoria: 'FILME', unidade: 'm2', estoque_atual: '120.5' },
          { categoria: 'BOBINA', unidade: 'kg', estoque_atual: 1000 },
          { categoria: 'ISOLANTE', unidade: 'un', estoque_atual: 30 },
          { categoria: 'BOBINA', unidade: 'kg', estoque_atual: '2500' },
          { categoria: 'COLA', unidade: 'kg', estoque_atual: null },
        ],
      }),
    )
    expect(v.estoque).toEqual([
      { rotulo: 'Bobina', unidade: 'kg', quantidade: 3500 },
      { rotulo: 'Isolante', unidade: 'un', quantidade: 30 },
      { rotulo: 'Cola', unidade: 'kg', quantidade: 0 },
      { rotulo: 'Filme', unidade: 'm²', quantidade: 120.5 },
    ])
  })

  it('🔴 kg e unidade nunca se somam — categoria com duas unidades vira duas linhas', () => {
    const v = agregarVisaoGeral(
      linhas({
        materiais: [
          { categoria: 'ISOLANTE', unidade: 'un', estoque_atual: 5 },
          { categoria: 'ISOLANTE', unidade: 'kg', estoque_atual: 40 },
        ],
      }),
    )
    expect(v.estoque).toEqual([
      { rotulo: 'Isolante', unidade: 'kg', quantidade: 40 },
      { rotulo: 'Isolante', unidade: 'un', quantidade: 5 },
    ])
  })

  it('categoria fora do catálogo aparece depois das conhecidas, com o próprio nome', () => {
    const v = agregarVisaoGeral(
      linhas({
        materiais: [
          { categoria: 'PARAFUSO', unidade: 'un', estoque_atual: 7 },
          { categoria: 'OUTRO', unidade: null, estoque_atual: 1 },
          { categoria: 'COLA', unidade: 'kg', estoque_atual: 2 },
        ],
      }),
    )
    expect(v.estoque).toEqual([
      { rotulo: 'Cola', unidade: 'kg', quantidade: 2 },
      { rotulo: 'Outro', unidade: '', quantidade: 1 },
      { rotulo: 'PARAFUSO', unidade: 'un', quantidade: 7 },
    ])
  })
})

describe('visão geral — o recorte do mês', () => {
  it('🔴 o início do mês é meia-noite de São Paulo, a MESMA string da tela de vendas do mês', () => {
    expect(inicioDoMesSP('2026-09-13')).toBe('2026-09-01T00:00:00-03:00')
    expect(inicioDoMesSP('2026-12-31')).toBe('2026-12-01T00:00:00-03:00')
  })
})
