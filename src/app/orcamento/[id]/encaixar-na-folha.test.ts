// A REDE DE SEGURANÇA DO A4 — o orçamento completo sai em 2 folhas (Rodrigo,
// 14/09/2026: "ta ficando 3 paginas ... precisava ficar em 2 páginas!").

import { describe, it, expect } from 'vitest'
import { ZOOM_MINIMO, zoomParaCaber } from './encaixar-na-folha'

describe('zoomParaCaber', () => {
  it('conteúdo que já cabe fica em 100% — nada de encolher à toa', () => {
    expect(zoomParaCaber(1000, 1000)).toBe(1)
    expect(zoomParaCaber(800, 1000)).toBe(1)
  })

  it('🔴 passou um pouco: encolhe o necessário para caber, arredondando para BAIXO', () => {
    const z = zoomParaCaber(1073, 1017)
    expect(z).toBeLessThan(1)
    expect(1073 * z).toBeLessThanOrEqual(1017)
  })

  it('🔴 nunca abaixo de 85% — orçamento grande de verdade vai para a folha seguinte, não vira letra miúda', () => {
    expect(ZOOM_MINIMO).toBe(0.85)
    expect(zoomParaCaber(2000, 1000)).toBe(0.85)
  })

  it('medida zerada (jsdom, elemento escondido) não aplica zoom', () => {
    expect(zoomParaCaber(0, 1000)).toBe(1)
    expect(zoomParaCaber(Number.NaN, 1000)).toBe(1)
    expect(zoomParaCaber(1200, 0)).toBe(1)
  })
})
