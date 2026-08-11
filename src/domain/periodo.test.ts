import { describe, it, expect } from 'vitest'
import { periodoDoFiltro, diaDaFabrica, periodoAnterior, periodoDoIntervalo, variacao, duracaoLegivel } from '@/domain/periodo'

describe('recorte de período da URL', () => {
  const HOJE = '2026-08-10'

  it('sem filtro, últimos 30 dias', () => {
    const p = periodoDoFiltro(undefined, undefined, HOJE)
    expect(p.de).toBe('2026-07-11')
    expect(p.ate).toBe('2026-08-10')
    expect(p.rotulo).toBe('Últimos 30 dias')
  })

  it('respeita o que veio na URL', () => {
    const p = periodoDoFiltro('2026-08-01', '2026-08-31', HOJE)
    expect(p.de).toBe('2026-08-01')
    expect(p.ate).toBe('2026-08-31')
  })

  /**
   * ⚠️ `?de=abacaxi` cai no padrão em vez de quebrar a tela. Relatório é
   * leitura: URL torta não pode virar erro 500 na cara do Kaique.
   */
  it('lixo na URL cai no padrão', () => {
    expect(periodoDoFiltro('abacaxi', '2026-08-31', HOJE).de).toBe('2026-07-11')
    expect(periodoDoFiltro('2026-13-45', undefined, HOJE).de).toBe('2026-07-11')
  })

  it('data invertida é corrigida em vez de devolver período vazio', () => {
    const p = periodoDoFiltro('2026-08-31', '2026-08-01', HOJE)
    expect(p.de).toBe('2026-08-01')
    expect(p.ate).toBe('2026-08-31')
  })

  /** O fim é EXCLUSIVO no cálculo, senão a virada do dia conta duas vezes. */
  it('o dia final entra inteiro no intervalo', () => {
    const p = periodoDoFiltro('2026-08-01', '2026-08-01', HOJE)
    expect(p.fimMs - p.iniMs).toBe(86_400_000)
  })
})

describe('data pura vira dia da fábrica', () => {
  it('date do Postgres ancora ao meio-dia -03:00', () => {
    expect(diaDaFabrica('2026-08-01')).toBe('2026-08-01T12:00:00-03:00')
  })

  /** Timestamp completo passa intacto — só a data pura precisa da âncora. */
  it('timestamp completo passa intacto', () => {
    expect(diaDaFabrica('2026-08-01T10:00:00-03:00')).toBe('2026-08-01T10:00:00-03:00')
    expect(diaDaFabrica(null)).toBeNull()
  })
})

describe('período anterior — mesma duração, imediatamente antes', () => {
  const HOJE = '2026-08-10'

  it('mês cheio: 01/08 a 31/08 → anterior 01/07 a 31/07', () => {
    const p = periodoDoFiltro('2026-08-01', '2026-08-31', HOJE)
    const ant = periodoAnterior(p)
    expect(ant.de).toBe('2026-07-01')
    expect(ant.ate).toBe('2026-07-31')
  })

  it('últimos 30 dias: 12/07 a 10/08 → anterior tem os mesmos 30 dias, terminando em 11/07', () => {
    const p = periodoDoFiltro('2026-07-12', '2026-08-10', HOJE)
    const ant = periodoAnterior(p)
    expect(ant.de).toBe('2026-06-12')
    expect(ant.ate).toBe('2026-07-11')
  })

  /** A duração do anterior tem que ser BYTE-A-BYTE igual à do atual. */
  it('duração do anterior é idêntica à do atual', () => {
    const p = periodoDoFiltro('2026-07-12', '2026-08-10', HOJE)
    const ant = periodoAnterior(p)
    expect(ant.fimMs - ant.iniMs).toBe(p.fimMs - p.iniMs)
  })

  it('rótulo segue o padrão "de a ate"', () => {
    const p = periodoDoFiltro('2026-08-01', '2026-08-31', HOJE)
    const ant = periodoAnterior(p)
    expect(ant.rotulo).toBe('2026-07-01 a 2026-07-31')
  })
})

describe('ponte: Intervalo das pills (fim exclusivo) vira Periodo dos indicadores', () => {
  it('mês cheio de agosto: fim exclusivo 01/09 vira ate 31/08', () => {
    const p = periodoDoIntervalo({ inicio: '2026-08-01', fim: '2026-09-01', rotulo: 'Mês atual (agosto/2026)' })
    expect(p.de).toBe('2026-08-01')
    expect(p.ate).toBe('2026-08-31')
    expect(p.fimMs - p.iniMs).toBe(31 * 86_400_000)
  })

  /** Mês curto é onde um "menos um dia" mal feito em cima da string apareceria. */
  it('fevereiro: fim exclusivo 01/03 vira ate 28/02', () => {
    const p = periodoDoIntervalo({ inicio: '2026-02-01', fim: '2026-03-01', rotulo: 'fevereiro/2026' })
    expect(p.ate).toBe('2026-02-28')
  })

  it('um dia só: fim exclusivo 11/08 vira ate 10/08, duração de 1 dia', () => {
    const p = periodoDoIntervalo({ inicio: '2026-08-10', fim: '2026-08-11', rotulo: '10/08' })
    expect(p.ate).toBe('2026-08-10')
    expect(p.fimMs - p.iniMs).toBe(86_400_000)
  })

  /**
   * A razão de a ponte existir: se `ate` errar por um dia, o "vs. mês
   * passado" dos KPIs mente. `periodoAnterior` do agosto convertido tem que
   * dar julho inteiro, byte a byte.
   */
  it('casa com periodoAnterior: agosto convertido → anterior é julho inteiro', () => {
    const p = periodoDoIntervalo({ inicio: '2026-08-01', fim: '2026-09-01', rotulo: 'Mês atual (agosto/2026)' })
    const ant = periodoAnterior(p)
    expect(ant.de).toBe('2026-07-01')
    expect(ant.ate).toBe('2026-07-31')
  })
})

describe('variação percentual entre dois valores (vs. período anterior)', () => {
  it('anterior zero: delta vale, pct não dá pra calcular (null, não 0 nem Infinity)', () => {
    const v = variacao(100, 0)
    expect(v.delta).toBe(100)
    expect(v.pct).toBeNull()
    expect(v.sentido).toBe('sobe')
  })

  it('queda até zero tem pct normal (só o anterior=0 é indefinido)', () => {
    const v = variacao(0, 100)
    expect(v.delta).toBe(-100)
    expect(v.pct).toBe(-100)
    expect(v.sentido).toBe('desce')
  })

  it('valores iguais: sentido igual, delta zero', () => {
    const v = variacao(50, 50)
    expect(v.delta).toBe(0)
    expect(v.pct).toBe(0)
    expect(v.sentido).toBe('igual')
  })

  it('caso do print do Kaique: R$15.476 vs R$13.669 → +R$1.807 (13.22%)', () => {
    const v = variacao(15476, 13669)
    expect(v.delta).toBe(1807)
    expect(v.pct).toBe(13.22)
    expect(v.sentido).toBe('sobe')
  })

  /** Sistema não tem faturamento negativo hoje, mas a função não pode mentir se receber. */
  it('não mente com negativos', () => {
    const v = variacao(-50, -100)
    expect(v.delta).toBe(50)
    expect(v.sentido).toBe('sobe')
    expect(v.pct).toBe(-50)
  })
})

describe('duração legível, formato Pipedrive ("7 dias, 8 horas")', () => {
  it('meio dia vira só horas, sem "0 dias"', () => {
    expect(duracaoLegivel(0.5)).toBe('12 horas')
  })

  it('um dia exato: singular, sem parte de horas', () => {
    expect(duracaoLegivel(1)).toBe('1 dia')
  })

  it('dias e hora no singular', () => {
    expect(duracaoLegivel(2.04)).toBe('2 dias, 1 hora')
  })

  /** Zero é um número, não ausência — mas a tela usa '—' para "sem dado", não "0 dias". */
  it('zero não é "0 dias", é ausência', () => {
    expect(duracaoLegivel(0)).toBe('—')
  })

  it('negativo ou não finito também caem em ausência', () => {
    expect(duracaoLegivel(-1)).toBe('—')
    expect(duracaoLegivel(NaN)).toBe('—')
    expect(duracaoLegivel(Infinity)).toBe('—')
  })

  /** 1.99 dias arredonda as horas pra 24 — tem que virar +1 dia, não "1 dia, 24 horas". */
  it('arredondamento de horas não pode estourar pra 24', () => {
    expect(duracaoLegivel(1.99)).toBe('2 dias')
  })
})
