import { describe, it, expect } from 'vitest'
import { limparDigitacao, temCaractereEstranho, textoSemSentido } from './texto-sem-sentido'

// Rodrigo, 15/09/2026: "Bloquear de digitar coisas NADA A VER (NO ENDEREÇO, CEP,
// etc) evitar por exemplo 'auahushsauhasuuhasua' textos assim nada a ver."

describe('🔴 textoSemSentido — o que é soco no teclado', () => {
  it('o exemplo do pedido e as outras formas de digitar qualquer coisa', () => {
    for (const lixo of [
      'auahushsauhasuuhasua',
      'kkkkkkk',
      'hahahaha',
      'asdasdasd',
      'asdasd',
      'qwertyuiop',
      'sdfghjkl',
      'hasuhasuhas',
      'ajsdhakjsdh',
      'jakshdkjahsd',
      'fjdksla',
      'ashuashuashuas',
      'bla bla bla',
      'teste',
      'Rua auahushsauhasuuhasua',
    ]) {
      expect(textoSemSentido(lixo), lixo).toBe(true)
    }
  })

  it('🔴 nome real, por mais estranho, passa — falso positivo trava venda de verdade', () => {
    // Amostra do que foi conferido contra 5.298 municípios, 9.253 distritos (IBGE)
    // e 651 ruas + 534 bairros reais (ViaCEP) em 15/09/2026: zero barrados.
    for (const real of [
      'Itaquaquecetuba',
      'Pindamonhangaba',
      'Araraquara',
      'Piripiri',
      'Caracará',
      'Cururupu',
      'Mississippi',
      'Kretzschmar',
      'Lehmkuhl',
      'Schwarzenegger',
      'Adhemar de Barros',
      'Edson Arantes',
      'Khalil Haddad',
      'Desde 1990',
      'Transformadores',
      'Rua Liberty',
      'Avenida Pio XII',
      'Dom Pedro III',
      "Alta Floresta D'Oeste",
      'Rodovia SP-340 km 12',
      'SHCGN',
      'Ybyrá',
      'Portão azul ao lado do mercado',
      'Lote 3/Quadra B',
    ]) {
      expect(textoSemSentido(real), real).toBe(false)
    }
  })

  it('vazio não é sem sentido — obrigatório é outra regra', () => {
    expect(textoSemSentido('')).toBe(false)
    expect(textoSemSentido(null)).toBe(false)
  })
})

describe('caracteres', () => {
  it('endereço usa letras, números e a pontuação de endereço; emoji e símbolo não', () => {
    expect(temCaractereEstranho('Av. Brasil, 120 — Galpão 2 (fundos) nº 4/B')).toBe(false)
    expect(temCaractereEstranho('Rua 😀')).toBe(true)
    expect(temCaractereEstranho('Rua $$$')).toBe(true)
    expect(temCaractereEstranho('email@x')).toBe(true)
  })

  it('limparDigitacao tira o símbolo enquanto se digita', () => {
    expect(limparDigitacao('Rua* das @Palmeiras 😀')).toBe('Rua das Palmeiras ')
  })
})
