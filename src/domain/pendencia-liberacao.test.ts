import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { situacaoLiberacao, estiloSelo, seloDocumento, aguardandoLiberacao } from './crm'

/**
 * "PENDENTE DE LIBERAÇÃO" SÓ VALE PARA VENDA FECHADA.
 *
 * 🔴 REGRA (Rodrigo, 05/08/2026): "por que tá pendente de liberação? Sendo que
 * a liberação só deve ocorrer quando tiver na etapa GANHO."
 *
 * A consulta do aviso era `.is('liberado_em', null)` — e orçamento, por
 * definição, tem `liberado_em` nulo. Todo orçamento do funil virava um aviso de
 * pendência, inclusive o recém-criado.
 *
 * ⚠️ O dano não é cosmético: com 2 mil orçamentos por mês seriam 2 mil avisos.
 * Quem olha a pilha para de olhar, e a venda que está DE FATO travada no
 * financeiro some no meio. Aviso que grita sempre não avisa nada.
 */

describe('pendência de liberação exige etapa GANHO', () => {
  it('orçamento em negociação NÃO está pendente de liberação', () => {
    for (const etapa of ['LEAD', 'PROSPECTANDO', 'ORCAMENTO', 'NEGOCIACAO'] as const) {
      expect(situacaoLiberacao({ etapa, temPedido: true, liberadoEm: null })).toBe('N_A')
    }
  })

  it('só VENDIDO sem liberação é AGUARDANDO', () => {
    expect(situacaoLiberacao({ etapa: 'VENDIDO', temPedido: true, liberadoEm: null })).toBe('AGUARDANDO')
  })

  it('VENDIDO já liberado virou pedido, não pendência', () => {
    expect(situacaoLiberacao({ etapa: 'VENDIDO', temPedido: true, liberadoEm: '2026-08-04T10:00:00Z' })).toBe('LIBERADO')
  })

  it('o SELO do card conta a mesma história do aviso', () => {
    // As duas telas não podem discordar: o card diz "Orçamento" e o canto da
    // tela dizia "pendente de liberação" para o MESMO documento.
    expect(estiloSelo(seloDocumento({ etapa: 'ORCAMENTO', numero: 10002, liberadoEm: null }))?.pulsa).toBe(false)
    expect(estiloSelo(seloDocumento({ etapa: 'VENDIDO', numero: 10001, liberadoEm: null }))?.pulsa).toBe(true)
  })

  it('a CONSULTA do aviso filtra por etapa VENDIDO, não só por liberado_em', () => {
    const src = readFileSync(join(__dirname, '..', 'app/painel/avisos.tsx'), 'utf8')
    const bloco = src.slice(src.indexOf('async function pendentesDeLiberacao'), src.indexOf('async function pedidosSaindoComSaldo'))
    expect(bloco).toContain("eq('etapa', 'VENDIDO')")
    // E continua exigindo que ainda não tenha sido liberado.
    expect(bloco).toContain("is('liberado_em', null)")
  })
})

describe('a lista de quem aguarda liberação', () => {
  /**
   * 🔴 A regra existia como TEXTO NESTE ARQUIVO e a consulta do cockpit era
   * montada inline, sem passar por ela. Resultado em 13/08/2026: o cockpit
   * anunciava "5 orçamentos aguardando sua liberação" e só UM tinha sido ganho
   * — inclusive um de R$ 5,76 milhões que ninguém fechou.
   *
   * Regra que não é código vale onde alguém lembrou.
   */
  it('só entra quem foi GANHO e ainda não foi liberado', () => {
    const r = aguardandoLiberacao([
      { pedido_id: 'p1', etapa: 'VENDIDO', liberado_em: null },
      { pedido_id: 'p2', etapa: 'ORCAMENTO', liberado_em: null },
      { pedido_id: 'p3', etapa: 'NEGOCIACAO', liberado_em: null },
      { pedido_id: 'p4', etapa: 'VENDIDO', liberado_em: '2026-08-04T18:50:00Z' },
    ])
    expect(r).toEqual(['p1'])
  })

  it('lista vazia não quebra', () => {
    expect(aguardandoLiberacao([])).toEqual([])
  })

  /** Perdido não aguarda nada — a venda não aconteceu. */
  it('perdido fica de fora', () => {
    expect(aguardandoLiberacao([{ pedido_id: 'p1', etapa: 'PERDIDO', liberado_em: null }])).toEqual([])
  })

  /**
   * ⚠️ A guarda de `avisos.tsx` (acima neste arquivo) existe desde 05/08 e não
   * cobria o cockpit — que é exatamente por onde o bug voltou. Toda tela que
   * monta a fila passa a ser conferida aqui.
   */
  it('o COCKPIT usa a regra de domínio, não uma consulta própria', () => {
    const src = readFileSync(join(__dirname, '..', 'app/painel/financeiro/page.tsx'), 'utf8')
    // Recorta pelos marcadores; se algum sumir, a guarda acusa em vez de passar vazia.
    const ini = src.indexOf('Fila de liberação')
    const fim = src.indexOf('Semáforo')
    expect(ini, 'o bloco "Fila de liberação" sumiu do cockpit').toBeGreaterThan(-1)
    expect(fim).toBeGreaterThan(ini)
    const bloco = src.slice(ini, fim)
    // As duas metades da regra, DENTRO do bloco: só negócio ganho, e a decisão é do domínio.
    expect(bloco).toContain("eq('etapa', 'VENDIDO')")
    expect(bloco).toContain('aguardandoLiberacao(')
  })
})
