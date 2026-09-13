import { describe, it, expect } from 'vitest'
import { ETAPAS } from '@/domain/crm'
import { somar } from '@/domain/dashboard'
import {
  ETAPAS_DO_DASHBOARD_COMERCIAL,
  agregarFunil,
  funilAberto,
  type LinhaNegocioFunil,
} from '@/domain/funil-agregado'

/**
 * COMO ERA — o funil de `dashboardComercial` copiado LETRA POR LETRA de
 * `src/app/painel/dashboards/metricas.ts` em f547b30 (linhas 47-48 e 81-84),
 * antes de a conta sair para `domain/funil-agregado.ts`.
 *
 * É o oráculo da equivalência: a home e o dashboard comercial não podem mudar
 * de número por causa da parede. Não "melhore" esta cópia — ela vale por ser
 * igual ao código antigo, inclusive no que ele tinha de estranho.
 */
function funilComoEra(negocios: LinhaNegocioFunil[]) {
  const ETAPAS_ORDEM = ETAPAS.map((e) => e.valor)
  const ROTULO_ETAPA: Record<string, string> = Object.fromEntries(ETAPAS.map((e) => [e.valor, e.rotulo]))
  return ETAPAS_ORDEM.filter((e) => e !== 'PERDIDO').map((etapa) => {
    const da = negocios.filter((n) => n.etapa === etapa)
    return { valor_etapa: etapa, etapa: ROTULO_ETAPA[etapa] ?? etapa, n: da.length, valor: somar(da, (x) => x.valor_estimado) }
  })
}

/** Sorteio com semente: os casos são aleatórios mas os MESMOS em toda execução. */
function sorteador(semente: number) {
  let s = semente >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

const ETAPAS_BANCO = ['LEAD', 'PROSPECTANDO', 'BRIEFING', 'ORCAMENTO', 'NEGOCIACAO', 'FECHAMENTO', 'VENDIDO', 'PERDIDO', 'ATENDIMENTO']

function negociosAleatorios(sortear: () => number): LinhaNegocioFunil[] {
  const quantos = Math.floor(sortear() * 40)
  const lista: LinhaNegocioFunil[] = []
  for (let i = 0; i < quantos; i++) {
    const etapa = ETAPAS_BANCO[Math.floor(sortear() * ETAPAS_BANCO.length)]
    const tipo = Math.floor(sortear() * 6)
    const bruto = Math.round(sortear() * 10_000_000) / 100
    const valor_estimado =
      tipo === 0 ? null : tipo === 1 ? String(bruto) : tipo === 2 ? 'não é número' : tipo === 3 ? 0.1 : tipo === 4 ? -bruto : bruto
    lista.push({ etapa, valor_estimado })
  }
  return lista
}

describe('agregarFunil — a conta única de "quantos e quanto em cada etapa"', () => {
  it('🔴 com as etapas do código dá EXATAMENTE o funil que dashboardComercial dava em f547b30', () => {
    const bordas: LinhaNegocioFunil[][] = [
      [],
      [{ etapa: 'LEAD', valor_estimado: null }],
      // String vinda do PostgREST, lixo e soma de flutuante que não fecha em 2 casas.
      [
        { etapa: 'ORCAMENTO', valor_estimado: '1500.50' },
        { etapa: 'ORCAMENTO', valor_estimado: 'abc' },
        { etapa: 'ORCAMENTO', valor_estimado: 0.1 },
        { etapa: 'ORCAMENTO', valor_estimado: 0.2 },
      ],
      // Etapa que o banco não aceita mais (ATENDIMENTO virou BRIEFING) e as terminais.
      [
        { etapa: 'ATENDIMENTO', valor_estimado: 999 },
        { etapa: 'VENDIDO', valor_estimado: 50_000 },
        { etapa: 'PERDIDO', valor_estimado: 70_000 },
      ],
    ]
    for (const negocios of bordas) {
      expect(agregarFunil(negocios, ETAPAS_DO_DASHBOARD_COMERCIAL)).toEqual(funilComoEra(negocios))
    }

    const sortear = sorteador(20260913)
    for (let caso = 0; caso < 500; caso++) {
      const negocios = negociosAleatorios(sortear)
      expect(agregarFunil(negocios, ETAPAS_DO_DASHBOARD_COMERCIAL)).toEqual(funilComoEra(negocios))
    }
  })
})

describe('funilAberto — o funil que a parede mostra', () => {
  const configurada = [
    { chave: 'VENDIDO', rotulo: 'Ganho', ordem: 70, ativo: true, sistema: true },
    { chave: 'NEGOCIACAO', rotulo: 'Em Negociação', ordem: 50, ativo: true, sistema: false },
    { chave: 'LEAD', rotulo: 'Novo lead', ordem: 10, ativo: true, sistema: false },
    { chave: 'PROSPECTANDO', rotulo: 'Prospectando', ordem: 20, ativo: false, sistema: false },
    { chave: 'PERDIDO', rotulo: 'Perdido', ordem: 80, ativo: true, sistema: true },
  ]
  const negocios: LinhaNegocioFunil[] = [
    { etapa: 'LEAD', valor_estimado: 10_000 },
    { etapa: 'LEAD', valor_estimado: 5_000 },
    { etapa: 'VENDIDO', valor_estimado: 80_000 },
    { etapa: 'PERDIDO', valor_estimado: 1_000 },
    { etapa: 'PROSPECTANDO', valor_estimado: 7_000 },
  ]

  it('etapas na ORDEM e com o NOME configurados na tela de Etapas — só as ativas que não são de sistema', () => {
    expect(funilAberto(negocios, configurada).map((e) => e.etapa)).toEqual(['Novo lead', 'Em Negociação'])
  })

  it('🔴 etapa sem negócio continua no funil, com zero — sumir com ela muda a forma do funil', () => {
    expect(funilAberto(negocios, configurada)).toEqual([
      { valor_etapa: 'LEAD', etapa: 'Novo lead', n: 2, valor: 15_000 },
      { valor_etapa: 'NEGOCIACAO', etapa: 'Em Negociação', n: 0, valor: 0 },
    ])
  })

  it('ganho e perdido não são funil aberto, mesmo com a etapa ativa', () => {
    const chaves = funilAberto(negocios, configurada).map((e) => e.valor_etapa)
    expect(chaves).not.toContain('VENDIDO')
    expect(chaves).not.toContain('PERDIDO')
  })

  it('sem configuração nenhuma cai nas etapas abertas do código, como o board do CRM faz', () => {
    expect(funilAberto(negocios, []).map((e) => e.valor_etapa)).toEqual([
      'LEAD',
      'PROSPECTANDO',
      'BRIEFING',
      'ORCAMENTO',
      'NEGOCIACAO',
      'FECHAMENTO',
    ])
  })
})
