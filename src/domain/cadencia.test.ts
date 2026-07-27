import { describe, it, expect } from 'vitest'
import {
  somarDias,
  tarefaPosEntrega,
  gerarTarefasCadencia,
  escolherCadencia,
  validarPassos,
  reindexar,
  canalValido,
  type PassoCadencia,
} from './cadencia'

describe('somarDias (UTC, imune a DST)', () => {
  it('soma dias simples', () => {
    expect(somarDias('2026-07-20', 0)).toBe('2026-07-20')
    expect(somarDias('2026-07-20', 1)).toBe('2026-07-21')
    expect(somarDias('2026-07-20', 7)).toBe('2026-07-27')
  })
  it('atravessa fim de mês e ano', () => {
    expect(somarDias('2026-07-30', 3)).toBe('2026-08-02')
    expect(somarDias('2026-12-31', 1)).toBe('2027-01-01')
  })
  it('atravessa a virada de horário de verão sem drift', () => {
    // No BR o HV foi extinto, mas o cálculo em UTC tem de ser estável de qualquer forma.
    expect(somarDias('2026-02-14', 1)).toBe('2026-02-15')
    expect(somarDias('2026-10-17', 1)).toBe('2026-10-18')
  })
  it('aceita ISO com hora', () => {
    expect(somarDias('2026-07-20T13:45:00Z', 2)).toBe('2026-07-22')
  })
})

describe('gerarTarefasCadencia', () => {
  const passos: PassoCadencia[] = [
    { ordem: 2, offset_dias: 1, canal: 'WHATSAPP', titulo: 'Mandar zap' },
    { ordem: 1, offset_dias: 0, canal: 'LIGACAO', titulo: 'Ligar' },
    { ordem: 3, offset_dias: 3, canal: 'ORCAMENTO', titulo: 'Enviar orçamento' },
  ]

  it('ordena por ordem e calcula data_tarefa = entrada + offset', () => {
    const t = gerarTarefasCadencia(passos, '2026-07-20')
    expect(t.map((x) => x.data_tarefa)).toEqual(['2026-07-20', '2026-07-21', '2026-07-23'])
    expect(t[0].canal).toBe('LIGACAO')
    expect(t[1].texto).toContain('Mandar zap')
    expect(t[0].texto.startsWith('📞')).toBe(true)
  })

  it('ignora passos sem título e trata offset inválido como 0', () => {
    const t = gerarTarefasCadencia(
      [
        { ordem: 1, offset_dias: -5, canal: 'LIGACAO', titulo: 'Ligar' },
        { ordem: 2, offset_dias: 2, canal: 'OUTRO', titulo: '   ' },
      ],
      '2026-07-20',
    )
    expect(t).toHaveLength(1)
    expect(t[0].data_tarefa).toBe('2026-07-20') // offset negativo → 0
  })

  it('canal desconhecido vira OUTRO', () => {
    const t = gerarTarefasCadencia([{ ordem: 1, offset_dias: 0, canal: 'XPTO', titulo: 'Tarefa' }], '2026-07-20')
    expect(t[0].canal).toBe('OUTRO')
  })
})

describe('escolherCadencia', () => {
  const cads = [
    { id: 'ambos', tipo_funil: 'AMBOS', padrao: true },
    { id: 'novo', tipo_funil: 'NOVO', padrao: true },
  ]
  it('match exato do tipo ganha de AMBOS', () => {
    expect(escolherCadencia(cads, 'NOVO')).toBe('novo')
  })
  it('cai para AMBOS quando não há match exato', () => {
    expect(escolherCadencia(cads, 'RECORRENCIA')).toBe('ambos')
  })
  it('retorna null quando nada casa', () => {
    expect(escolherCadencia([{ id: 'x', tipo_funil: 'NOVO' }], 'RECORRENCIA')).toBeNull()
    expect(escolherCadencia([], 'NOVO')).toBeNull()
  })
})

describe('validarPassos / reindexar', () => {
  it('exige ao menos um passo', () => {
    expect(validarPassos([]).some((e) => e.indice === -1)).toBe(true)
  })
  it('acusa título vazio, prazo negativo e canal inválido', () => {
    const erros = validarPassos([
      { ordem: 1, offset_dias: -1, canal: 'ZZZ', titulo: '' },
    ])
    expect(erros.length).toBeGreaterThanOrEqual(3)
  })
  it('passo válido não gera erro', () => {
    expect(validarPassos([{ ordem: 1, offset_dias: 0, canal: 'LIGACAO', titulo: 'Ligar' }])).toEqual([])
  })
  it('reindexar renumera 1..N', () => {
    const r = reindexar([
      { ordem: 9, offset_dias: 0, canal: 'LIGACAO', titulo: 'a' },
      { ordem: 4, offset_dias: 1, canal: 'WHATSAPP', titulo: 'b' },
    ])
    expect(r.map((p) => p.ordem)).toEqual([1, 2])
  })
  it('canalValido', () => {
    expect(canalValido('LIGACAO')).toBe(true)
    expect(canalValido('nope')).toBe(false)
  })
})

describe('tarefaPosEntrega — follow-up D+3 (mapa mental 1.6)', () => {
  it('cai 3 dias depois da entrega', () => {
    expect(tarefaPosEntrega('2026-07-27').data_tarefa).toBe('2026-07-30')
  })

  it('atravessa mês sem escorregar', () => {
    expect(tarefaPosEntrega('2026-07-30').data_tarefa).toBe('2026-08-02')
  })

  it('atravessa ano', () => {
    expect(tarefaPosEntrega('2026-12-30').data_tarefa).toBe('2027-01-02')
  })

  it('cita o número do pedido quando existe', () => {
    expect(tarefaPosEntrega('2026-07-27', 10001).texto).toContain('pedido 10001')
  })

  it('sem número, o texto ainda faz sentido', () => {
    const t = tarefaPosEntrega('2026-07-27', null)
    expect(t.texto).toContain('Follow-up pós-entrega')
    expect(t.texto).not.toContain('undefined')
    expect(t.texto).not.toContain('null')
  })

  it('pede a avaliação, que é o pedido do mapa', () => {
    expect(tarefaPosEntrega('2026-07-27').texto).toContain('avaliação')
  })
})
