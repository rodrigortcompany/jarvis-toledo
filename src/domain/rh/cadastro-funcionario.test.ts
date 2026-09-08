import { describe, it, expect } from 'vitest'
import { cpfValido, validarFuncionario, formatarCpf, type PayloadFuncionario } from './cadastro-funcionario'

/** Payload mínimo válido — só os dois campos obrigatórios. */
function payloadMinimo(extra: Partial<PayloadFuncionario> = {}): PayloadFuncionario {
  return {
    nome: 'João da Silva',
    cpf: null,
    matricula: null,
    cargoId: null,
    cargoTexto: null,
    setor: null,
    admissao: '2026-01-10',
    demissao: null,
    salario: null,
    jornadaId: null,
    feriasInicioAquisitivo: null,
    telefone: null,
    observacao: null,
    profileId: null,
    ...extra,
  }
}

describe('cpfValido — o dígito verificador', () => {
  it('aceita um CPF real com dígito verificador correto', () => {
    // 111.444.777-35 é o CPF de exemplo oficial (Receita Federal) para testes.
    expect(cpfValido('11144477735')).toBe(true)
  })

  it('🔴 rejeita o mesmo CPF com o segundo dígito trocado', () => {
    // É o defeito mais provável: um dedo escorrega no ÚLTIMO dígito e o
    // resto do número continua parecendo plausível.
    expect(cpfValido('11144477736')).toBe(false)
  })

  it('🔴 rejeita sequência de dígitos repetidos mesmo passando no cálculo', () => {
    // 111.111.111-11 SATISFAZ a fórmula do dígito verificador (1×54%11=10→d=1,
    // 1×65%11=10→d=1) mas nunca foi emitido — é a cegueira clássica de quem
    // implementa só a conta e esquece a lista de blacklist.
    expect(cpfValido('11111111111')).toBe(false)
    expect(cpfValido('00000000000')).toBe(false)
  })

  it('rejeita string com menos de 11 dígitos', () => {
    expect(cpfValido('1234567890')).toBe(false)
  })

  it('rejeita lixo não numérico', () => {
    expect(cpfValido('abc.def.ghi-jk')).toBe(false)
  })
})

describe('validarFuncionario — obrigatórios', () => {
  it('aceita o payload mínimo (nome + admissão)', () => {
    const r = validarFuncionario(payloadMinimo())
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.dados.nome).toBe('João da Silva')
      expect(r.dados.salario).toBeNull()
      expect(r.dados.cpf).toBeNull()
    }
  })

  it('rejeita nome vazio', () => {
    const r = validarFuncionario(payloadMinimo({ nome: '   ' }))
    expect(r.ok).toBe(false)
  })

  it('rejeita admissão vazia', () => {
    const r = validarFuncionario(payloadMinimo({ admissao: '' }))
    expect(r.ok).toBe(false)
  })

  it('rejeita admissão que não é uma data', () => {
    const r = validarFuncionario(payloadMinimo({ admissao: 'ontem' }))
    expect(r.ok).toBe(false)
  })
})

describe('validarFuncionario — CPF', () => {
  it('limpa máscara e guarda só dígitos', () => {
    const r = validarFuncionario(payloadMinimo({ cpf: '111.444.777-35' }))
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.dados.cpf).toBe('11144477735')
  })

  it('🔴 rejeita CPF com dígito verificador errado, com mensagem clara', () => {
    const r = validarFuncionario(payloadMinimo({ cpf: '111.444.777-36' }))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.erro.toLowerCase()).toContain('cpf')
  })

  it('CPF ausente não é erro — o campo é opcional', () => {
    const r = validarFuncionario(payloadMinimo({ cpf: '' }))
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.dados.cpf).toBeNull()
  })
})

describe('validarFuncionario — salário', () => {
  it('salário vazio grava null, nunca zero', () => {
    const r = validarFuncionario(payloadMinimo({ salario: '' }))
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.dados.salario).toBeNull()
  })

  it('aceita vírgula como separador decimal (formato BR)', () => {
    const r = validarFuncionario(payloadMinimo({ salario: '3.500,50' }))
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.dados.salario).toBe(3500.5)
  })

  it('salário "0" digitado de propósito grava 0, não null — é uma afirmação', () => {
    const r = validarFuncionario(payloadMinimo({ salario: '0' }))
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.dados.salario).toBe(0)
  })

  it('rejeita salário não numérico', () => {
    const r = validarFuncionario(payloadMinimo({ salario: 'abc' }))
    expect(r.ok).toBe(false)
  })

  it('rejeita salário negativo', () => {
    const r = validarFuncionario(payloadMinimo({ salario: '-100' }))
    expect(r.ok).toBe(false)
  })
})

describe('validarFuncionario — demissão', () => {
  it('rejeita demissão anterior à admissão', () => {
    const r = validarFuncionario(payloadMinimo({ admissao: '2026-05-01', demissao: '2026-04-30' }))
    expect(r.ok).toBe(false)
  })

  it('aceita demissão no mesmo dia da admissão (contratou e desligou no dia)', () => {
    const r = validarFuncionario(payloadMinimo({ admissao: '2026-05-01', demissao: '2026-05-01' }))
    expect(r.ok).toBe(true)
  })

  it('aceita demissão posterior à admissão', () => {
    const r = validarFuncionario(payloadMinimo({ admissao: '2026-01-01', demissao: '2026-06-30' }))
    expect(r.ok).toBe(true)
  })
})

describe('validarFuncionario — cargo (as duas fontes nunca coexistem)', () => {
  it('cargo do cadastro: grava cargoId, cargoTexto vira null', () => {
    const r = validarFuncionario(payloadMinimo({ cargoId: 'uuid-do-cargo', cargoTexto: null }))
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.dados.cargoId).toBe('uuid-do-cargo')
      expect(r.dados.cargoTexto).toBeNull()
    }
  })

  it('cargo em texto livre: grava cargoTexto, cargoId fica null', () => {
    const r = validarFuncionario(payloadMinimo({ cargoId: null, cargoTexto: 'Operador de perfiladeira' }))
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.dados.cargoId).toBeNull()
      expect(r.dados.cargoTexto).toBe('Operador de perfiladeira')
    }
  })

  it('🔴 se os dois vierem preenchidos (defesa contra payload malformado), cargoId vence e cargoTexto é descartado', () => {
    // Gravar os dois criaria duas fontes pro mesmo campo — a tela teria que
    // escolher qual mostrar, e foi assim que o preço já divergiu da planilha
    // uma vez (ver o comentário no topo do arquivo).
    const r = validarFuncionario(payloadMinimo({ cargoId: 'uuid-do-cargo', cargoTexto: 'Texto que não devia ir' }))
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.dados.cargoId).toBe('uuid-do-cargo')
      expect(r.dados.cargoTexto).toBeNull()
    }
  })
})

describe('validarFuncionario — campos opcionais vazios viram null, nunca string vazia', () => {
  it('matrícula, setor, telefone, observação e ferias em branco viram null', () => {
    const r = validarFuncionario(
      payloadMinimo({ matricula: '  ', setor: '', telefone: '', observacao: '   ', feriasInicioAquisitivo: '' }),
    )
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.dados.matricula).toBeNull()
      expect(r.dados.setor).toBeNull()
      expect(r.dados.telefone).toBeNull()
      expect(r.dados.observacao).toBeNull()
      expect(r.dados.feriasInicioAquisitivo).toBeNull()
    }
  })

  it('rejeita ferias_inicio_aquisitivo que não é uma data válida', () => {
    const r = validarFuncionario(payloadMinimo({ feriasInicioAquisitivo: '31/02/2026' }))
    expect(r.ok).toBe(false)
  })
})

describe('formatarCpf', () => {
  it('formata 11 dígitos com máscara', () => {
    expect(formatarCpf('11144477735')).toBe('111.444.777-35')
  })

  it('nulo permanece nulo', () => {
    expect(formatarCpf(null)).toBeNull()
  })
})
