import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/data', () => ({ db: () => ({ from: () => ({ insert: async () => ({}) }) }) }))
vi.mock('@/lib/luis/tools', () => ({ ferramentasDoEscopo: () => [], executarFerramenta: async () => ({}) }))

import { historicoParaAnthropic } from '@/lib/luis/agente'

describe('historicoParaAnthropic', () => {
  it('descarta saudação do assistente no começo e texto vazio', () => {
    const r = historicoParaAnthropic([
      { role: 'assistant', content: 'Oi, sou o Luizinho' },
      { role: 'user', content: '  ' },
      { role: 'user', content: 'quanto EPS?' },
    ])
    expect(r).toEqual([{ role: 'user', content: 'quanto EPS?' }])
  })
  it('junta mensagens seguidas do mesmo papel', () => {
    const r = historicoParaAnthropic([
      { role: 'user', content: 'a' },
      { role: 'user', content: 'b' },
      { role: 'assistant', content: 'c' },
    ])
    expect(r).toEqual([
      { role: 'user', content: 'a\n\nb' },
      { role: 'assistant', content: 'c' },
    ])
  })
})
