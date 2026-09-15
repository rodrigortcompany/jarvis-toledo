import { describe, it, expect } from 'vitest'
import {
  MAX_LINHAS_LISTA,
  agregarVisaoGeral,
  cortarParaParede,
  inicioDoMesSP,
  type LinhasVisaoGeral,
} from '@/domain/visao-geral'

const linhas = (parcial: Partial<LinhasVisaoGeral>): LinhasVisaoGeral => ({
  vendas: [],
  produtos: [],
  vendedores: [],
  perfis: [],
  catalogo: [],
  materiais: [],
  temMovimentacao: false,
  ...parcial,
})

const item = (negocio_id: string, produto_id: string | null, nome: string | null, quantidade_m: number | string, subtotal: number | string) => ({
  negocio_id,
  produto_id,
  quantidade_m,
  subtotal,
  produto: nome == null ? null : { nome },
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

describe('visão geral — peça vendida por unidade (15/09/2026)', () => {
  it('🔴 parafuso entra no valor, mas não vira metro no ranking', () => {
    const v = agregarVisaoGeral(
      linhas({
        vendas: [{ id: 'n1', vendedor_id: 'k', valor_estimado: 715 }],
        produtos: [
          item('n1', 'telha', 'Telha Simples', 10, 500),
          { ...item('n1', 'parafuso', 'Parafuso costura', 500, 215), unidade: 'UN' },
        ],
      }),
    )
    expect(v.porProduto).toEqual([
      { nome: 'Telha Simples', metros: 10, valor: 500 },
      { nome: 'Parafuso costura', metros: 0, valor: 215 },
    ])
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
  it('agrupa pelo produto, do que mais vendeu em metros para o que menos vendeu', () => {
    const v = agregarVisaoGeral(
      linhas({
        vendas: [
          { id: 'n1', vendedor_id: 'k', valor_estimado: 1 },
          { id: 'n2', vendedor_id: 'k', valor_estimado: 1 },
        ],
        produtos: [
          item('n1', 'p-termo', 'Telha Termo', '44.02', '3779.56'),
          item('n1', 'p-forro', 'Telha Termoforro', 70, 9181.2),
          item('n2', 'p-termo', 'Telha Termo', 10, 900),
        ],
      }),
    )
    expect(v.porProduto).toEqual([
      { nome: 'Telha Termoforro', metros: 70, valor: 9181.2 },
      { nome: 'Telha Termo', metros: 54.02, valor: 4679.56 },
    ])
  })

  it('🔴 agrupa pelo ID, não pelo nome — dois cadastros com o mesmo nome não viram um só, e caixa diferente não separa o mesmo produto', () => {
    const v = agregarVisaoGeral(
      linhas({
        vendas: [{ id: 'n1', vendedor_id: 'k', valor_estimado: 1 }],
        produtos: [item('n1', 'p1', 'Telha Termo', 10, 100), item('n1', 'p1', 'telha termo', 5, 50), item('n1', 'p2', 'Telha Termo', 1, 10)],
      }),
    )
    expect(v.porProduto).toEqual([
      { nome: 'Telha Termo', metros: 15, valor: 150 },
      { nome: 'Telha Termo', metros: 1, valor: 10 },
    ])
  })

  it('🔴 o embed do produto vindo como LISTA (formato do PostgREST) não vira "sem cadastro"', () => {
    const v = agregarVisaoGeral(
      linhas({
        vendas: [{ id: 'n1', vendedor_id: 'k', valor_estimado: 1 }],
        produtos: [{ negocio_id: 'n1', produto_id: 'p1', quantidade_m: 3, subtotal: 30, produto: [{ nome: 'Telha Simples' }] }],
      }),
    )
    expect(v.porProduto.map((p) => p.nome)).toEqual(['Telha Simples'])
  })

  it('🔴 item de negócio fora das vendas do mês não entra — a lista é das vendas que a tela contou', () => {
    const v = agregarVisaoGeral(
      linhas({
        vendas: [{ id: 'n1', vendedor_id: 'k', valor_estimado: 1 }],
        produtos: [item('n1', 'p1', 'Telha Simples', 5, 50), item('outro', 'p1', 'Telha Simples', 999, 9999)],
      }),
    )
    expect(v.porProduto).toEqual([{ nome: 'Telha Simples', metros: 5, valor: 50 }])
  })

  it('🔴 item fora do catálogo NUNCA mostra o texto livre do orçamento (rota pública) — todos viram uma linha só', () => {
    const v = agregarVisaoGeral(
      linhas({
        vendas: [{ id: 'n1', vendedor_id: 'k', valor_estimado: 1 }],
        produtos: [
          { ...item('n1', null, null, 3, 30), descricao: 'Rufo da obra do Sr. Fulano, Rua X 123' },
          item('n1', null, null, 2, 20),
        ] as LinhasVisaoGeral['produtos'],
      }),
    )
    expect(v.porProduto).toEqual([{ nome: 'Item fora do catálogo', metros: 5, valor: 50 }])
    expect(JSON.stringify(v)).not.toMatch(/Fulano/)
  })

  it('produto com id mas sem nome no embed usa o nome do catálogo; sem os dois, diz que não tem cadastro', () => {
    const v = agregarVisaoGeral(
      linhas({
        vendas: [{ id: 'n1', vendedor_id: 'k', valor_estimado: 1 }],
        produtos: [item('n1', 'p1', null, 3, 30), item('n1', 'p-apagado', null, 2, 20)],
        catalogo: [{ id: 'p1', nome: 'Telha Semi Termo' }],
      }),
    )
    expect(v.porProduto.map((p) => p.nome)).toEqual(['Telha Semi Termo', 'Produto sem cadastro'])
  })

  it('🔴 produto ativo do catálogo que não vendeu aparece no fim, com zero — o menos vendido também é resposta', () => {
    const v = agregarVisaoGeral(
      linhas({
        vendas: [{ id: 'n1', vendedor_id: 'k', valor_estimado: 1 }],
        produtos: [item('n1', 'p-forro', 'Telha Termoforro', 70, 9181.2)],
        catalogo: [
          { id: 'p-forro', nome: 'Telha Termoforro' },
          { id: 'p-simples', nome: 'Telha Simples' },
          { id: 'p-semi', nome: ' Telha Semi Termo ' },
        ],
      }),
    )
    expect(v.porProduto).toEqual([
      { nome: 'Telha Termoforro', metros: 70, valor: 9181.2 },
      { nome: 'Telha Semi Termo', metros: 0, valor: 0 },
      { nome: 'Telha Simples', metros: 0, valor: 0 },
    ])
  })

  it('empate em metros desempata pelo valor e depois pelo nome', () => {
    const v = agregarVisaoGeral(
      linhas({
        vendas: [{ id: 'n1', vendedor_id: 'k', valor_estimado: 1 }],
        produtos: [item('n1', 'b', 'B', 10, 100), item('n1', 'a', 'A', 10, 100), item('n1', 'c', 'C', 10, 500)],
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

  it('🔴 a mesma unidade escrita de jeitos diferentes (KG, kg, m², m2) soma junto', () => {
    const v = agregarVisaoGeral(
      linhas({
        materiais: [
          { categoria: 'BOBINA', unidade: 'KG', estoque_atual: 10 },
          { categoria: 'BOBINA', unidade: ' kg ', estoque_atual: 5 },
          { categoria: 'FILME', unidade: 'm²', estoque_atual: 2 },
          { categoria: 'FILME', unidade: 'M2', estoque_atual: 3 },
        ],
      }),
    )
    expect(v.estoque).toEqual([
      { rotulo: 'Bobina', unidade: 'kg', quantidade: 15 },
      { rotulo: 'Filme', unidade: 'm²', quantidade: 5 },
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

  it('🔴 estoque NUNCA LANÇADO não é estoque zero — sem movimentação e com tudo em zero, a tela não pode dizer "0 kg"', () => {
    const zerado = [{ categoria: 'BOBINA', unidade: 'kg', estoque_atual: 0 }]
    expect(agregarVisaoGeral(linhas({ materiais: zerado, temMovimentacao: false })).estoqueLancado).toBe(false)
    // Com movimentação, zero é zero de verdade: consumiu tudo.
    expect(agregarVisaoGeral(linhas({ materiais: zerado, temMovimentacao: true })).estoqueLancado).toBe(true)
    // Saldo diferente de zero já é prova de lançamento (carga inicial por ajuste direto).
    expect(agregarVisaoGeral(linhas({ materiais: [{ categoria: 'BOBINA', unidade: 'kg', estoque_atual: 12 }] })).estoqueLancado).toBe(true)
  })
})

describe('visão geral — o que viaja para a parede', () => {
  it(`🔴 lista maior que ${MAX_LINHAS_LISTA} linhas viaja cortada, com a contagem do resto — quem cai no "+N" não vai no JSON público`, () => {
    const lista = Array.from({ length: 9 }, (_, i) => ({ nome: `V${i}` }))
    const cortada = cortarParaParede(lista)
    expect(cortada.itens).toHaveLength(MAX_LINHAS_LISTA - 1)
    expect(cortada.alem).toBe(9 - (MAX_LINHAS_LISTA - 1))
    expect(cortada.itens.length + cortada.alem).toBe(9)
  })

  it(`lista que cabe (até ${MAX_LINHAS_LISTA}) viaja inteira, sem "+N"`, () => {
    const lista = Array.from({ length: MAX_LINHAS_LISTA }, (_, i) => ({ nome: `V${i}` }))
    expect(cortarParaParede(lista)).toEqual({ itens: lista, alem: 0 })
    expect(cortarParaParede([])).toEqual({ itens: [], alem: 0 })
  })
})

describe('visão geral — o recorte do mês', () => {
  it('🔴 o início do mês é meia-noite de São Paulo, a MESMA string da tela de vendas do mês', () => {
    expect(inicioDoMesSP('2026-09-13')).toBe('2026-09-01T00:00:00-03:00')
    expect(inicioDoMesSP('2026-12-31')).toBe('2026-12-01T00:00:00-03:00')
  })
})
