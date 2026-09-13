// O CAMINHO PÚBLICO DA PAREDE DIFERENCIA "NÃO" DE "NÃO CONSEGUI PERGUNTAR".
//
// 🔴 POR QUE EXISTE (revisão final, 13/09/2026): `resolverCodigoTv` devolvia
// `null` também quando o BANCO falhava. Quem chama lê `null` como "código
// errado ou parede desligada" — e com o polling agora recarregando a TV no 404,
// uma oscilação do banco apagaria a parede da fábrica como se o Kaique tivesse
// desligado. Erro de banco tem que LANÇAR: a rota vira 503 (a TV mantém o dado)
// e a página cai no `error.tsx` (tenta de novo sozinha).
//
// Fica na suíte de TELA porque `shared.ts` é server-only (o stub mora no
// vitest.tela.config.ts). A leitura é INJETADA — nada de mock do Supabase.

import { describe, it, expect } from 'vitest'
import { resolverCodigoTv } from '@/app/painel/painel-tv/shared'

const LINHA = { codigo: 'ABC234', publico: true, paineis: ['PRODUCAO'], segundos_por_tela: 30, atualizado_em: null }

describe('resolverCodigoTv', () => {
  it('🔴 erro do banco LANÇA — nunca vira o mesmo null de código errado', async () => {
    await expect(
      resolverCodigoTv('ABC234', async () => ({ data: null, error: { message: 'canceling statement due to statement timeout' } })),
    ).rejects.toThrow(/Painel TV/)
  })

  it('código torto, inexistente e parede desligada continuam o MESMO null', async () => {
    let leu = false
    const naoDeviaLer = async () => {
      leu = true
      return { data: LINHA, error: null }
    }
    expect(await resolverCodigoTv('abc234', naoDeviaLer)).toBeNull()
    expect(leu).toBe(false) // código torto nem chega a perguntar ao banco

    expect(await resolverCodigoTv('ABC234', async () => ({ data: null, error: null }))).toBeNull()
    expect(await resolverCodigoTv('ABC234', async () => ({ data: { ...LINHA, publico: false }, error: null }))).toBeNull()
  })

  it('código certo e parede ligada devolvem a configuração validada', async () => {
    const config = await resolverCodigoTv('ABC234', async () => ({ data: LINHA, error: null }))
    expect(config).toMatchObject({ codigo: 'ABC234', publico: true, paineis: ['PRODUCAO'], segundosPorTela: 30 })
  })
})
