/**
 * Casamento entre o documento do AFD e o funcionário cadastrado.
 *
 * 🔴 O AFD IDENTIFICA POR CPF (671) OU PIS (1510), E O CADASTRO SÓ TEM CPF.
 * Ler um arquivo em leiaute 1510 e tentar casar o PIS contra a coluna de CPF
 * acharia coincidência de dígitos — pior que não achar, porque bate ponto de
 * uma pessoa na ficha de outra sem nenhum motivo real de identidade. Por isso
 * `tipoDocumento` decide tudo antes de qualquer comparação.
 *
 * ⚠️ SEM I/O.
 */

import { somenteDigitos } from '@/domain/rh/afd'

export interface PessoaDoCadastro {
  id: string
  nome: string
  cpf: string | null
  matricula: string | null
}

export type StatusCasamento = 'CASADO' | 'NAO_ENCONTRADO' | 'AMBIGUO'

export interface Casamento {
  /** O documento como veio no arquivo, com zeros à esquerda. */
  documento: string
  status: StatusCasamento
  /** Preenchido só quando `status === 'CASADO'`. */
  funcionarioId: string | null
  funcionarioNome: string | null
  /** Quantas marcações do arquivo pertencem a este documento. */
  marcacoes: number
  /** Em AMBIGUO, os candidatos que empataram. */
  candidatos: { id: string; nome: string }[]
}

/**
 * Casa cada documento distinto do arquivo com um funcionário do cadastro.
 *
 * 🔴 PIS NUNCA CASA. O cadastro (`toledo_rh_funcionarios`) não guarda PIS —
 * só CPF. Se este código comparasse os dígitos do PIS contra a coluna de CPF
 * mesmo assim, uma coincidência de 11 dígitos juntaria a marcação de uma
 * pessoa à ficha de outra sem nenhuma relação de identidade real. Por isso o
 * leiaute 1510 devolve `NAO_ENCONTRADO` para todo mundo, sem nem olhar o
 * cadastro.
 */
export function casarDocumentos(v: {
  documentos: Map<string, number>
  cadastro: PessoaDoCadastro[]
  tipoDocumento: 'CPF' | 'PIS'
}): Casamento[] {
  if (v.tipoDocumento === 'PIS') {
    return [...v.documentos.entries()].map(([documento, marcacoes]) => ({
      documento,
      status: 'NAO_ENCONTRADO' as const,
      funcionarioId: null,
      funcionarioNome: null,
      marcacoes,
      candidatos: [],
    }))
  }

  // Índice por CPF normalizado (11 últimos dígitos). Funcionário sem CPF
  // cadastrado (`null`) não entra aqui — ele nunca é candidato de ninguém,
  // então nunca produz um empate artificial em AMBIGUO.
  const porCpf = new Map<string, PessoaDoCadastro[]>()
  for (const pessoa of v.cadastro) {
    if (!pessoa.cpf) continue
    const chave = somenteDigitos(pessoa.cpf, 11)
    if (!chave) continue
    const grupo = porCpf.get(chave)
    if (grupo) grupo.push(pessoa)
    else porCpf.set(chave, [pessoa])
  }

  return [...v.documentos.entries()].map(([documento, marcacoes]) => {
    // O leiaute reserva 12 posições para um CPF de 11 dígitos: comparar cru
    // faria nenhum funcionário casar (ver `somenteDigitos` em afd.ts).
    const chave = somenteDigitos(documento, 11)
    const candidatos = porCpf.get(chave) ?? []

    if (candidatos.length === 1) {
      const [unico] = candidatos
      return {
        documento,
        status: 'CASADO' as const,
        funcionarioId: unico.id,
        funcionarioNome: unico.nome,
        marcacoes,
        candidatos: [],
      }
    }

    if (candidatos.length > 1) {
      // 🔴 Escolher o primeiro poria o ponto de uma pessoa na ficha de outra,
      // e ninguém confere ponto alheio — por isso nenhum dos dois vira CASADO.
      return {
        documento,
        status: 'AMBIGUO' as const,
        funcionarioId: null,
        funcionarioNome: null,
        marcacoes,
        candidatos: candidatos.map((c) => ({ id: c.id, nome: c.nome })),
      }
    }

    return {
      documento,
      status: 'NAO_ENCONTRADO' as const,
      funcionarioId: null,
      funcionarioNome: null,
      marcacoes,
      candidatos: [],
    }
  })
}

/** Resumo para a tela decidir se dá para importar. */
export function resumoDoCasamento(cs: Casamento[]): {
  casados: number
  naoEncontrados: number
  ambiguos: number
  marcacoesCasadas: number
  marcacoesOrfas: number
  podeImportar: boolean
} {
  let casados = 0
  let naoEncontrados = 0
  let ambiguos = 0
  let marcacoesCasadas = 0
  let marcacoesOrfas = 0

  for (const c of cs) {
    if (c.status === 'CASADO') {
      casados += 1
      marcacoesCasadas += c.marcacoes
    } else {
      // NAO_ENCONTRADO e AMBIGUO são as duas formas de "não deu para casar",
      // e as duas deixam a marcação de fora do espelho de ponto — por isso
      // somam na mesma órfã.
      if (c.status === 'NAO_ENCONTRADO') naoEncontrados += 1
      else ambiguos += 1
      marcacoesOrfas += c.marcacoes
    }
  }

  return {
    casados,
    naoEncontrados,
    ambiguos,
    marcacoesCasadas,
    marcacoesOrfas,
    // Arquivo com parte casada e parte órfã é importável — as órfãs ficam de
    // fora e a tela avisa; só bloqueia quando NINGUÉM casou.
    podeImportar: casados > 0,
  }
}
