import { describe, it, expect } from 'vitest'
import { contarMarcacoesAGravar, marcacoesParaGravar } from './marcacoes-para-gravar'
import type { LeituraAFD, MarcacaoLida } from './afd'
import type { Casamento } from './casar-funcionarios'

const marcacao = (p: Partial<MarcacaoLida> & { documento: string; minuto: number }): MarcacaoLida => ({
  nsr: 1,
  dia: '2026-09-07',
  linha: 2,
  ...p,
})

const leitura = (marcacoes: MarcacaoLida[]): LeituraAFD => ({
  leiaute: 'P671',
  tipoDocumento: 'CPF',
  empregador: '12345678000199',
  marcacoes,
  documentos: new Set(marcacoes.map((m) => m.documento)),
  primeiroDia: marcacoes[0]?.dia ?? null,
  ultimoDia: marcacoes[marcacoes.length - 1]?.dia ?? null,
  problemas: [],
})

const casado = (documento: string, funcionarioId: string, marcacoes: number): Casamento => ({
  documento,
  status: 'CASADO',
  funcionarioId,
  funcionarioNome: 'Alguém',
  marcacoes,
  candidatos: [],
})

const orfao = (documento: string, status: 'NAO_ENCONTRADO' | 'AMBIGUO', marcacoes: number): Casamento => ({
  documento,
  status,
  funcionarioId: null,
  funcionarioNome: null,
  marcacoes,
  candidatos: [],
})

describe('marcacoesParaGravar', () => {
  it('monta uma linha por marcação de documento CASADO, com origem IMPORTADA e o id da importação', () => {
    const l = leitura([
      marcacao({ documento: '012345678901', minuto: 480, dia: '2026-09-07' }),
      marcacao({ documento: '012345678901', minuto: 1020, dia: '2026-09-07' }),
    ])
    const casamentos = [casado('012345678901', 'func-1', 2)]

    const linhas = marcacoesParaGravar(l, casamentos, 'imp-1')

    expect(linhas).toEqual([
      { funcionario_id: 'func-1', dia: '2026-09-07', minuto: 480, origem: 'IMPORTADA', importacao_id: 'imp-1' },
      { funcionario_id: 'func-1', dia: '2026-09-07', minuto: 1020, origem: 'IMPORTADA', importacao_id: 'imp-1' },
    ])
  })

  it('🔴 marcação de documento NAO_ENCONTRADO ou AMBIGUO fica de fora — gravar sem funcionário certo poria ponto de uma pessoa na ficha de outra', () => {
    const l = leitura([
      marcacao({ documento: '012345678901', minuto: 480 }), // casado
      marcacao({ documento: '999999999999', minuto: 500 }), // não encontrado
      marcacao({ documento: '111111111111', minuto: 510 }), // ambíguo
    ])
    const casamentos = [
      casado('012345678901', 'func-1', 1),
      orfao('999999999999', 'NAO_ENCONTRADO', 1),
      orfao('111111111111', 'AMBIGUO', 1),
    ]

    const linhas = marcacoesParaGravar(l, casamentos, 'imp-1')

    expect(linhas).toHaveLength(1)
    expect(linhas[0].funcionario_id).toBe('func-1')
    expect(linhas[0].minuto).toBe(480)
  })

  it('arquivo sem nenhum CASADO devolve lista vazia, não lança', () => {
    const l = leitura([marcacao({ documento: '999999999999', minuto: 480 })])
    const casamentos = [orfao('999999999999', 'NAO_ENCONTRADO', 1)]

    expect(marcacoesParaGravar(l, casamentos, 'imp-1')).toEqual([])
  })

  it('🔴 ACHADO DA REVISÃO FINAL: duas marcações IDÊNTICAS no mesmo arquivo (mesmo funcionário, dia e minuto) viram UMA linha só', () => {
    // Simula o relógio exportando a mesma batida duas vezes (ou um AFD
    // cumulativo repetindo uma linha) — sem dedup, `confirmarImportacao`
    // contaria a segunda como "já existia" quando ela nunca existiu antes
    // deste upload (mesmo defeito do achado 5, contagem de gravadas/jaExistiam).
    const l = leitura([
      marcacao({ documento: '012345678901', minuto: 480, dia: '2026-09-07' }),
      marcacao({ documento: '012345678901', minuto: 480, dia: '2026-09-07' }), // idêntica
      marcacao({ documento: '012345678901', minuto: 1020, dia: '2026-09-07' }),
    ])
    const casamentos = [casado('012345678901', 'func-1', 3)]

    const linhas = marcacoesParaGravar(l, casamentos, 'imp-1')

    expect(linhas).toHaveLength(2)
    expect(linhas).toEqual([
      { funcionario_id: 'func-1', dia: '2026-09-07', minuto: 480, origem: 'IMPORTADA', importacao_id: 'imp-1' },
      { funcionario_id: 'func-1', dia: '2026-09-07', minuto: 1020, origem: 'IMPORTADA', importacao_id: 'imp-1' },
    ])
  })

  it('mesma marcação (dia+minuto) de PESSOAS diferentes não é duplicata — a chave inclui o funcionário', () => {
    const l = leitura([
      marcacao({ documento: '012345678901', minuto: 480, dia: '2026-09-07' }),
      marcacao({ documento: '022222222222', minuto: 480, dia: '2026-09-07' }),
    ])
    const casamentos = [casado('012345678901', 'func-1', 1), casado('022222222222', 'func-2', 1)]

    const linhas = marcacoesParaGravar(l, casamentos, 'imp-1')

    expect(linhas).toHaveLength(2)
    expect(linhas.map((x) => x.funcionario_id).sort()).toEqual(['func-1', 'func-2'])
  })

  it('duas pessoas casadas no mesmo arquivo geram linhas com o funcionario_id de cada uma', () => {
    const l = leitura([
      marcacao({ documento: '012345678901', minuto: 480 }),
      marcacao({ documento: '022222222222', minuto: 490 }),
    ])
    const casamentos = [casado('012345678901', 'func-1', 1), casado('022222222222', 'func-2', 1)]

    const linhas = marcacoesParaGravar(l, casamentos, 'imp-9')

    expect(linhas.map((x) => x.funcionario_id).sort()).toEqual(['func-1', 'func-2'])
    expect(linhas.every((x) => x.importacao_id === 'imp-9' && x.origem === 'IMPORTADA')).toBe(true)
  })
})

describe('contarMarcacoesAGravar', () => {
  it('🔴 ACHADO DA REVISÃO FINAL (08/09/2026): conta o MESMO dedupe de `marcacoesParaGravar`, não o bruto por documento', () => {
    // A prévia (`previsualizarAFD`) usa este número para prometer "X
    // marcações serão gravadas" — se ele não deduplicasse, a promessa não
    // bateria com `gravadas + jaExistiam` do card de resultado.
    const l = leitura([
      marcacao({ documento: '012345678901', minuto: 480, dia: '2026-09-07' }),
      marcacao({ documento: '012345678901', minuto: 480, dia: '2026-09-07' }), // idêntica
      marcacao({ documento: '012345678901', minuto: 1020, dia: '2026-09-07' }),
    ])
    const casamentos = [casado('012345678901', 'func-1', 3)]

    expect(contarMarcacoesAGravar(l, casamentos)).toBe(2)
    expect(contarMarcacoesAGravar(l, casamentos)).toBe(marcacoesParaGravar(l, casamentos, 'qualquer').length)
  })

  it('documento NAO_ENCONTRADO/AMBIGUO não entra na contagem, igual a `marcacoesParaGravar`', () => {
    const l = leitura([
      marcacao({ documento: '012345678901', minuto: 480 }),
      marcacao({ documento: '999999999999', minuto: 500 }),
    ])
    const casamentos = [casado('012345678901', 'func-1', 1), orfao('999999999999', 'NAO_ENCONTRADO', 1)]

    expect(contarMarcacoesAGravar(l, casamentos)).toBe(1)
  })

  it('arquivo sem duplicata: a contagem bate com o total de marcações casadas', () => {
    const l = leitura([
      marcacao({ documento: '012345678901', minuto: 480 }),
      marcacao({ documento: '012345678901', minuto: 1020 }),
    ])
    const casamentos = [casado('012345678901', 'func-1', 2)]

    expect(contarMarcacoesAGravar(l, casamentos)).toBe(2)
  })
})
