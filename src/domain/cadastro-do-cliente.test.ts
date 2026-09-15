import { describe, it, expect } from 'vitest'
import {
  cnpjValido,
  formatarDocumento,
  inscricaoEstadualValida,
  mascararDocumento,
  normalizarCadastroParaNota,
  tipoDoDocumento,
  validarCadastroParaNota,
  type CadastroParaNota,
} from './cadastro-do-cliente'
import type { EntregaDoGanho } from './acordo-do-ganho'

// Rodrigo, 15/09/2026: "Cadastro do CLIENTE (NOME, endereço, CPF ou CNPJ, Inscrição
// Estadual (se CNPJ e se tiver), e-mail não é obrigado) se tiver COM PAPEL (NF) aí é
// obrigatório esses dados. Todos são obrigatórios, menos email."

const ENTREGA: EntregaDoGanho = {
  retira: false,
  endereco: { cep: '13970-000', logradouro: 'Rua das Palmeiras', numero: '120', complemento: '', bairro: 'Centro', cidade: 'Itapira', uf: 'SP', referencia: 'Portão azul' },
}

// CPF e CNPJ de exemplo com dígito certo (não pertencem a ninguém de propósito).
const CPF = '111.444.777-35'
const CNPJ = '11.222.333/0001-81'

const PF: CadastroParaNota = { nome: 'Maria da Silva', documento: CPF, inscricaoEstadual: null, semInscricaoEstadual: false, email: null, endereco: null }
const PJ: CadastroParaNota = { nome: 'Construtora Horizonte Ltda', documento: CNPJ, inscricaoEstadual: '110.042.490.114', semInscricaoEstadual: false, email: '', endereco: null }

const motivo = (c: CadastroParaNota | null, entrega: EntregaDoGanho | null = ENTREGA) => {
  const r = validarCadastroParaNota(c, entrega)
  return r.ok ? null : r.motivo
}

describe('documento', () => {
  it('11 números é CPF, 14 é CNPJ — o tipo sai do documento', () => {
    expect(tipoDoDocumento(CPF)).toBe('PF')
    expect(tipoDoDocumento(CNPJ)).toBe('PJ')
    expect(tipoDoDocumento('123')).toBeNull()
  })

  it('🔴 CNPJ alfanumérico (Receita, julho de 2026) — o exemplo oficial passa', () => {
    expect(cnpjValido('12.ABC.345/01DE-35')).toBe(true)
    expect(tipoDoDocumento('12.abc.345/01de-35')).toBe('PJ')
    expect(cnpjValido('12.ABC.345/01DE-36')).toBe(false)
    expect(cnpjValido(CNPJ)).toBe(true)
    expect(cnpjValido('11.111.111/1111-11')).toBe(false)
  })

  it('máscara enquanto se digita: CPF até 11 números, CNPJ a partir do 12º ou com letra', () => {
    expect(mascararDocumento('111')).toBe('111')
    expect(mascararDocumento('1114447')).toBe('111.444.7')
    expect(mascararDocumento('11144477735')).toBe('111.444.777-35')
    expect(mascararDocumento('112223330001')).toBe('11.222.333/0001')
    expect(mascararDocumento('11222333000181999')).toBe('11.222.333/0001-81')
    expect(mascararDocumento('12abc')).toBe('12.ABC')
  })

  it('formata para ler', () => {
    expect(formatarDocumento('11144477735')).toBe('111.444.777-35')
    expect(formatarDocumento('12ABC34501DE35')).toBe('12.ABC.345/01DE-35')
  })
})

describe('🔴 validarCadastroParaNota — tudo obrigatório, menos o e-mail', () => {
  it('pessoa física completa, com o endereço da entrega, passa', () => {
    expect(validarCadastroParaNota(PF, ENTREGA)).toEqual({ ok: true })
  })

  it('empresa com inscrição estadual, e empresa que marcou "não tem", passam', () => {
    expect(validarCadastroParaNota(PJ, ENTREGA)).toEqual({ ok: true })
    expect(validarCadastroParaNota({ ...PJ, inscricaoEstadual: '', semInscricaoEstadual: true }, ENTREGA)).toEqual({ ok: true })
  })

  it('cada falta diz qual é', () => {
    expect(motivo(null)).toMatch(/cadastro do cliente/)
    expect(motivo({ ...PF, documento: '' })).toMatch(/CPF ou o CNPJ/)
    expect(motivo({ ...PF, documento: '1234567' })).toMatch(/11 números.*14/)
    expect(motivo({ ...PF, documento: '111.444.777-36' })).toMatch(/CPF inválido/)
    expect(motivo({ ...PJ, documento: '11.222.333/0001-82' })).toMatch(/CNPJ inválido/)
    expect(motivo({ ...PF, nome: '' })).toMatch(/nome do cliente/)
    expect(motivo({ ...PJ, nome: '' })).toMatch(/razão social/)
  })

  it('pessoa física vai com nome e sobrenome', () => {
    expect(motivo({ ...PF, nome: 'Maria' })).toMatch(/nome e sobrenome/)
  })

  it('🔴 nome sem sentido não passa', () => {
    expect(motivo({ ...PF, nome: 'auahushsauhasuuhasua silva' })).toMatch(/não parece um nome/)
  })

  it('🔴 inscrição estadual "se tiver" é escolha explícita: o número, ou a marca de que não tem', () => {
    expect(motivo({ ...PJ, inscricaoEstadual: '' })).toMatch(/inscrição estadual.*não tem/)
    expect(motivo({ ...PJ, inscricaoEstadual: '123' })).toMatch(/8 a 14 números/)
    // CPF não tem a pergunta.
    expect(validarCadastroParaNota({ ...PF, inscricaoEstadual: '' }, ENTREGA)).toEqual({ ok: true })
  })

  it('e-mail é opcional, mas se vier tem que ser e-mail', () => {
    expect(validarCadastroParaNota({ ...PF, email: '' }, ENTREGA)).toEqual({ ok: true })
    expect(validarCadastroParaNota({ ...PF, email: 'maria@obra.com.br' }, ENTREGA)).toEqual({ ok: true })
    expect(motivo({ ...PF, email: 'maria@' })).toMatch(/E-mail inválido/)
  })

  it('"mesmo da entrega" só existe quando há entrega; quem retira informa o endereço', () => {
    expect(motivo(PF, { retira: true })).toMatch(/endereço do cliente/)
    const endereco = { cep: '13970-000', logradouro: 'Rua Sete', numero: '10', complemento: '', bairro: 'Centro', cidade: 'Itapira', uf: 'SP' }
    expect(validarCadastroParaNota({ ...PF, endereco }, { retira: true })).toEqual({ ok: true })
    // O endereço da nota exige CEP mesmo que a entrega não peça.
    expect(motivo({ ...PF, endereco: { ...endereco, cep: '' } }, { retira: true })).toMatch(/CEP do cliente/)
  })
})

describe('normalizarCadastroParaNota', () => {
  it('documento sem máscara, tipo pelo documento, e-mail minúsculo, vazio vira null', () => {
    expect(normalizarCadastroParaNota({ ...PJ, nome: '  Construtora   Horizonte  Ltda ', email: ' Obra@X.com ' })).toEqual({
      nome: 'Construtora Horizonte Ltda',
      tipo: 'PJ',
      documento: '11222333000181',
      inscricaoEstadual: '110042490114',
      semInscricaoEstadual: false,
      email: 'obra@x.com',
      endereco: null,
    })
  })

  it('pessoa física nunca grava inscrição estadual; número digitado vence a marca "não tem"', () => {
    expect(normalizarCadastroParaNota({ ...PF, inscricaoEstadual: '123456789', semInscricaoEstadual: true })).toMatchObject({ tipo: 'PF', inscricaoEstadual: null, semInscricaoEstadual: false })
    expect(normalizarCadastroParaNota({ ...PJ, semInscricaoEstadual: true })).toMatchObject({ inscricaoEstadual: '110042490114', semInscricaoEstadual: false })
  })
})

describe('inscricaoEstadualValida', () => {
  it('8 a 14 números, produtor rural de SP com P, sequência igual não', () => {
    expect(inscricaoEstadualValida('110.042.490.114')).toBe(true)
    expect(inscricaoEstadualValida('P-01100424.3/002')).toBe(true)
    expect(inscricaoEstadualValida('12345678')).toBe(true)
    expect(inscricaoEstadualValida('1234567')).toBe(false)
    expect(inscricaoEstadualValida('111111111111')).toBe(false)
  })
})
