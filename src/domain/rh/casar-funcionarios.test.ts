import { describe, it, expect } from 'vitest'
import { casarDocumentos, resumoDoCasamento, type PessoaDoCadastro } from './casar-funcionarios'

const pessoa = (p: Partial<PessoaDoCadastro> & { id: string; nome: string }): PessoaDoCadastro => ({
  cpf: null,
  matricula: null,
  ...p,
})

describe('casarDocumentos — CPF (Portaria 671)', () => {
  it('🔴 o CPF de 12 dígitos do arquivo casa com o CPF formatado de 11 do cadastro', () => {
    // O leiaute reserva 12 posições para um CPF de 11 dígitos: chega com um
    // zero à esquerda. Comparar cru contra o `123.456.789-01` do cadastro faz
    // NENHUM funcionário casar — por isso os dois lados passam por
    // `somenteDigitos(doc, 11)` antes da comparação.
    const cadastro = [pessoa({ id: '1', nome: 'João', cpf: '123.456.789-01' })]
    const documentos = new Map([['012345678901', 3]])

    const r = casarDocumentos({ documentos, cadastro, tipoDocumento: 'CPF' })

    expect(r).toEqual([
      {
        documento: '012345678901',
        status: 'CASADO',
        funcionarioId: '1',
        funcionarioNome: 'João',
        marcacoes: 3,
        candidatos: [],
      },
    ])
  })

  it('funcionário sem CPF cadastrado nunca casa, e não vira AMBIGUO', () => {
    // Ausência de CPF é `null`, não candidato a comparação. Se entrasse na
    // disputa, um documento vazio bateria com todo mundo sem CPF ao mesmo
    // tempo e o resultado viraria AMBIGUO por acidente.
    const cadastro = [
      pessoa({ id: '1', nome: 'Maria', cpf: null }),
      pessoa({ id: '2', nome: 'Ana', cpf: '111.111.111-11' }),
    ]
    const documentos = new Map([['011111111111', 5]])

    const r = casarDocumentos({ documentos, cadastro, tipoDocumento: 'CPF' })

    expect(r).toEqual([
      {
        documento: '011111111111',
        status: 'CASADO',
        funcionarioId: '2',
        funcionarioNome: 'Ana',
        marcacoes: 5,
        candidatos: [],
      },
    ])
  })

  it('🔴 dois funcionários com o mesmo CPF dão AMBIGUO, os dois em candidatos', () => {
    // Escolher o primeiro poria o ponto de uma pessoa na ficha de outra, e
    // ninguém confere ponto alheio — por isso nenhum dos dois vira CASADO.
    const cadastro = [
      pessoa({ id: '1', nome: 'João', cpf: '123.456.789-01' }),
      pessoa({ id: '2', nome: 'João da Silva', cpf: '123.456.789-01' }),
    ]
    const documentos = new Map([['012345678901', 2]])

    const r = casarDocumentos({ documentos, cadastro, tipoDocumento: 'CPF' })

    expect(r).toEqual([
      {
        documento: '012345678901',
        status: 'AMBIGUO',
        funcionarioId: null,
        funcionarioNome: null,
        marcacoes: 2,
        candidatos: [
          { id: '1', nome: 'João' },
          { id: '2', nome: 'João da Silva' },
        ],
      },
    ])
  })

  it('documento sem ninguém no cadastro dá NAO_ENCONTRADO', () => {
    const cadastro = [pessoa({ id: '1', nome: 'João', cpf: '123.456.789-01' })]
    const documentos = new Map([['999999999999', 1]])

    const r = casarDocumentos({ documentos, cadastro, tipoDocumento: 'CPF' })

    expect(r).toEqual([
      {
        documento: '999999999999',
        status: 'NAO_ENCONTRADO',
        funcionarioId: null,
        funcionarioNome: null,
        marcacoes: 1,
        candidatos: [],
      },
    ])
  })
})

describe('casarDocumentos — PIS (Portaria 1510)', () => {
  it('🔴 tipoDocumento PIS dá tudo NAO_ENCONTRADO, mesmo com dígitos coincidentes no CPF do cadastro', () => {
    // O cadastro só guarda CPF. Casar PIS contra a coluna de CPF acharia
    // coincidência de dígitos — o que é pior que não achar, porque bate ponto
    // de uma pessoa na ficha de outra sem nenhum motivo real de identidade.
    const cadastro = [pessoa({ id: '1', nome: 'João', cpf: '123.456.789-01' })]
    const documentos = new Map([['012345678901', 4]])

    const r = casarDocumentos({ documentos, cadastro, tipoDocumento: 'PIS' })

    expect(r).toEqual([
      {
        documento: '012345678901',
        status: 'NAO_ENCONTRADO',
        funcionarioId: null,
        funcionarioNome: null,
        marcacoes: 4,
        candidatos: [],
      },
    ])
  })
})

describe('resumoDoCasamento', () => {
  it('podeImportar é true havendo ao menos um casado, mesmo com órfãs', () => {
    // Arquivo com parte casada e parte órfã é importável — as órfãs ficam de
    // fora e a tela mostra, mas o resto não pode ficar refém do que faltou.
    const cs = casarDocumentos({
      documentos: new Map([
        ['012345678901', 3],
        ['999999999999', 2],
      ]),
      cadastro: [pessoa({ id: '1', nome: 'João', cpf: '123.456.789-01' })],
      tipoDocumento: 'CPF',
    })

    expect(resumoDoCasamento(cs)).toEqual({
      casados: 1,
      naoEncontrados: 1,
      ambiguos: 0,
      marcacoesCasadas: 3,
      marcacoesOrfas: 2,
      podeImportar: true,
    })
  })

  it('marcacoesOrfas soma NAO_ENCONTRADO e AMBIGUO juntos', () => {
    const cs = casarDocumentos({
      documentos: new Map([
        ['012345678901', 3], // vai empatar
        ['999999999999', 2], // vai ficar sem ninguém
      ]),
      cadastro: [
        pessoa({ id: '1', nome: 'João', cpf: '123.456.789-01' }),
        pessoa({ id: '2', nome: 'João da Silva', cpf: '123.456.789-01' }),
      ],
      tipoDocumento: 'CPF',
    })

    const resumo = resumoDoCasamento(cs)
    expect(resumo.ambiguos).toBe(1)
    expect(resumo.naoEncontrados).toBe(1)
    expect(resumo.marcacoesOrfas).toBe(5)
    expect(resumo.podeImportar).toBe(false)
  })

  it('lista vazia devolve resumo zerado com podeImportar false', () => {
    expect(resumoDoCasamento([])).toEqual({
      casados: 0,
      naoEncontrados: 0,
      ambiguos: 0,
      marcacoesCasadas: 0,
      marcacoesOrfas: 0,
      podeImportar: false,
    })
  })
})
