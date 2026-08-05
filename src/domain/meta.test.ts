import { describe, it, expect } from 'vitest'
import { faltaParaMeta, fracaoDoMes, fraseTime, fraseVendedora, progressoMeta } from './meta'

const DIA_2 = '2026-08-02'
const DIA_16 = '2026-08-16'
const DIA_28 = '2026-08-28'

describe('fracaoDoMes', () => {
  it('mede quanto do mês já passou', () => {
    expect(fracaoDoMes('2026-08-16')).toBeCloseTo(16 / 31, 5)
    expect(fracaoDoMes('2026-02-14')).toBeCloseTo(14 / 28, 5)
  })

  it('fevereiro bissexto tem 29', () => {
    expect(fracaoDoMes('2028-02-29')).toBe(1)
  })
})

describe('progressoMeta', () => {
  it('sem meta configurada não inventa número', () => {
    const p = progressoMeta(null, 5000, DIA_16)
    expect(p.faixa).toBe('SEM_META')
    expect(p.percentual).toBe(0)
  })

  it('meta zero conta como sem meta — não divide por zero', () => {
    expect(progressoMeta(0, 5000, DIA_16).faixa).toBe('SEM_META')
  })

  it('bateu e superou são coisas diferentes', () => {
    expect(progressoMeta(10000, 10000, DIA_16).faixa).toBe('BATEU')
    expect(progressoMeta(10000, 12500, DIA_16).faixa).toBe('SUPEROU')
  })

  it('o MESMO percentual muda de faixa conforme o dia do mês', () => {
    // 10% no dia 2 é começo de mês; 10% no dia 28 é atraso real. É o ritmo que
    // separa "bora!" de deboche.
    expect(progressoMeta(10000, 1000, DIA_2).faixa).toBe('COMECANDO')
    expect(progressoMeta(10000, 1000, DIA_16).faixa).toBe('ATRASADO')
    expect(progressoMeta(10000, 1000, DIA_28).faixa).toBe('RETA_FINAL')
  })

  it('no ritmo = percentual acompanha a fração do mês', () => {
    // Dia 16 de 31 ≈ 51,6% do mês. 60% da meta está adiantado.
    expect(progressoMeta(10000, 6000, DIA_16).noRitmo).toBe(true)
    expect(progressoMeta(10000, 3000, DIA_16).noRitmo).toBe(false)
  })

  it('falta nunca é negativo, mesmo superando', () => {
    expect(faltaParaMeta(progressoMeta(10000, 13000, DIA_16))).toBe(0)
    expect(faltaParaMeta(progressoMeta(10000, 4000, DIA_16))).toBe(6000)
  })
})

describe('frase da vendedora', () => {
  it('chama pelo nome', () => {
    const f = fraseVendedora(progressoMeta(10000, 6000, DIA_16), 'Vera')
    expect(f.titulo).toContain('Vera')
  })

  it('quem bateu recebe comemoração, não cobrança', () => {
    const f = fraseVendedora(progressoMeta(10000, 10000, DIA_16), 'Vera')
    expect(f.titulo).toMatch(/META BATIDA/i)
  })

  it('atrasada recebe caminho, não culpa', () => {
    const f = fraseVendedora(progressoMeta(10000, 1000, DIA_16), 'Vera')
    // Nenhuma frase pode culpar, ameaçar ou comparar com colega: painel que
    // humilha faz a pessoa parar de olhar.
    const txt = `${f.titulo} ${f.sub}`.toLowerCase()
    for (const proibida of ['ruim', 'péssim', 'fraco', 'última', 'pior', 'atrás d', 'cobrar de você']) {
      expect(txt).not.toContain(proibida)
    }
    expect(txt).toMatch(/follow-up|virar/)
  })

  it('sem meta explica o que fazer em vez de ficar mudo', () => {
    const f = fraseVendedora(progressoMeta(null, 0, DIA_16), 'Vera')
    expect(f.sub).toMatch(/Kaique/)
  })

  it('sem nome não quebra a frase', () => {
    expect(fraseVendedora(progressoMeta(10000, 6000, DIA_16), '').titulo.length).toBeGreaterThan(0)
  })
})

describe('frase do time (Kaique e Jefferson)', () => {
  it('time sem meta manda configurar', () => {
    const f = fraseTime([progressoMeta(null, 0, DIA_16)], DIA_16)
    expect(f.sub).toMatch(/Cadências & Vendedoras/)
  })

  it('soma o time todo e comemora quando bate', () => {
    const f = fraseTime([progressoMeta(10000, 11000, DIA_16), progressoMeta(10000, 10000, DIA_16)], DIA_16)
    expect(f.titulo).toMatch(/BATEU/i)
  })

  it('quando está atrás, fala do TIME e não aponta ninguém', () => {
    const f = fraseTime([progressoMeta(10000, 500, DIA_16), progressoMeta(10000, 300, DIA_16)], DIA_16)
    const txt = `${f.titulo} ${f.sub}`
    expect(txt).toMatch(/time/i)
    // Apontar quem está atrás pelo nome no painel é constrangimento, não gestão.
    expect(txt).not.toMatch(/Vera|Fulana/)
  })

  it('ignora quem não tem meta na conta do time', () => {
    const f = fraseTime([progressoMeta(10000, 10000, DIA_16), progressoMeta(null, 99999, DIA_16)], DIA_16)
    // Sem ignorar, os R$ 99.999 de quem não tem meta fariam o time "bater"
    // sozinho e o placar viraria ficção.
    expect(f.titulo).toMatch(/BATEU/i)
    expect(f.sub).not.toContain('99')
  })
})

describe('a frase do time usa a MESMA meta da barra', () => {
  // 🔴 CASO REAL (Rodrigo, 05/08/2026, print do funil):
  //    meta da empresa .... R$ 2.000.000  → barra e número grande
  //    soma individuais ... R$   750.000  → o que a frase usava
  //    realizado .......... R$    24.649
  // Resultado na tela: "3,3% da meta" no texto, "1,2%" no número, e
  // "faltam R$ 725.351" contra uma meta que a tela nem mostrava.
  const progressos = [
    progressoMeta(250_000, 24_648.7, '2026-08-05'),
    progressoMeta(250_000, 0, '2026-08-05'),
    progressoMeta(250_000, 0, '2026-08-05'),
  ]

  it('com a meta da empresa informada, a frase fala DELA', () => {
    const f = fraseTime(progressos, '2026-08-05', 2_000_000)
    expect(f.sub).toContain('1,2%')
    expect(f.sub).not.toContain('3,3%')
    // 2.000.000 − 24.649 = 1.975.351 (e não 725.351)
    expect(f.sub).toMatch(/1\.975\.351|1\.975\.352/)
    expect(f.sub).not.toContain('725.351')
  })

  it('sem meta da empresa, continua somando as individuais', () => {
    const f = fraseTime(progressos, '2026-08-05')
    expect(f.sub).toContain('3,3%')
    expect(f.sub).toContain('725.351')
  })

  it('meta da empresa sozinha, sem meta individual, ainda gera frase', () => {
    // Antes isso caía em "Time sem meta definida" mesmo com a meta da empresa
    // cadastrada — barra cheia embaixo de um texto dizendo que não havia meta.
    const f = fraseTime([], '2026-08-05', 2_000_000)
    expect(f.titulo).not.toContain('sem meta definida')
  })

  it('meta zero ou negativa não vira divisão maluca', () => {
    expect(() => fraseTime(progressos, '2026-08-05', 0)).not.toThrow()
    expect(fraseTime(progressos, '2026-08-05', 0).sub).toContain('3,3%') // cai no fallback
  })
})
