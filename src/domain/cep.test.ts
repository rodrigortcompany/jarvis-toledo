import { describe, it, expect } from 'vitest'
import { lerBrasilApi, lerViaCep, mascararCep, soDigitosDoCep } from './cep'

describe('CEP enquanto se digita', () => {
  it('só números, no máximo 8, com hífen depois do 5º', () => {
    expect(mascararCep('1397')).toBe('1397')
    expect(mascararCep('139740')).toBe('13974-0')
    expect(mascararCep('13974-000999')).toBe('13974-000')
    expect(soDigitosDoCep('13.974-000')).toBe('13974000')
  })
})

describe('leitura das fontes', () => {
  it('ViaCEP: endereço, "não existe" (erro true ou "true") e resposta ilegível', () => {
    expect(lerViaCep({ cep: '13974-000', logradouro: 'Rua Coronel Pedro Penteado', bairro: 'Centro', localidade: 'Itapira', uf: 'sp' })).toEqual({
      ok: true,
      endereco: { logradouro: 'Rua Coronel Pedro Penteado', bairro: 'Centro', cidade: 'Itapira', uf: 'SP' },
    })
    expect(lerViaCep({ erro: true })).toEqual({ ok: false, motivo: 'NAO_EXISTE' })
    expect(lerViaCep({ erro: 'true' })).toEqual({ ok: false, motivo: 'NAO_EXISTE' })
    expect(lerViaCep(null)).toBeNull()
  })

  it('CEP de cidade pequena: sem rua nem bairro, mas com cidade', () => {
    expect(lerViaCep({ logradouro: '', bairro: '', localidade: 'Lindóia', uf: 'SP' })).toEqual({ ok: true, endereco: { logradouro: '', bairro: '', cidade: 'Lindóia', uf: 'SP' } })
  })

  it('BrasilAPI: 404 é "não existe"; 5xx é fora do ar', () => {
    expect(lerBrasilApi(200, { street: 'Av. Brasil', neighborhood: 'Centro', city: 'Mogi Mirim', state: 'SP' })).toEqual({
      ok: true,
      endereco: { logradouro: 'Av. Brasil', bairro: 'Centro', cidade: 'Mogi Mirim', uf: 'SP' },
    })
    expect(lerBrasilApi(404, { message: 'não encontrado' })).toEqual({ ok: false, motivo: 'NAO_EXISTE' })
    expect(lerBrasilApi(500, null)).toBeNull()
  })
})
