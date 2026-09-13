// A ROTA DE DADOS DA PAREDE: 404 é revogação, 503 é falha passageira.
//
// 🔴 A TV recarrega a página no 404 (parede desligada ou código trocado) e
// mantém o dado no 503. Se erro de banco saísse como 404, uma oscilação do
// Supabase apagaria a parede da fábrica; se saísse com corpo, viraria
// diferença observável entre código real e código inventado.
//
// Mock só dos NOSSOS módulos de servidor (rate limit, resolução do código,
// pacote) — a regra testada é a da rota, não a do banco.

import { describe, it, expect, vi, beforeEach } from 'vitest'

const resolverCodigoTv = vi.fn()
vi.mock('@/app/painel/painel-tv/shared', () => ({
  podePassarTv: async () => true,
  resolverCodigoTv: (codigo: string) => resolverCodigoTv(codigo),
}))
vi.mock('@/app/api/tv/[codigo]/payload', () => ({
  montarDadosTv: async () => ({ empresa: 'Toledo Metais', lidoEm: '2026-09-13T14:00:00.000Z', segundosPorTela: 30, telas: [] }),
}))

import { GET } from '@/app/api/tv/[codigo]/route'

const chamar = () => GET(new Request('http://localhost/api/tv/ABC234'), { params: Promise.resolve({ codigo: 'ABC234' }) })

beforeEach(() => {
  resolverCodigoTv.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('GET /api/tv/[codigo]', () => {
  it('🔴 erro de banco ao resolver o código responde 503 SEM corpo — nunca o 404 que apaga a TV', async () => {
    resolverCodigoTv.mockRejectedValue(new Error('Painel TV: não consegui ler a configuração (timeout).'))
    const r = await chamar()
    expect(r.status).toBe(503)
    expect(await r.text()).toBe('')
  })

  it('código errado ou parede desligada continua o 404 sem corpo', async () => {
    resolverCodigoTv.mockResolvedValue(null)
    const r = await chamar()
    expect(r.status).toBe(404)
    expect(await r.text()).toBe('')
  })

  it('código certo devolve o pacote', async () => {
    resolverCodigoTv.mockResolvedValue({ codigo: 'ABC234', publico: true, paineis: ['PRODUCAO'], segundosPorTela: 30, atualizadoEm: null })
    const r = await chamar()
    expect(r.status).toBe(200)
    expect(await r.json()).toMatchObject({ empresa: 'Toledo Metais' })
  })
})
