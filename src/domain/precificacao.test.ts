import { describe, it, expect } from 'vitest'
import {
  FATOR_FAIXA,
  bloqueiaPrePintada,
  chavePreco,
  coresParaEspessura,
  faixaDeMetragem,
  precoComDesconto,
  precoDoItem,
  precoNaFaixa,
  validarPrecoPraticado,
  type CorDisponivel,
} from './precificacao'

describe('faixaDeMetragem', () => {
  it('acima de 100 m² é a melhor faixa', () => {
    expect(faixaDeMetragem(150)).toBe('ACIMA_100')
    expect(faixaDeMetragem(100)).toBe('ACIMA_100') // 100 exatos leva o melhor preço
  })

  it('entre 50 e 100', () => {
    expect(faixaDeMetragem(99.99)).toBe('ACIMA_50')
    expect(faixaDeMetragem(50)).toBe('ACIMA_50')
  })

  it('abaixo de 50 é a mais cara', () => {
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

  it('acima de 50 = base × 1,15 (caso real: Telha Simples TM25/1020 Natural)', () => {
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
