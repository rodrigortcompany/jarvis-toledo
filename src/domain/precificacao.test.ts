import { describe, it, expect } from 'vitest'
import {
  FATOR_FAIXA,
  bloqueiaPrePintada,
  chavePreco,
  coresParaEspessura,
  adicionalPorM2,
  adicionalPorMetro,
  precoComPintura,
  faixaDeMetragem,
  opcoesCascata,
  exigeEspessura,
  precoComDesconto,
  precoDoItem,
  precoNaFaixa,
  validarPrecoPraticado,
  adicionalEletrostaticoPorMetro,
  linhasEletrostatica,
  type CorDisponivel,
  valorItemVenda,
} from './precificacao'

describe('faixaDeMetragem', () => {
  it('acima de 100 m é a melhor faixa', () => {
    expect(faixaDeMetragem(150)).toBe('ACIMA_100')
    expect(faixaDeMetragem(100)).toBe('ACIMA_100') // 100 m exatos leva o melhor preço
  })

  it('entre 50 e 100', () => {
    expect(faixaDeMetragem(99.99)).toBe('ACIMA_50')
    expect(faixaDeMetragem(50)).toBe('ACIMA_50')
  })

  it('abaixo de 50 m é a mais cara', () => {
    expect(faixaDeMetragem(49.99)).toBe('ABAIXO_50')
    expect(faixaDeMetragem(1)).toBe('ABAIXO_50')
  })

  it('metragem inválida cai na faixa mais cara (nunca dá desconto por engano)', () => {
    expect(faixaDeMetragem(0)).toBe('ABAIXO_50')
    expect(faixaDeMetragem(-10)).toBe('ABAIXO_50')
    expect(faixaDeMetragem(NaN)).toBe('ABAIXO_50')
  })
})

describe('precoNaFaixa — os fatores conferidos nas 437 linhas da planilha', () => {
  it('acima de 100 é o preço base', () => {
    expect(precoNaFaixa(43.4, 'ACIMA_100')).toBe(43.4)
  })

  it('acima de 50 = base × 1,15 (caso real da planilha)', () => {
    expect(precoNaFaixa(43.4, 'ACIMA_50')).toBe(49.91)
  })

  it('abaixo de 50 = base × 1,30', () => {
    expect(precoNaFaixa(43.4, 'ABAIXO_50')).toBe(56.42)
  })

  it('os fatores são exatamente os da planilha', () => {
    expect(FATOR_FAIXA.ACIMA_100).toBe(1)
    expect(FATOR_FAIXA.ACIMA_50).toBe(1.15)
    expect(FATOR_FAIXA.ABAIXO_50).toBe(1.3)
  })
})

describe('precoDoItem — caso real da planilha', () => {
  // Telha Simples TM25/1020 Natural 0,40: cheio 43,40 · piso 38,47
  const base = { preco_cheio_base: 43.4, preco_piso_base: 38.47 }

  it('pedido grande: preço de tabela cheio', () => {
    const p = precoDoItem(base, 200)
    expect(p.faixa).toBe('ACIMA_100')
    expect(p.cheio).toBe(43.4)
    expect(p.piso).toBe(38.47)
  })

  it('pedido pequeno encarece cheio E piso juntos', () => {
    const p = precoDoItem(base, 20)
    expect(p.faixa).toBe('ABAIXO_50')
    expect(p.cheio).toBe(56.42)
    expect(p.piso).toBe(50.01)
  })

  it('o desconto máximo não muda com a metragem (o fator vale nos dois)', () => {
    const grande = precoDoItem(base, 200).descontoMaximoPct
    const pequeno = precoDoItem(base, 20).descontoMaximoPct
    expect(grande).toBeCloseTo(pequeno!, 1)
    expect(grande).toBeCloseTo(11.4, 1)
  })

  it('produto sem piso (TERMOPIR) não inventa mínimo', () => {
    const p = precoDoItem({ preco_cheio_base: 150.39, preco_piso_base: null }, 200)
    expect(p.piso).toBeNull()
    expect(p.descontoMaximoPct).toBeNull()
  })
})

describe('validarPrecoPraticado — a trava do mínimo', () => {
  it('acima do mínimo passa', () => {
    expect(validarPrecoPraticado(40, 38.47).ok).toBe(true)
  })

  it('exatamente no mínimo passa', () => {
    expect(validarPrecoPraticado(38.47, 38.47).ok).toBe(true)
  })

  it('abaixo do mínimo NÃO passa — é a regra do Rodrigo', () => {
    const r = validarPrecoPraticado(30, 38.47)
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.motivo).toContain('abaixo do mínimo')
    expect(r.motivo).toContain('38,47')
  })

  it('a mensagem NÃO menciona a origem do piso', () => {
    const r = validarPrecoPraticado(30, 38.47)
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.motivo.toLowerCase()).not.toContain('nf')
    expect(r.motivo.toLowerCase()).not.toContain('nota')
  })

  it('meio centavo de arredondamento não barra a venda', () => {
    expect(validarPrecoPraticado(38.466, 38.47).ok).toBe(true)
  })

  it('produto sem piso passa (quem segura é a alçada da vendedora)', () => {
    expect(validarPrecoPraticado(1, null).ok).toBe(true)
  })

  it('valor negativo ou inválido é rejeitado', () => {
    expect(validarPrecoPraticado(-5, 38.47).ok).toBe(false)
    expect(validarPrecoPraticado(NaN, null).ok).toBe(false)
  })
})

describe('precoComDesconto', () => {
  it('desconto dentro do permitido passa', () => {
    const r = precoComDesconto(43.4, 10, 38.47)
    expect(r.ok).toBe(true)
    expect(r.preco).toBe(39.06)
  })

  it('desconto que fura o mínimo é barrado', () => {
    expect(precoComDesconto(43.4, 30, 38.47).ok).toBe(false)
  })

  it('desconto zero devolve o cheio', () => {
    expect(precoComDesconto(43.4, 0, 38.47).preco).toBe(43.4)
  })

  it('desconto fora da faixa 0–100 é grampeado antes de calcular', () => {
    expect(precoComDesconto(43.4, -5, 38.47).preco).toBe(43.4)
    expect(precoComDesconto(43.4, 999, null).preco).toBe(0)
  })
})

describe('coresParaEspessura — a regra do 0,50 mm', () => {
  const cores: CorDisponivel[] = [
    { nome: 'Natural 0,40', tipo: 'NATURAL', espessura_mm: 0.4 },
    { nome: 'Natural 0,50', tipo: 'NATURAL', espessura_mm: 0.5 },
    { nome: 'Branco', tipo: 'PP', espessura_mm: 0.43 },
    { nome: 'Preto', tipo: 'PP', espessura_mm: 0.43 },
    { nome: 'Cerâmica', tipo: 'PP', espessura_mm: 0.43 },
  ]

  it('0,50 mm elimina TODAS as pré-pintadas — o comentário do mapa mental', () => {
    const r = coresParaEspessura(cores, 0.5)
    expect(r.map((c) => c.nome)).toEqual(['Natural 0,50'])
    expect(r.some((c) => c.tipo === 'PP')).toBe(false)
  })

  it('0,43 mm mostra as pré-pintadas', () => {
    const r = coresParaEspessura(cores, 0.43)
    expect(r.map((c) => c.nome)).toEqual(['Branco', 'Preto', 'Cerâmica'])
  })

  it('sem espessura escolhida, mostra tudo', () => {
    expect(coresParaEspessura(cores, null)).toHaveLength(5)
  })

  it('bloqueiaPrePintada avisa que a escolha da chapa tirou as cores', () => {
    expect(bloqueiaPrePintada(cores, 0.5)).toBe(true)
    expect(bloqueiaPrePintada(cores, 0.43)).toBe(false)
    expect(bloqueiaPrePintada(cores, null)).toBe(false)
  })
})

describe('chavePreco', () => {
  it('normaliza caixa e espaço', () => {
    expect(chavePreco({ tipo: ' telha simples ', maquina: 'tm25/1020 ', espessura_mm: null, cor_interna: 'branco', cor_externa: null })).toBe(
      'TELHA SIMPLES|TM25/1020||BRANCO|',
    )
  })

  it('cores diferentes geram chaves diferentes', () => {
    const a = chavePreco({ tipo: 'T', maquina: 'M', espessura_mm: 30, cor_interna: 'Branco', cor_externa: null })
    const b = chavePreco({ tipo: 'T', maquina: 'M', espessura_mm: 30, cor_interna: null, cor_externa: 'Branco' })
    expect(a).not.toBe(b)
  })
})

describe('opcoesCascata — a cascata do mapa mental, dirigida pela matriz', () => {
  const M = [
    { tipo: 'TELHA SIMPLES', maquina: 'TM25/1020', espessura_mm: null, cor_interna: 'Branco', cor_externa: null, preco_cheio_base: 53.12, preco_piso_base: 41.26 },
    { tipo: 'TELHA SIMPLES', maquina: 'TM25/1020', espessura_mm: null, cor_interna: 'Natural 0,50', cor_externa: null, preco_cheio_base: 45, preco_piso_base: 35 },
    { tipo: 'TELHA SIMPLES', maquina: 'TM40/980', espessura_mm: null, cor_interna: 'Branco', cor_externa: null, preco_cheio_base: 55, preco_piso_base: 43 },
    { tipo: 'TELHA TERMO', maquina: 'TM40/980', espessura_mm: 30, cor_interna: 'Branco', cor_externa: 'Preto', preco_cheio_base: 120, preco_piso_base: 100 },
    { tipo: 'TELHA TERMO', maquina: 'TM40/980', espessura_mm: 50, cor_interna: 'Branco', cor_externa: 'Preto', preco_cheio_base: 140, preco_piso_base: 118 },
  ]

  it('sem escolha nenhuma, oferece os tipos', () => {
    const o = opcoesCascata(M)
    expect(o.tipos).toEqual(['TELHA SIMPLES', 'TELHA TERMO'])
    expect(o.linha).toBeNull()
  })

  it('escolher o tipo estreita as máquinas', () => {
    expect(opcoesCascata(M, { tipo: 'TELHA TERMO' }).maquinas).toEqual(['TM40/980'])
    expect(opcoesCascata(M, { tipo: 'TELHA SIMPLES' }).maquinas).toEqual(['TM25/1020', 'TM40/980'])
  })

  it('TELHA SIMPLES não oferece EPS; TERMO oferece 30 e 50', () => {
    expect(opcoesCascata(M, { tipo: 'TELHA SIMPLES' }).espessuras).toEqual([])
    expect(opcoesCascata(M, { tipo: 'TELHA TERMO', maquina: 'TM40/980' }).espessuras).toEqual([30, 50])
  })

  it('exigeEspessura distingue os tipos', () => {
    expect(exigeEspessura(M, 'TELHA SIMPLES')).toBe(false)
    expect(exigeEspessura(M, 'TELHA TERMO')).toBe(true)
    expect(exigeEspessura(M, null)).toBe(false)
  })

  it('a cascata só oferece cor que EXISTE naquela combinação', () => {
    const o = opcoesCascata(M, { tipo: 'TELHA SIMPLES', maquina: 'TM40/980' })
    expect(o.coresInternas).toEqual(['Branco'])
  })

  it('resolve a linha única quando a seleção fecha', () => {
    const o = opcoesCascata(M, { tipo: 'TELHA TERMO', maquina: 'TM40/980', espessura_mm: 30, cor_interna: 'Branco', cor_externa: 'Preto' })
    expect(o.candidatas).toBe(1)
    expect(o.linha?.preco_cheio_base).toBe(120)
    expect(o.linha?.preco_piso_base).toBe(100)
  })

  it('EPS diferente resolve preço diferente', () => {
    const base = { tipo: 'TELHA TERMO', maquina: 'TM40/980', cor_interna: 'Branco', cor_externa: 'Preto' }
    expect(opcoesCascata(M, { ...base, espessura_mm: 50 }).linha?.preco_cheio_base).toBe(140)
  })

  it('combinação inexistente devolve 0 candidatas e nenhuma linha', () => {
    const o = opcoesCascata(M, { tipo: 'TELHA TERMO', maquina: 'TM25/1020' })
    expect(o.candidatas).toBe(0)
    expect(o.linha).toBeNull()
  })

  it('a regra do 0,50 sai de graça: chapa natural 0,50 só existe onde a matriz tem', () => {
    const o = opcoesCascata(M, { tipo: 'TELHA SIMPLES', maquina: 'TM25/1020' })
    expect(o.coresInternas).toContain('Natural 0,50')
    const so980 = opcoesCascata(M, { tipo: 'TELHA SIMPLES', maquina: 'TM40/980' })
    expect(so980.coresInternas).not.toContain('Natural 0,50')
  })

  it('matriz vazia não quebra', () => {
    const o = opcoesCascata([], { tipo: 'X' })
    expect(o).toMatchObject({ tipos: [], candidatas: 0, linha: null })
  })
})

describe('pintura eletrostática — R$ por m², convertido para R$/metro', () => {
  // Rodrigo (28/07): "é por unidade a pintura sim. Na verdade quando falamos
  // m² = 1 unidade." Tinta cobre ÁREA; a bobina entra com largura fixa. Por isso
  // a largura útil volta à conta AQUI, e só aqui.

  it('soma o R$/m² das duas faces — pintar os dois lados cobra as duas áreas', () => {
    expect(adicionalPorM2({ face_superior: 12, face_inferior: 12 })).toBe(24)
  })

  it('só uma face pintada cobra só ela', () => {
    expect(adicionalPorM2({ face_superior: 17, face_inferior: null })).toBe(17)
  })

  it('sem eletrostática, zero', () => {
    expect(adicionalPorM2({})).toBe(0)
    expect(adicionalPorM2({ face_superior: null, face_inferior: null })).toBe(0)
  })

  it('valor inválido não vira NaN no preço', () => {
    expect(adicionalPorM2({ face_superior: NaN, face_inferior: -5 })).toBe(0)
  })

  it('R$/m² × largura útil = R$/metro linear', () => {
    expect(adicionalPorMetro(12, 1.02)).toBe(12.24)
    expect(adicionalPorMetro(12, 0.98)).toBe(11.76)
    expect(adicionalPorMetro(17, 1)).toBe(17)
  })

  it('perfil mais LARGO custa mais de pintura — porque tem mais área', () => {
    expect(adicionalPorMetro(12, 1.1)!).toBeGreaterThan(adicionalPorMetro(12, 0.92)!)
  })

  it('sem largura conhecida devolve null — não chuta preço', () => {
    expect(adicionalPorMetro(12, null)).toBeNull()
    expect(adicionalPorMetro(12, 0)).toBeNull()
  })

  it('sem pintura, a largura nem importa', () => {
    expect(adicionalPorMetro(0, null)).toBe(0)
  })

  it('o adicional sobe o cheio E o mínimo — pintar não abre brecha no piso', () => {
    const base = precoDoItem({ preco_cheio_base: 43.4, preco_piso_base: 38.47 }, 200)
    const r = precoComPintura(base, 12.24)
    expect(r.cheio).toBe(55.64)
    expect(r.piso).toBe(50.71)
  })

  it('com pintura o desconto máximo em % DIMINUI (a base ficou maior)', () => {
    const base = precoDoItem({ preco_cheio_base: 43.4, preco_piso_base: 38.47 }, 200)
    expect(precoComPintura(base, 12.24).descontoMaximoPct!).toBeLessThan(base.descontoMaximoPct!)
  })

  it('produto sem piso continua sem piso depois da pintura', () => {
    const base = precoDoItem({ preco_cheio_base: 150, preco_piso_base: null }, 200)
    expect(precoComPintura(base, 12).piso).toBeNull()
  })

  it('adicional nulo ou zero devolve o preço intacto', () => {
    const base = precoDoItem({ preco_cheio_base: 43.4, preco_piso_base: 38.47 }, 200)
    expect(precoComPintura(base, 0)).toEqual(base)
    expect(precoComPintura(base, null)).toEqual(base)
  })

  it('o adicional NÃO passa pelo fator da faixa — não inventa desconto de volume', () => {
    const grande = precoComPintura(precoDoItem({ preco_cheio_base: 100, preco_piso_base: 80 }, 200), 12)
    const pequeno = precoComPintura(precoDoItem({ preco_cheio_base: 100, preco_piso_base: 80 }, 10), 12)
    expect(grande.cheio).toBe(112) // 100 + 12
    expect(pequeno.cheio).toBe(142) // 130 (faixa) + 12, e não 130 + 15,60
  })
})

// ── Pintura eletrostática por face (29/07) ─────────────────────────────────
// Achado conferindo as cores: as 15 eletrostáticas tinham preço cadastrado e
// NENHUMA tela somava — vendia, pintava e não cobrava.
describe('adicionalEletrostaticoPorMetro', () => {
  it('uma face soma o valor dela', () => {
    expect(adicionalEletrostaticoPorMetro(17, null)).toBe(17)
    expect(adicionalEletrostaticoPorMetro(null, 12)).toBe(12)
  })

  it('duas faces somam as duas — são duas demãos', () => {
    expect(adicionalEletrostaticoPorMetro(17, 12)).toBe(29)
    expect(adicionalEletrostaticoPorMetro(12, 12)).toBe(24)
  })

  it('sem pintura é zero', () => {
    expect(adicionalEletrostaticoPorMetro(null, null)).toBe(0)
    expect(adicionalEletrostaticoPorMetro(0, 0)).toBe(0)
  })

  it('valor inválido não contamina a conta', () => {
    expect(adicionalEletrostaticoPorMetro(Number.NaN, 12)).toBe(12)
    expect(adicionalEletrostaticoPorMetro(-5, 12)).toBe(12)
  })

  it('NÃO multiplica por largura — é R$/metro direto, como o preço da telha', () => {
    // a largura útil não entra em lugar nenhum desta conta
    expect(adicionalEletrostaticoPorMetro(17, null)).toBe(17)
  })

  it('entra no preço somando ao cheio E ao piso (pintar não fura o mínimo)', () => {
    const base = { faixa: 'ACIMA_50' as const, cheio: 78.84, piso: 69.17, descontoMaximoPct: 12.27 }
    const comTinta = precoComPintura(base, adicionalEletrostaticoPorMetro(17, null))
    expect(comTinta.cheio).toBe(95.84)
    expect(comTinta.piso).toBe(86.17)
    // o desconto máximo cai, porque a tinta não é negociável
    expect(comTinta.descontoMaximoPct).toBeLessThan(base.descontoMaximoPct)
  })
})

describe('linhasEletrostatica — um bloco por face', () => {
  it('uma face vira uma linha só', () => {
    expect(linhasEletrostatica('Amarelo', null)).toEqual(['Pintura eletrostática: FACE SUPERIOR, cor Amarelo'])
    expect(linhasEletrostatica(null, 'Branco')).toEqual(['Pintura eletrostática: FACE INFERIOR, cor Branco'])
  })

  it('duas faces viram DUAS linhas — nunca uma frase juntando as cores', () => {
    expect(linhasEletrostatica('Amarelo', 'Branco')).toEqual([
      'Pintura eletrostática: FACE SUPERIOR, cor Amarelo',
      'Pintura eletrostática: FACE INFERIOR, cor Branco',
    ])
  })

  it('mesma cor nas duas faces AINDA são dois blocos (quem pinta confere face a face)', () => {
    expect(linhasEletrostatica('Branco', 'Branco')).toHaveLength(2)
  })

  it('superior sempre antes da inferior — ordem de leitura na máquina', () => {
    const l = linhasEletrostatica('Amarelo', 'Branco')
    expect(l[0]).toContain('SUPERIOR')
    expect(l[1]).toContain('INFERIOR')
  })

  it('sem pintura devolve lista vazia', () => {
    expect(linhasEletrostatica(null, null)).toEqual([])
  })
})

describe('valorItemVenda — a única fórmula de dinheiro do item', () => {
  it('cobra por METRO LINEAR, sem multiplicar pela largura útil', () => {
    // TR100: largura útil 0,92. 10 telhas × 5 m = 50 m lineares (área 46 m²).
    // A tela fazia área × preço e mostrava 4.600 enquanto o sistema cobrava 5.000.
    expect(valorItemVenda(50, 100, 0)).toBe(5000)
  })

  it('aplica o desconto uma vez só', () => {
    expect(valorItemVenda(50, 100, 10)).toBe(4500)
  })

  it('grampeia desconto fora de 0–100 em vez de inverter o sinal do valor', () => {
    expect(valorItemVenda(10, 50, 150)).toBe(0)
    expect(valorItemVenda(10, 50, -30)).toBe(500)
  })

  it('sem preço não vira dinheiro (item sem preço não pode virar pedido)', () => {
    expect(valorItemVenda(50, null, 0)).toBe(0)
    expect(valorItemVenda(50, undefined, 0)).toBe(0)
  })

  it('metragem inválida ou zero devolve 0, nunca NaN', () => {
    expect(valorItemVenda(0, 100, 0)).toBe(0)
    expect(valorItemVenda(Number.NaN, 100, 0)).toBe(0)
    expect(valorItemVenda(-5, 100, 0)).toBe(0)
  })

  it('arredonda UMA vez no fim (não parcela a parcela)', () => {
    // 2,5 m × R$ 10,01 = 25,025 → 25,03 (half-up)
    expect(valorItemVenda(2.5, 10.01, 0)).toBe(25.03)
  })
})
