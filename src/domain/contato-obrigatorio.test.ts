import { describe, it, expect } from 'vitest'
import { normalizarTelefone, soDigitos, telefoneValido, validarContatoMinimo } from './contato-obrigatorio'

describe('telefoneValido', () => {
  it('aceita celular e fixo com DDD, com ou sem máscara', () => {
    expect(telefoneValido('19999090592')).toBe(true)
    expect(telefoneValido('(19) 99909-0592')).toBe(true)
    expect(telefoneValido('1938220000')).toBe(true)
  })

  it('aceita o 55 na frente (o que vem colado do WhatsApp)', () => {
    expect(telefoneValido('5519999090592')).toBe(true)
    expect(telefoneValido('+55 19 99909-0592')).toBe(true)
  })

  it('recusa o que não dá para discar', () => {
    expect(telefoneValido('')).toBe(false)
    expect(telefoneValido('999')).toBe(false)
    expect(telefoneValido('0')).toBe(false)
    expect(telefoneValido('123456789')).toBe(false) // 9 dígitos, sem DDD
    expect(telefoneValido(null)).toBe(false)
  })

  it('recusa DDD impossível', () => {
    expect(telefoneValido('0199909059')).toBe(false)
    expect(telefoneValido('0999090592')).toBe(false)
  })

  it('celular de 11 dígitos tem que ter o 9 depois do DDD', () => {
    expect(telefoneValido('19899090592')).toBe(false)
  })
})

describe('normalizarTelefone — como grava', () => {
  it('tira máscara e o 55', () => {
    expect(normalizarTelefone('+55 (19) 99909-0592')).toBe('19999090592')
    expect(normalizarTelefone('19 3822-0000')).toBe('1938220000')
  })

  it('soDigitos não inventa nada', () => {
    expect(soDigitos(null)).toBe('')
    expect(soDigitos('abc')).toBe('')
  })
})

describe('validarContatoMinimo — nome, WhatsApp e cidade', () => {
  const bom = { nome: 'João da Silva', telefone: '(19) 99909-0592', cidade: 'Itapira' }

  it('passa com os três preenchidos e devolve o telefone normalizado', () => {
    const r = validarContatoMinimo(bom)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.telefone).toBe('19999090592')
  })

  it('cobra o nome primeiro', () => {
    const r = validarContatoMinimo({ ...bom, nome: '' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.campo).toBe('nome')
  })

  it('cobra o telefone — sem ele não existe follow-up', () => {
    const r = validarContatoMinimo({ ...bom, telefone: '' })
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.campo).toBe('telefone')
      expect(r.erro).toMatch(/DDD/)
    }
  })

  it('cobra a cidade — é ela que define frete e carga', () => {
    const r = validarContatoMinimo({ ...bom, cidade: '  ' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.campo).toBe('cidade')
  })

  it('nome de uma letra não passa por nome', () => {
    const r = validarContatoMinimo({ ...bom, nome: 'J' })
    expect(r.ok).toBe(false)
  })
})
