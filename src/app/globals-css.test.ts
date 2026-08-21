// O CSS GLOBAL NÃO PODE TER REGRA SOLTA FORA DE `@layer`.
//
// 🔴 O DEFEITO QUE ISTO TRANCA (18/08/2026, medido no navegador):
// `globals.css` tinha `* { border-color: cinza }` fora de qualquer camada. No
// cascade em camadas, o que está FORA vence tudo que está DENTRO — a camada
// decide antes da especificidade. Um `<div class="border border-verde">`
// computava `oklch(.928 .006 264.531)`, cinza.
//
// Eram 151 bordas coloridas mortas no sistema inteiro, incluindo as 46
// `border-red-300` que o UI kit reserva para perigo/erro. Nada dava erro, a
// classe existia no CSS compilado, e o diff não mostrava nada. Só
// `getComputedStyle` num navegador de verdade pegou.
//
// A regra continua valendo — só precisa morar em `@layer base`, onde o padrão
// vale para quem pede `border` e perde para quem pede cor.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const CSS = readFileSync(new URL('./globals.css', import.meta.url), 'utf8')

/** Remove blocos `@layer nome { ... }` — sobra o que está solto. */
function foraDeCamada(css: string): string {
  let fora = ''
  let i = 0
  while (i < css.length) {
    const m = css.slice(i).match(/@layer\s+[\w\s,]*\{/)
    if (!m || m.index === undefined) { fora += css.slice(i); break }
    fora += css.slice(i, i + m.index)
    let j = i + m.index + m[0].length
    let nivel = 1
    while (j < css.length && nivel > 0) {
      if (css[j] === '{') nivel++
      else if (css[j] === '}') nivel--
      j++
    }
    i = j
  }
  return fora
}

describe('globals.css', () => {
  it('🔴 nenhum seletor UNIVERSAL (`*`) solto fora de @layer', () => {
    // O `*` é o caso perigoso: casa com tudo e, fora de camada, ganha de todo
    // utilitário do Tailwind por mais específico que seja.
    const soltas = foraDeCamada(CSS)
      .split('}')
      .map((b) => b.split('{')[0].trim())
      .filter((sel) => /(^|,)\s*\*/.test(sel))
    expect(soltas, `seletor universal fora de camada: ${soltas.join(' | ')}`).toEqual([])
  })

  it('a regra de border-color padrão continua existindo (não é para APAGAR, é para acamar)', () => {
    // Sem ela, elemento com `border` e sem cor herda `currentColor` e a borda
    // sai da cor do TEXTO — pior que cinza.
    expect(CSS).toMatch(/border-color:\s*theme\(--color-gray-200/)
    expect(CSS).toMatch(/@layer\s+base\s*\{[\s\S]*border-color:\s*theme\(--color-gray-200/)
  })
})
