import { describe, it, expect } from 'vitest'
import { intervaloMesAtual, pct, somar, contarPor, intervaloPeriodo, dentroDoIntervalo, PERIODOS } from './dashboard'

describe('intervaloMesAtual', () => {
  it('mês normal', () => {
    expect(intervaloMesAtual('2026-07-20')).toEqual({ inicio: '2026-07-01', proximo: '2026-08-01', rotulo: 'julho/2026' })
  })
  it('vira o ano em dezembro', () => {
    expect(intervaloMesAtual('2026-12-15')).toEqual({ inicio: '2026-12-01', proximo: '2027-01-01', rotulo: 'dezembro/2026' })
  })
  it('aceita ISO com hora', () => {
    expect(intervaloMesAtual('2026-02-28T10:00:00Z').inicio).toBe('2026-02-01')
  })
})

describe('pct', () => {
  it('calcula e arredonda a 1 casa', () => {
    expect(pct(1, 4)).toBe(25)
    expect(pct(1, 3)).toBe(33.3)
  })
  it('total zero → 0', () => {
    expect(pct(5, 0)).toBe(0)
  })
})

describe('somar', () => {
  it('soma number|string|null com segurança', () => {
    expect(somar([{ v: 10 }, { v: '5.5' }, { v: null }, { v: undefined }], (x) => x.v)).toBe(15.5)
  })
})

describe('contarPor', () => {
  it('agrupa contagem por chave', () => {
    expect(contarPor([{ s: 'A' }, { s: 'B' }, { s: 'A' }], (x) => x.s)).toEqual({ A: 2, B: 1 })
  })
})

describe('intervaloPeriodo', () => {
  const hoje = '2026-07-20'
  it('default 30 dias inclui hoje (fim exclusivo = amanhã)', () => {
    const r = intervaloPeriodo('30d', hoje)
    expect(r).toMatchObject({ inicio: '2026-06-21', fim: '2026-07-21', tipo: '30d' })
  })
  it('mês atual', () => {
    expect(intervaloPeriodo('mes_atual', hoje)).toMatchObject({ inicio: '2026-07-01', fim: '2026-08-01', tipo: 'mes_atual' })
  })
  it('mês passado', () => {
    expect(intervaloPeriodo('mes_passado', hoje)).toMatchObject({ inicio: '2026-06-01', fim: '2026-07-01' })
  })
  it('mês passado atravessa a virada do ano', () => {
    expect(intervaloPeriodo('mes_passado', '2026-01-10')).toMatchObject({ inicio: '2025-12-01', fim: '2026-01-01' })
  })
  it('custom usa de/ate (fim exclusivo = ate+1) e ordena', () => {
    expect(intervaloPeriodo('custom', hoje, '2026-07-25', '2026-07-05')).toMatchObject({ inicio: '2026-07-05', fim: '2026-07-26', tipo: 'custom' })
  })
  it('custom sem datas cai no default 30d', () => {
    expect(intervaloPeriodo('custom', hoje).tipo).toBe('30d')
  })
})

describe('dentroDoIntervalo', () => {
  const r = intervaloPeriodo('mes_atual', '2026-07-20')
  it('inclui inicio, exclui fim', () => {
    expect(dentroDoIntervalo('2026-07-01', r)).toBe(true)
    expect(dentroDoIntervalo('2026-07-31T23:00:00Z', r)).toBe(true)
    expect(dentroDoIntervalo('2026-08-01', r)).toBe(false)
    expect(dentroDoIntervalo('2026-06-30', r)).toBe(false)
    expect(dentroDoIntervalo(null, r)).toBe(false)
  })
})

describe('presets de período (Rodrigo, 04/08/2026)', () => {
  const HOJE = '2026-08-04'

  it('7d, 30d e 90d incluem HOJE e contam para trás', () => {
    // Janela de 7 dias = hoje + 6 anteriores. Sem o -1 seriam 8 dias.
    expect(intervaloPeriodo('7d', HOJE).inicio).toBe('2026-07-29')
    expect(intervaloPeriodo('30d', HOJE).inicio).toBe('2026-07-06')
    expect(intervaloPeriodo('90d', HOJE).inicio).toBe('2026-05-07')
    // `fim` é EXCLUSIVO: precisa ser amanhã para hoje entrar.
    expect(intervaloPeriodo('7d', HOJE).fim).toBe('2026-08-05')
  })

  it('YTD é o ano CORRENTE, não 12 meses', () => {
    const r = intervaloPeriodo('ytd', HOJE)
    expect(r.inicio).toBe('2026-01-01')
    expect(r.rotulo).toBe('Ano de 2026')
  })

  it('12M anda um ano para trás — diferente de YTD', () => {
    expect(intervaloPeriodo('12m', HOJE).inicio).toBe('2025-08-05')
    expect(intervaloPeriodo('12m', HOJE).inicio).not.toBe(intervaloPeriodo('ytd', HOJE).inicio)
  })

  it('TUDO pega qualquer registro, e mantém rótulo e tipo', () => {
    const r = intervaloPeriodo('tudo', HOJE)
    expect(dentroDoIntervalo('2019-03-01', r)).toBe(true)
    expect(dentroDoIntervalo(HOJE, r)).toBe(true)
    expect(r.tipo).toBe('tudo')
  })

  it('tipo desconhecido cai em 30d — filtro nunca fica sem intervalo', () => {
    expect(intervaloPeriodo('xpto', HOJE).tipo).toBe('30d')
  })

  it('todo preset da barra devolve um intervalo válido', () => {
    for (const p of PERIODOS) {
      const r = intervaloPeriodo(p.valor, HOJE, '2026-01-01', '2026-02-01')
      expect(r.inicio <= r.fim).toBe(true)
      expect(r.rotulo.length).toBeGreaterThan(0)
    }
  })
})
