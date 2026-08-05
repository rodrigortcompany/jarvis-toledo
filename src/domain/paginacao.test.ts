import { describe, it, expect } from 'vitest'
import { hrefPagina, janelaDePaginas, paginar, POR_PAGINA } from './paginacao'

describe('paginar', () => {
  it('primeira página de 2 mil orçamentos', () => {
    const p = paginar('1', 2000)
    expect(p.totalPaginas).toBe(Math.ceil(2000 / POR_PAGINA))
    expect(p.de).toBe(0)
    expect(p.ate).toBe(POR_PAGINA - 1)
    expect(p.primeiro).toBe(1)
    expect(p.ultimo).toBe(POR_PAGINA)
    expect(p.temAnterior).toBe(false)
    expect(p.temProxima).toBe(true)
  })

  it('página do meio calcula o range certo', () => {
    const p = paginar('3', 2000, 50)
    expect(p.de).toBe(100)
    expect(p.ate).toBe(149)
    expect(p.primeiro).toBe(101)
    expect(p.ultimo).toBe(150)
  })

  it('última página não passa do total', () => {
    const p = paginar('3', 105, 50)
    expect(p.primeiro).toBe(101)
    expect(p.ultimo).toBe(105) // não 150
    expect(p.temProxima).toBe(false)
  })

  it('página além do fim volta para a última, não para o vazio', () => {
    // Acontece toda vez que alguém está na página 7 e filtra: cair numa tela
    // vazia parece "o filtro não achou nada" quando na verdade achou.
    const p = paginar('99', 105, 50)
    expect(p.pagina).toBe(3)
    expect(p.ultimo).toBe(105)
  })

  it('lista vazia continua sendo 1 página, sem números negativos', () => {
    const p = paginar('1', 0)
    expect(p.totalPaginas).toBe(1)
    expect(p.primeiro).toBe(0)
    expect(p.ultimo).toBe(0)
    expect(p.temProxima).toBe(false)
  })

  it('lixo na URL cai na página 1', () => {
    for (const v of ['0', '-3', 'banana', '', null, undefined, '1.5e9']) {
      expect(paginar(v, 500).pagina).toBeGreaterThanOrEqual(1)
    }
  })
})

describe('janelaDePaginas', () => {
  it('poucas páginas: mostra todas', () => {
    expect(janelaDePaginas(1, 3)).toEqual([1, 2, 3])
  })

  it('muitas páginas: primeira, vizinhas, última', () => {
    expect(janelaDePaginas(20, 40)).toEqual([1, null, 19, 20, 21, null, 40])
  })

  it('buraco de exatamente uma página vira o número, não reticências', () => {
    // "1 … 3" ocupa mais espaço que "1 2 3" e esconde uma página a um clique.
    expect(janelaDePaginas(3, 10)).toEqual([1, 2, 3, 4, null, 10])
  })

  it('uma página só não vira régua', () => {
    expect(janelaDePaginas(1, 1)).toEqual([1])
  })
})

describe('hrefPagina preserva os filtros', () => {
  const filtros = { q: 'silva', status: 'PAGO', periodo: 'mes', vendedora: 'abc' }

  it('mantém tudo ao trocar de página', () => {
    const h = hrefPagina('/painel/orcamentos', filtros, 3)
    expect(h).toContain('q=silva')
    expect(h).toContain('status=PAGO')
    expect(h).toContain('periodo=mes')
    expect(h).toContain('pagina=3')
  })

  it('página 1 não polui a URL', () => {
    expect(hrefPagina('/painel/orcamentos', filtros, 1)).not.toContain('pagina')
  })

  it('filtro vazio não vira parâmetro', () => {
    expect(hrefPagina('/painel/orcamentos', { q: '', status: '  ' }, 2)).toBe('/painel/orcamentos?pagina=2')
  })

  it('ok/erro NÃO viajam: o pop-up voltaria do nada a cada troca de página', () => {
    const h = hrefPagina('/painel/orcamentos', { ok: 'Nota lançada', erro: 'x', q: 'silva' }, 2)
    expect(h).not.toContain('ok=')
    expect(h).not.toContain('erro=')
    expect(h).toContain('q=silva')
  })

  it('a página que já está na URL não é copiada para o link novo', () => {
    const h = hrefPagina('/painel/orcamentos', { pagina: '7', q: 'a' }, 2)
    expect(h).toContain('pagina=2')
    expect(h).not.toContain('pagina=7')
  })
})
