import { describe, it, expect } from 'vitest'
import { maisUrgentesPrimeiro, materiaisAbaixoDoMinimo, materiaisComMinimo, type LinhaMaterial } from '@/domain/estoque-agregado'

/**
 * COMO ERA — `baixos` de `dashboardEstoque`, copiado LETRA POR LETRA de
 * `src/app/painel/dashboards/metricas.ts:274-276` em f547b30. Oráculo da
 * equivalência: o dashboard de estoque e a home não mudam de número por causa
 * da parede. Não "melhore" esta cópia.
 */
function baixosComoEra(mats: LinhaMaterial[]) {
  return mats
    .filter((m) => m.min_kg != null && Number(m.estoque_atual) < Number(m.min_kg))
    .map((m) => ({ nome: m.nome, categoria: m.categoria, estoque: Number(m.estoque_atual), minimo: Number(m.min_kg) }))
}

function sorteador(semente: number) {
  let s = semente >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

const mat = (nome: string, estoque_atual: LinhaMaterial['estoque_atual'], min_kg: LinhaMaterial['min_kg']): LinhaMaterial => ({
  nome,
  categoria: 'BOBINA',
  estoque_atual,
  min_kg,
})

describe('materiaisAbaixoDoMinimo — a conta única do "abaixo do mínimo"', () => {
  it('abaixo é ESTRITAMENTE menor que o mínimo; sem mínimo cadastrado não entra', () => {
    const r = materiaisAbaixoDoMinimo([
      mat('igual ao mínimo', 4000, 4000),
      mat('sem mínimo', 0, null),
      mat('abaixo', '1200.500', '4000.00'),
      mat('zerado', 0, 20000),
    ])
    expect(r.map((m) => [m.nome, m.estoque, m.minimo])).toEqual([
      ['abaixo', 1200.5, 4000],
      ['zerado', 0, 20000],
    ])
  })

  it('🔴 igual ao que dashboardEstoque dava em f547b30, inclusive nas bordas', () => {
    const bordas: LinhaMaterial[][] = [
      [],
      [mat('estoque nulo', null, 10), mat('mínimo zero e estoque negativo', -5, 0), mat('lixo', 'abc', 10), mat('mínimo lixo', 1, 'x')],
      [mat('string', '9.999', '10'), mat('negativo', -1, '0.00')],
    ]
    for (const mats of bordas) expect(materiaisAbaixoDoMinimo(mats)).toEqual(baixosComoEra(mats))

    const sortear = sorteador(4242)
    const valores = [null, 0, -3, 12.5, '0.000', '4000.00', 'abc', 20000, 3999.99]
    for (let caso = 0; caso < 500; caso++) {
      const mats = Array.from({ length: Math.floor(sortear() * 15) }, (_, i) =>
        mat(`m${i}`, valores[Math.floor(sortear() * valores.length)], valores[Math.floor(sortear() * valores.length)]),
      )
      expect(materiaisAbaixoDoMinimo(mats)).toEqual(baixosComoEra(mats))
    }
  })
})

describe('maisUrgentesPrimeiro — a ordem da lista curta da parede', () => {
  it('quem tem menos do mínimo, em proporção, vem primeiro; empate vai para quem falta mais', () => {
    const baixos = materiaisAbaixoDoMinimo([
      mat('metade', 5000, 10000),
      mat('zerado pequeno', 0, 4000),
      mat('zerado grande', 0, 20000),
      mat('quase lá', 3900, 4000),
    ])
    expect(maisUrgentesPrimeiro(baixos).map((m) => m.nome)).toEqual(['zerado grande', 'zerado pequeno', 'metade', 'quase lá'])
  })

  it('não reordena a lista de quem chamou', () => {
    const baixos = materiaisAbaixoDoMinimo([mat('b', 5, 10), mat('a', 0, 10)])
    maisUrgentesPrimeiro(baixos)
    expect(baixos.map((m) => m.nome)).toEqual(['b', 'a'])
  })
})

describe('materiaisComMinimo — existe régua para "abaixo do mínimo"?', () => {
  // 🔴 Sem nenhum mínimo cadastrado, "nenhum material abaixo do mínimo" é
  // verdade vazia: a parede pintava "Tudo acima do mínimo" em verde numa fábrica
  // que nunca preencheu um mínimo. A contagem é o que separa "tudo em dia" de
  // "ninguém configurou".
  it('conta quem tem mínimo cadastrado, pelo MESMO critério de materiaisAbaixoDoMinimo (min_kg não nulo)', () => {
    expect(materiaisComMinimo([])).toBe(0)
    expect(materiaisComMinimo([mat('sem', 100, null), mat('outro sem', 0, null)])).toBe(0)
    expect(materiaisComMinimo([mat('sem', 100, null), mat('com', 100, 50), mat('mínimo zero', 0, 0), mat('string', '1', '0.00')])).toBe(3)
  })

  it('🔴 todo material abaixo do mínimo tem mínimo — a régua nunca é menor que a lista', () => {
    const sortear = sorteador(777)
    const valores = [null, 0, -3, 12.5, '0.000', '4000.00', 'abc', 20000, 3999.99]
    for (let caso = 0; caso < 300; caso++) {
      const mats = Array.from({ length: Math.floor(sortear() * 12) }, (_, i) =>
        mat(`m${i}`, valores[Math.floor(sortear() * valores.length)], valores[Math.floor(sortear() * valores.length)]),
      )
      expect(materiaisComMinimo(mats)).toBeGreaterThanOrEqual(materiaisAbaixoDoMinimo(mats).length)
    }
  })
})
