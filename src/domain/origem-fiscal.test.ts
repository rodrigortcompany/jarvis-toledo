import { describe, it, expect } from 'vitest'
import { origemFiscalValida, ROTULO_ORIGEM_FISCAL } from './origem-fiscal'

describe('origem fiscal da entrada', () => {
  it('aceita só os dois valores que existem', () => {
    expect(origemFiscalValida('COM_NOTA')).toBe(true)
    expect(origemFiscalValida('SEM_NOTA')).toBe(true)
    expect(origemFiscalValida('TALVEZ')).toBe(false)
    expect(origemFiscalValida('')).toBe(false)
    expect(origemFiscalValida(null)).toBe(false)
  })

  it('cada uma tem rótulo em português para a tela', () => {
    expect(ROTULO_ORIGEM_FISCAL.COM_NOTA).toBe('Com nota')
    expect(ROTULO_ORIGEM_FISCAL.SEM_NOTA).toBe('Sem nota')
  })
})
