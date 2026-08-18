import { describe, expect, it } from 'vitest'
import { telaDaRota } from '@/app/painel/nav'

/**
 * 🔴 AS ROTAS DE IMPRESSO TAMBÉM PASSAM PELO GATE DE TELAS.
 *
 * Auditoria de segurança de 17/08/2026, a pedido do Rodrigo ("não pode vazar
 * NADA"). Quatro rotas vivem FORA de `/painel` porque são folhas de impressão,
 * sem a moldura do painel — e por isso escapavam de `telaDaRota`, que só
 * reconhecia o que está em `TODAS_AS_TELAS`.
 *
 * O efeito: revogar `/painel/pedidos` de alguém pelo cargo NÃO o impedia de
 * abrir `/pdf-producao/<id>` ou `/pedido-valores/<id>`. A checagem de dono
 * continuava valendo (não era vazamento entre carteiras), mas a concessão por
 * tela — que é como o admin restringe acesso — tinha um contorno silencioso.
 *
 * ⚠️ Cada impresso herda a tela do seu ASSUNTO, não a mais permissiva. O PDF de
 * produção herda `/painel/pedidos` porque é o pedido impresso; quem perdeu
 * pedidos perde o impresso dele junto.
 */
describe('impresso fora do painel herda a tela do assunto', () => {
  it.each([
    ['/orcamento/abc-123', '/painel/orcamentos'],
    ['/pedido-valores/abc-123', '/painel/pedidos'],
    ['/pdf-producao/abc-123', '/painel/pedidos'],
    ['/romaneio-entrega/abc-123', '/painel/logistica/romaneios'],
  ])('%s → %s', (rota, tela) => {
    expect(telaDaRota(rota)).toBe(tela)
  })

  it('as rotas do painel continuam resolvendo como antes', () => {
    expect(telaDaRota('/painel/pedidos')).toBe('/painel/pedidos')
    expect(telaDaRota('/painel/pedidos/abc')).toBe('/painel/pedidos')
    // Mais específico ganha do mais curto — regra que já existia.
    expect(telaDaRota('/painel/orcamentos/importar')).toBe('/painel/orcamentos/importar')
  })

  it('rota desconhecida continua sem tela', () => {
    expect(telaDaRota('/rota-que-nao-existe')).toBeNull()
  })
})
