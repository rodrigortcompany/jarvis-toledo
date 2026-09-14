// OS PAINÉIS DA PAREDE, UM POR VEZ, COM A REGRA QUE CADA UM CARREGA.
//
// Cada teste aqui é uma frase que alguém na fábrica leria errado se a regra
// quebrasse: "0%" que é na verdade "ninguém cadastrou meta", "1 máquina fora"
// que não diz qual.

import { describe, it, expect, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import {
  MEDIDA,
  PainelEntregas,
  PainelEstoque,
  PainelFinanceiro,
  PainelFunil,
  PainelProducao,
  PainelVendasMes,
  PainelVisaoGeral,
} from './paineis'

afterEach(cleanup)

describe('painel de vendas do mês', () => {
  it('🔴 sem meta cadastrada o painel diz que não sabe, não mostra 0%', () => {
    render(<PainelVendasMes d={{ realizado: 120_000, meta: null, percentual: null, noRitmo: null, ritmoPct: null, falta: null }} />)
    expect(document.body.textContent).toMatch(/sem meta/i)
    expect(document.body.textContent).not.toMatch(/0%/)
  })

  it('com meta mostra o vendido, a meta e o percentual', () => {
    render(<PainelVendasMes d={{ realizado: 120_000, meta: 200_000, percentual: 60, noRitmo: true, ritmoPct: 43.3, falta: 80_000 }} />)
    expect(document.body.textContent).toMatch(/R\$\s?120\.000/)
    expect(document.body.textContent).toMatch(/R\$\s?200\.000/)
    expect(document.body.textContent).toMatch(/60%/)
  })
})

describe('🔴 vendas: fato no lugar da frase, verde só no ritmo e a marca do ritmo — B3', () => {
  it('abaixo do ritmo: "Faltam R$ X · Y% do mês já passou", barra branca e marca "ritmo de hoje"', () => {
    const { container } = render(<PainelVendasMes d={{ realizado: 12_961, meta: 750_000, percentual: 1.7, noRitmo: false, ritmoPct: 43.3, falta: 737_039 }} />)
    const texto = container.textContent ?? ''
    expect(texto).toMatch(/Faltam R\$\s?737\.039 · 43% do mês já passou/)
    expect(texto).not.toMatch(/precisa de você/i)
    expect(texto).toMatch(/ritmo de hoje/)
    const preenchimento = container.querySelector<HTMLElement>('[role="presentation"] > div')
    expect(preenchimento?.style.background).toBe('var(--tv-texto)')
    // A marca fica onde a barra deveria estar hoje.
    expect(container.querySelector<HTMLElement>('[aria-hidden][style*="left: 43.3%"]')).not.toBeNull()
  })

  it('no ritmo, a barra da meta é verde', () => {
    const { container } = render(<PainelVendasMes d={{ realizado: 400_000, meta: 750_000, percentual: 53.3, noRitmo: true, ritmoPct: 43.3, falta: 350_000 }} />)
    expect(container.querySelector<HTMLElement>('[role="presentation"] > div')?.style.background).toBe('var(--tv-verde)')
  })

  it('🔴 meta batida vira "Meta do mês batida" com o valor, e o ouro passa para essa linha (um ouro por tela)', () => {
    const { container } = render(<PainelVendasMes d={{ realizado: 800_000, meta: 750_000, percentual: 106.7, noRitmo: true, ritmoPct: 43.3, falta: 0 }} />)
    const bateu = [...container.querySelectorAll<HTMLElement>('p')].find((p) => /Meta do mês batida/.test(p.textContent ?? ''))
    expect(bateu?.textContent).toMatch(/R\$\s?750\.000/)
    expect(bateu?.style.color).toBe('var(--tv-ouro)')
    expect(container.querySelectorAll('[style*="--tv-ouro"]')).toHaveLength(1)
    expect(container.textContent).not.toMatch(/Faltam/)
  })

  it('sem meta mantém o comportamento: sem percentual, sem fato, sem marca de ritmo', () => {
    const { container } = render(<PainelVendasMes d={{ realizado: 120_000, meta: null, percentual: null, noRitmo: null, ritmoPct: null, falta: null }} />)
    expect(container.textContent).not.toMatch(/Faltam|ritmo de hoje|%/)
  })
})

describe('🔴 neon só quando há resultado — B4', () => {
  // "0 m²" brilhando, a 6 metros, lia como conquista.
  const cor = (container: HTMLElement, texto: RegExp) =>
    [...container.querySelectorAll<HTMLElement>('p')].find((p) => texto.test(p.textContent ?? '') && p.style.color)?.style.color

  it('produção: m² zero em branco e sem halo, m² produzido em verde neon com halo', () => {
    const zero = render(<PainelProducao d={{ emProducao: 0, naFila: 1, produzidoM2: 0, maquinasFora: 0, maquinas: [] }} />)
    const halo = (container: HTMLElement, texto: RegExp) =>
      [...container.querySelectorAll<HTMLElement>('p')].find((p) => texto.test(p.textContent ?? '') && p.style.color)?.style.textShadow
    expect(cor(zero.container, /^0m²$/)).toBe('var(--tv-texto)')
    expect(halo(zero.container, /^0m²$/)).toBe('none')
    zero.unmount()
    const feito = render(<PainelProducao d={{ emProducao: 0, naFila: 1, produzidoM2: 1_234, maquinasFora: 0, maquinas: [] }} />)
    expect(cor(feito.container, /^1\.234m²$/)).toBe('var(--tv-verde)')
    expect(halo(feito.container, /^1\.234m²$/)).toMatch(/--tv-verde-brilho/)
    // Zero continua apagado mesmo com o vizinho aceso.
    expect(halo(feito.container, /^0$/)).toBe('none')
  })

  it('entregas, financeiro e vendas: zero nunca brilha', () => {
    const e = render(<PainelEntregas d={{ emRota: 0, entreguesNoMes: 0, prontosParaCarregar: 0, previstasHoje: 0 }} />)
    expect(e.container.querySelector('[style*="-brilho"]')).toBeNull()
    e.unmount()
    const f = render(<PainelFinanceiro d={{ aReceber: 0, vencido: 0, recebidoNoMes: 0 }} />)
    expect(f.container.querySelector('[style*="-brilho"]')).toBeNull()
    f.unmount()
    const v = render(<PainelVendasMes d={{ realizado: 0, meta: null, percentual: null, noRitmo: null, ritmoPct: null, falta: null }} />)
    expect(v.container.querySelector('[style*="-brilho"]')).toBeNull()
  })

  it('🔴 números em Bebas (`tv-num`) e unidade FORA dele — Bebas só tem maiúscula, "1.234 M²" leria como milhões', () => {
    const { container } = render(<PainelProducao d={{ emProducao: 3, naFila: 7, produzidoM2: 1_234, maquinasFora: 0, maquinas: [] }} />)
    const numero = [...container.querySelectorAll<HTMLElement>('p')].find((p) => /^1\.234m²$/.test(p.textContent ?? ''))
    expect(numero?.className).toMatch(/tv-num/)
    const unidade = [...(numero?.querySelectorAll('span') ?? [])].find((x) => x.textContent === 'm²')
    expect(unidade?.className).toMatch(/tv-mono/)
  })

  it('frase de estado vazio tem o tamanho de linha (56px), nunca o do número — verde se é bom, suave se é neutro', () => {
    const p = render(<PainelProducao d={{ emProducao: 3, naFila: 7, produzidoM2: 0, maquinasFora: 0, maquinas: [] }} />)
    const maquinas = [...p.container.querySelectorAll<HTMLElement>('p')].find((x) => /marcada como parada/.test(x.textContent ?? ''))
    expect(maquinas?.style.color).toBe('var(--tv-verde)')
    p.unmount()
    const e = render(<PainelEntregas d={{ emRota: 0, entreguesNoMes: 0, prontosParaCarregar: 0, previstasHoje: 0 }} />)
    const prevista = [...e.container.querySelectorAll<HTMLElement>('p')].find((x) => /Nenhuma prevista/.test(x.textContent ?? ''))
    expect(prevista?.style.color).toBe('var(--tv-suave)')
  })

  it('funil: etapa sem negócio mostra "—" em cor suave, não "sem negócio"', () => {
    const { container } = render(<PainelFunil d={[{ etapa: 'Novo lead', valor: 50_000, quantidade: 10 }, { etapa: 'Negociação', valor: 0, quantidade: 0 }]} />)
    expect(container.textContent).not.toMatch(/sem negócio/)
    const traco = [...container.querySelectorAll<HTMLElement>('span')].find((x) => x.textContent === '—')
    expect(traco?.style.color).toBe('var(--tv-suave)')
  })
})

describe('🔴 a régua da parede em 1920x1080 bate com o que a crítica pediu — B1, B6', () => {
  // O jsdom descarta `clamp(…min(…)…)` no estilo inline, então o tamanho não dá
  // para ler do DOM: a prova é resolver a própria régua na TV de referência.
  // Sem isto, alguém "ajusta" um vh e o rótulo volta para 17px sem nenhum teste
  // perceber.
  const em1080p = (medida: string) => {
    const m = /^clamp\((\d+(?:\.\d+)?)px, (?:min\((\d+(?:\.\d+)?)vh, (\d+(?:\.\d+)?)vw\)|(\d+(?:\.\d+)?)vh), (\d+(?:\.\d+)?)px\)$/.exec(medida)
    if (!m) throw new Error(`medida fora do formato: ${medida}`)
    const [, piso, vh, vw, soVh, teto] = m
    const preferido = soVh ? (Number(soVh) * 1080) / 100 : Math.min((Number(vh) * 1080) / 100, (Number(vw) * 1920) / 100)
    return Math.min(Number(teto), Math.max(Number(piso), preferido))
  }

  it('rótulo mono ≈ 26px (nunca abaixo dos 24 que a crítica mediu como legíveis), título 64–76px, relógio ≈ 48px, alarme ≈ 44px, frase vazia ≈ 56px, respiro vertical ≥ 5vh', () => {
    expect(em1080p(MEDIDA.rotulo)).toBeGreaterThanOrEqual(24)
    expect(em1080p(MEDIDA.rotulo)).toBeLessThanOrEqual(28)
    expect(em1080p(MEDIDA.titulo)).toBeGreaterThanOrEqual(64)
    expect(em1080p(MEDIDA.titulo)).toBeLessThanOrEqual(76)
    expect(em1080p(MEDIDA.relogio)).toBeCloseTo(48, 0)
    expect(em1080p(MEDIDA.alarme)).toBeCloseTo(44, 0)
    expect(em1080p(MEDIDA.linha)).toBeCloseTo(56, 0)
    expect(em1080p(MEDIDA.margemVertical)).toBeGreaterThanOrEqual(1080 * 0.05)
    // O título diz em que tela se está: maior que o relógio, e o rótulo maior que o cromo.
    expect(em1080p(MEDIDA.titulo)).toBeGreaterThan(em1080p(MEDIDA.relogio))
    expect(em1080p(MEDIDA.rotulo)).toBeGreaterThan(em1080p(MEDIDA.cromo))
  })
})

describe('🔴 rótulo legível a 6 metros — B1', () => {
  it('rótulo de cartão no estilo da parede do RastreIA: mono caixa-alta espaçada, em --tv-suave (9,41:1)', () => {
    const { container } = render(<PainelProducao d={{ emProducao: 3, naFila: 7, produzidoM2: 0, maquinasFora: 0, maquinas: [] }} />)
    const rotulo = [...container.querySelectorAll<HTMLElement>('p')].find((x) => x.textContent === 'Ordens rodando agora')
    expect(rotulo?.style.color).toBe('var(--tv-suave)')
    expect(rotulo?.className).toMatch(/tv-mono/)
    expect(rotulo?.className).toMatch(/uppercase/)
    // O tamanho não dá para ler do DOM (o jsdom descarta clamp com min): quem prova é a régua acima.
    // Rótulo e apoio que repetiam a ideia viraram uma frase só.
    expect(container.textContent).not.toMatch(/ordens rodando(?! agora)/i)
  })

  it('financeiro: rótulo e valor na mesma grade de duas colunas, não nas bordas opostas', () => {
    const { container } = render(<PainelFinanceiro d={{ aReceber: 80_000, vencido: 0, recebidoNoMes: 40_000 }} />)
    const grades = [...container.querySelectorAll<HTMLElement>('div')].filter((x) => x.style.gridTemplateColumns === 'minmax(0, 0.8fr) minmax(0, 1.2fr)')
    expect(grades).toHaveLength(3)
    expect(container.innerHTML).not.toMatch(/justify-between/)
  })
})

describe('painel de produção', () => {
  it('🔴 máquina parada aparece com o nome — "1 fora" não diz qual', () => {
    render(<PainelProducao d={{ emProducao: 3, naFila: 7, produzidoM2: 1200, maquinasFora: 1, maquinas: [{ nome: 'TM40/980', operando: false }] }} />)
    expect(document.body.textContent).toMatch(/TM40\/980/)
  })

  it('nenhuma máquina parada é dito com palavras, não com um "0" solto — e diz que é o que foi MARCADO', () => {
    render(<PainelProducao d={{ emProducao: 3, naFila: 7, produzidoM2: 1200, maquinasFora: 0, maquinas: [] }} />)
    expect(document.body.textContent).toMatch(/nenhuma máquina marcada como parada/i)
  })
})

describe('painel de entregas', () => {
  it('dia sem entrega prevista diz isso com palavras — "0" sozinho parece defeito', () => {
    render(<PainelEntregas d={{ emRota: 2, entreguesNoMes: 14, prontosParaCarregar: 5, previstasHoje: 0 }} />)
    expect(document.body.textContent).toMatch(/nenhuma prevista para hoje/i)
    expect(document.body.textContent).toMatch(/em rota/i)
  })

  it('com carga prevista para hoje mostra quantas, e cada número diz de quando é', () => {
    render(<PainelEntregas d={{ emRota: 2, entreguesNoMes: 14, prontosParaCarregar: 5, previstasHoje: 3 }} />)
    const texto = document.body.textContent ?? ''
    expect(texto).not.toMatch(/nenhuma prevista/i)
    expect(texto).toMatch(/prevista?s? para hoje/i)
    expect(texto).toMatch(/em rota agora/i)
    expect(texto).toMatch(/entregues no mês/i)
    expect(texto).toMatch(/14/)
  })
})

describe('painel do funil', () => {
  it('🔴 etapa sem negócio continua no funil — sumir com ela muda a forma do funil', () => {
    render(<PainelFunil d={[{ etapa: 'Novo lead', valor: 50_000, quantidade: 10 }, { etapa: 'Negociação', valor: 0, quantidade: 0 }]} />)
    expect(document.body.textContent).toMatch(/Negociação/)
  })

  it('mostra quantos e quanto em cada etapa, e diz que é foto de agora', () => {
    render(<PainelFunil d={[{ etapa: 'Novo lead', valor: 50_000, quantidade: 10 }, { etapa: 'Em orçamento', valor: 120_000, quantidade: 3 }]} />)
    const texto = document.body.textContent ?? ''
    expect(texto).toMatch(/R\$\s?50\.000/)
    expect(texto).toMatch(/R\$\s?120\.000/)
    expect(texto).toMatch(/agora/i)
  })

  it('🔴 etapa zerada não estampa "R$ 0" — lê como negócio de valor zero', () => {
    render(<PainelFunil d={[{ etapa: 'Novo lead', valor: 50_000, quantidade: 10 }, { etapa: 'Negociação', valor: 0, quantidade: 0 }]} />)
    expect(document.body.textContent).not.toMatch(/R\$\s?0(?![\d.])/)
  })
})

describe('🔴 número nunca é cortado, e R$ 0 não finge valor — onda final', () => {
  // Um valor cortado se lê como OUTRO valor (`DESIGN.md`, Metric): "R$ 1.234.5…"
  // a 6 metros é "um milhão e pouco" ou "mil e pouco", dependendo de onde corta.
  const semCorte = (el: HTMLElement) => {
    expect(el.querySelector('.truncate')).toBeNull()
    expect(el.textContent).not.toMatch(/…/)
  }

  it('funil: valor de sete dígitos aparece inteiro, sem truncate', () => {
    const { container } = render(<PainelFunil d={[{ etapa: 'Em negociação com o cliente final', valor: 1_234_567.89, quantidade: 3 }]} />)
    expect(container.textContent).toMatch(/R\$\s?1\.234\.568/)
    semCorte(container)
  })

  it('🔴 funil: etapa COM negócio mas sem valor mostra "—", nunca "R$ 0"', () => {
    const { container } = render(<PainelFunil d={[{ etapa: 'Novo lead', valor: 0, quantidade: 4 }]} />)
    expect(container.textContent).toMatch(/—/)
    expect(container.textContent).not.toMatch(/R\$\s?0(?![\d.])/)
  })

  it('financeiro: valor de sete dígitos aparece inteiro, sem truncate', () => {
    const { container } = render(<PainelFinanceiro d={{ aReceber: 1_234_567.89, vencido: 1_234_567.89, recebidoNoMes: 1_234_567.89 }} />)
    expect(container.textContent?.match(/R\$\s?1\.234\.568/g)).toHaveLength(3)
    semCorte(container)
  })

  it('estoque: nome de material não usa truncate (quebra em até duas linhas)', () => {
    const { container } = render(
      <PainelEstoque d={{ abaixoDoMinimo: 1, comMinimo: 1, itens: [{ nome: 'Bobina aço pintado amadeirado escuro 3D importada', atual: 1_234_567, minimo: 2_345_678 }] }} />,
    )
    expect(container.textContent).toMatch(/1\.234\.567/)
    semCorte(container)
  })

  it('🔴 produção: máquina parada que não cabe vira "+N" — a lista não corta em silêncio', () => {
    const maquinas = Array.from({ length: 12 }, (_, i) => ({ nome: `Perfiladeira trapezoidal ${i + 1}`, operando: false }))
    const { container } = render(<PainelProducao d={{ emProducao: 0, naFila: 0, produzidoM2: 0, maquinasFora: 12, maquinas }} />)
    const listadas = maquinas.filter((m) => new RegExp(`${m.nome}(?!\\d)`).test(container.textContent ?? '')).length
    const resto = Number(/\+(\d+)/.exec(container.textContent ?? '')?.[1] ?? 0)
    expect(listadas).toBeLessThan(12)
    expect(listadas + resto).toBe(12)
  })
})

describe('painel financeiro', () => {
  it('🔴 valor vencido aparece em reais e com o nome "vencido"', () => {
    render(<PainelFinanceiro d={{ aReceber: 80_000, vencido: 12_345, recebidoNoMes: 40_000 }} />)
    expect(document.body.textContent).toMatch(/vencido/i)
    expect(document.body.textContent).toMatch(/R\$\s?12\.345/)
  })

  it('nada vencido é dito com palavras, não com "R$ 0" que parece número faltando', () => {
    render(<PainelFinanceiro d={{ aReceber: 80_000, vencido: 0, recebidoNoMes: 40_000 }} />)
    expect(document.body.textContent).toMatch(/nada vencido/i)
    expect(document.body.textContent).not.toMatch(/R\$\s?0(?![\d.])/)
  })

  it('cada número diz de quando é: a receber agora, recebido no mês', () => {
    render(<PainelFinanceiro d={{ aReceber: 80_000, vencido: 12_345, recebidoNoMes: 40_000 }} />)
    expect(document.body.textContent).toMatch(/a receber agora/i)
    expect(document.body.textContent).toMatch(/recebido no mês/i)
    expect(document.body.textContent).toMatch(/R\$\s?80\.000/)
    expect(document.body.textContent).toMatch(/R\$\s?40\.000/)
  })
})

describe('painel de estoque', () => {
  it('estoque sem item abaixo do mínimo comemora em vez de mostrar lista vazia', () => {
    render(<PainelEstoque d={{ abaixoDoMinimo: 0, comMinimo: 5, itens: [] }} />)
    expect(document.body.textContent).toMatch(/tudo acima do mínimo/i)
  })

  it('🔴 sem NENHUM mínimo cadastrado não diz "tudo acima do mínimo" — diz que falta cadastrar', () => {
    // Zero abaixo com zero réguas é verdade vazia: a parede pintava estoque em
    // dia, em verde, numa fábrica que nunca preencheu um mínimo.
    render(<PainelEstoque d={{ abaixoDoMinimo: 0, comMinimo: 0, itens: [] }} />)
    expect(document.body.textContent).not.toMatch(/tudo acima do mínimo/i)
    expect(document.body.textContent).toMatch(/nenhum mínimo de estoque cadastrado/i)
  })

  it('🔴 item abaixo do mínimo aparece com o nome, o que tem e o mínimo', () => {
    render(<PainelEstoque d={{ abaixoDoMinimo: 1, comMinimo: 5, itens: [{ nome: 'Bobina aço galvalume', atual: 1_200, minimo: 20_000 }] }} />)
    const texto = document.body.textContent ?? ''
    expect(texto).toMatch(/Bobina aço galvalume/)
    expect(texto).toMatch(/1\.200/)
    expect(texto).toMatch(/20\.000/)
    expect(texto).not.toMatch(/tudo acima/i)
  })

  it('🔴 lista longa mostra as primeiras e conta o resto — a parede não esconde material faltando', () => {
    const itens = Array.from({ length: 9 }, (_, i) => ({ nome: `Material ${i + 1}`, atual: 0, minimo: 1000 }))
    render(<PainelEstoque d={{ abaixoDoMinimo: 9, comMinimo: 12, itens }} />)
    const texto = document.body.textContent ?? ''
    expect(texto).toMatch(/Material 6/)
    expect(texto).not.toMatch(/Material 7/)
    expect(texto).toMatch(/\+3/)
  })
})

describe('🔴 visão geral — a primeira tela', () => {
  const cheia = {
    vendas: { quantidade: 2, valor: 12960.76 },
    porVendedor: {
      itens: [
        { nome: 'Kaique', quantidade: 1, valor: 9181.2 },
        { nome: 'Júlia Lima', quantidade: 1, valor: 3779.56 },
      ],
      alem: 0,
    },
    porProduto: {
      itens: [
        { nome: 'Telha Termoforro', metros: 70, valor: 9181.2 },
        { nome: 'Telha Termo', metros: 44.02, valor: 3779.56 },
      ],
      alem: 0,
    },
    estoque: [
      { rotulo: 'Bobina', unidade: 'kg', quantidade: 3500 },
      { rotulo: 'Isolante', unidade: 'un', quantidade: 30 },
      { rotulo: 'Cola', unidade: 'kg', quantidade: 0 },
      { rotulo: 'Filme', unidade: 'm²', quantidade: 120.5 },
    ],
    estoqueLancado: true,
  }

  it('mostra a quantidade de vendas, o total de todos os vendedores, o ranking, os produtos e o estoque', () => {
    const { container } = render(<PainelVisaoGeral d={cheia} />)
    const texto = container.textContent ?? ''
    expect(texto).toMatch(/visão geral/i)
    expect(texto).toMatch(/vendas fechadas no mês/i)
    expect(texto).toMatch(/R\$\s?12\.961/)
    expect(texto).toMatch(/somando todos os vendedores/i)
    expect(texto).toMatch(/Kaique/)
    expect(texto).toMatch(/Júlia Lima/)
    expect(texto).toMatch(/Telha Termoforro/)
    expect(texto).toMatch(/70 m/)
    expect(texto).toMatch(/3\.500 kg/)
    expect(texto).toMatch(/30 un/)
    expect(texto).toMatch(/121 m²/)
  })

  it('🔴 a ordem é a que o servidor mandou — do maior para o menor, o painel não reordena', () => {
    const { container } = render(<PainelVisaoGeral d={cheia} />)
    const itens = [...container.querySelectorAll('li')].map((li) => li.textContent ?? '')
    const posicao = (nome: string) => itens.findIndex((t) => t.startsWith(`${nome} `))
    expect(posicao('Kaique')).toBeGreaterThanOrEqual(0)
    expect(posicao('Kaique')).toBeLessThan(posicao('Júlia Lima'))
    expect(posicao('Telha Termoforro')).toBeGreaterThanOrEqual(0)
    expect(posicao('Telha Termoforro')).toBeLessThan(posicao('Telha Termo'))
  })

  it('🔴 mês sem venda — com o CATÁLOGO preenchido, como é em produção — diz isso com palavras nos dois cartões, sem ranking de zeros', () => {
    const catalogoZerado = {
      itens: [
        { nome: 'Telha Semi Termo', metros: 0, valor: 0 },
        { nome: 'Telha Simples', metros: 0, valor: 0 },
        { nome: 'Telha Termo', metros: 0, valor: 0 },
        { nome: 'Telha Termoforro', metros: 0, valor: 0 },
      ],
      alem: 0,
    }
    const { container } = render(
      <PainelVisaoGeral d={{ ...cheia, vendas: { quantidade: 0, valor: 0 }, porVendedor: { itens: [], alem: 0 }, porProduto: catalogoZerado }} />,
    )
    const texto = container.textContent ?? ''
    expect(texto).toMatch(/nenhuma venda fechada no mês/i)
    expect(texto).toMatch(/nenhum produto vendido no mês/i)
    expect(texto).not.toMatch(/Telha Simples/)
    expect(container.querySelectorAll('[role="presentation"]')).toHaveLength(0)
    expect(container.innerHTML).not.toContain('-brilho')
  })

  it('🔴 neon só nos dois números de cima (quantidade e total), com venda — as linhas das listas ficam brancas', () => {
    const { container } = render(<PainelVisaoGeral d={cheia} />)
    const comHalo = [...container.querySelectorAll<HTMLElement>('[style]')].filter((x) => x.style.textShadow && x.style.textShadow !== 'none')
    expect(comHalo.map((x) => x.textContent?.replace(/\s/g, ' '))).toEqual(['2', 'R$ 12.961'])
    expect(comHalo.every((x) => x.style.color === 'var(--tv-verde)')).toBe(true)
  })

  it('🔴 o "+N" é a contagem que o servidor mandou — o painel não inventa nem esconde ninguém', () => {
    const quatro = Array.from({ length: 4 }, (_, i) => ({ nome: `Vendedor ${i + 1}`, quantidade: 1, valor: 1000 - i }))
    const { container } = render(<PainelVisaoGeral d={{ ...cheia, porVendedor: { itens: quatro, alem: 5 } }} />)
    const texto = container.textContent ?? ''
    expect(quatro.every((v) => texto.includes(v.nome))).toBe(true)
    expect(texto).toMatch(/\+5 outros vendedores/)
  })

  it('🔴 nada é cortado com reticências: valores de sete dígitos e nomes longos aparecem inteiros', () => {
    const { container } = render(
      <PainelVisaoGeral
        d={{
          vendas: { quantidade: 1234, valor: 12_345_678 },
          porVendedor: { itens: [{ nome: 'Maria Aparecida dos Santos Oliveira', quantidade: 1234, valor: 12_345_678 }], alem: 0 },
          porProduto: { itens: [{ nome: 'Telha Sanduíche Termoacústica 50mm', metros: 123_456, valor: 12_345_678 }], alem: 0 },
          estoque: [{ rotulo: 'Bobina', unidade: 'kg', quantidade: 1_234_567 }],
          estoqueLancado: true,
        }}
      />,
    )
    const texto = container.textContent ?? ''
    expect(texto).toMatch(/R\$\s?12\.345\.678/)
    expect(texto).toMatch(/Maria Aparecida dos Santos Oliveira/)
    expect(texto).toMatch(/1\.234\.567 kg/)
    expect(texto).not.toContain('…')
    expect(container.querySelector('.truncate')).toBeNull()
  })

  it('🔴 produto do catálogo que não vendeu mostra "0 m" sem "R$ 0" ao lado', () => {
    const { container } = render(
      <PainelVisaoGeral d={{ ...cheia, porProduto: { itens: [...cheia.porProduto.itens, { nome: 'Telha Simples', metros: 0, valor: 0 }], alem: 0 } }} />,
    )
    const item = [...container.querySelectorAll('li')].find((li) => li.textContent?.startsWith('Telha Simples'))
    expect(item?.textContent).toMatch(/0 m/)
    expect(item?.textContent).not.toMatch(/R\$/)
  })

  it('🔴 estoque nunca lançado diz isso em cor neutra — nunca "0 kg" na primeira tela', () => {
    const zerado = cheia.estoque.map((e) => ({ ...e, quantidade: 0 }))
    const { container } = render(<PainelVisaoGeral d={{ ...cheia, estoque: zerado, estoqueLancado: false }} />)
    const texto = container.textContent ?? ''
    expect(texto).toMatch(/estoque agora/i)
    expect(texto).toMatch(/não lançado no sistema/i)
    expect(texto).not.toMatch(/0 kg/)
  })

  it('estoque lançado sem material ativo diz isso, em vez de uma grade vazia', () => {
    const { container } = render(<PainelVisaoGeral d={{ ...cheia, estoque: [] }} />)
    expect(container.textContent).toMatch(/nenhum material ativo/i)
  })

  it('🔴 os números do estoque têm UM tamanho — o maior estoque encolhido ao lado do menor cheio parecia o menor', () => {
    const { container } = render(
      <PainelVisaoGeral d={{ ...cheia, estoque: [{ rotulo: 'Bobina', unidade: 'kg', quantidade: 12_345 }, { rotulo: 'Isolante', unidade: 'un', quantidade: 30 }] }} />,
    )
    const tamanhos = [...container.querySelectorAll('dd')].map((dd) => (dd as HTMLElement).style.fontSize)
    expect(tamanhos).toHaveLength(2)
    expect(new Set(tamanhos).size).toBe(1)
  })
})

describe('🔴 vendas do mês diz de quem é o vendido quando ele não é o da empresa toda', () => {
  const base = { realizado: 12_961, meta: 750_000, percentual: 1.7, noRitmo: false, ritmoPct: 43.3, falta: 737_039 }

  it('com venda de quem não tem meta, escreve "por quem tem meta" — a visão geral ao lado soma todo mundo', () => {
    render(<PainelVendasMes d={{ ...base, soQuemTemMeta: true }} />)
    expect(document.body.textContent).toMatch(/vendido no mês por quem tem meta/i)
  })

  it('quando os dois totais batem (ou o pacote é antigo), fica só "vendido no mês"', () => {
    const { unmount } = render(<PainelVendasMes d={{ ...base, soQuemTemMeta: false }} />)
    expect(document.body.textContent).not.toMatch(/por quem tem meta/i)
    unmount()
    render(<PainelVendasMes d={base} />)
    expect(document.body.textContent).toMatch(/vendido no mês/i)
    expect(document.body.textContent).not.toMatch(/por quem tem meta/i)
  })
})
