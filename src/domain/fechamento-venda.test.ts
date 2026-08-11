import { describe, it, expect } from 'vitest'
import { validarFechamento, podeAprovarFechamento, situacaoDoFechamento } from '@/domain/fechamento-venda'

describe('o que a vendedora precisa informar para marcar GANHO', () => {
  /**
   * Regra do Rodrigo (11/08/2026): "quando mover para a parte de Ganho vai pedir
   * qual é a forma de pagamento, quanto que é o valor de entrada".
   */
  it('forma de pagamento é obrigatória', () => {
    const r = validarFechamento({ forma_pagamento: '', entrada_valor: 0, valor_total: 10_000 })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.motivo).toContain('forma de pagamento')
  })

  it('com forma de pagamento e sem entrada, fecha', () => {
    // Entrada zero é resposta válida: tem venda que não tem entrada.
    expect(validarFechamento({ forma_pagamento: 'PIX', entrada_valor: 0, valor_total: 10_000 }).ok).toBe(true)
  })

  /**
   * ⚠️ ENTRADA MAIOR QUE O TOTAL é digitação, não negócio. Aceitar gravaria um
   * saldo negativo a receber, e o financeiro cobraria o cliente de um valor que
   * ele já pagou a mais.
   */
  it('entrada não pode passar do total da venda', () => {
    const r = validarFechamento({ forma_pagamento: 'PIX', entrada_valor: 15_000, valor_total: 10_000 })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.motivo).toContain('maior que o total')
  })

  it('entrada igual ao total é venda à vista, e vale', () => {
    expect(validarFechamento({ forma_pagamento: 'PIX', entrada_valor: 10_000, valor_total: 10_000 }).ok).toBe(true)
  })

  it('entrada negativa não existe', () => {
    expect(validarFechamento({ forma_pagamento: 'PIX', entrada_valor: -1, valor_total: 10_000 }).ok).toBe(false)
  })

  /** Sem documento não há total contra o que conferir a entrada. */
  it('venda sem orçamento não pode ser fechada', () => {
    const r = validarFechamento({ forma_pagamento: 'PIX', entrada_valor: 0, valor_total: null })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.motivo).toContain('orçamento')
  })
})

describe('quem aprova o fechamento', () => {
  /**
   * 🔴 APROVAÇÃO É POR PERMISSÃO, NUNCA POR NOME DE PESSOA.
   *
   * O Rodrigo citou "Kaique ou Jefferson ou o financeiro" (11/08/2026). O
   * Jefferson não existe como usuário ainda — e amarrar código a nome de gente
   * significa mexer em código toda vez que alguém entra, sai ou troca de função.
   * Quem aprova é quem TEM a permissão; cadastrar o Jefferson e marcar a flag
   * resolve sem deploy.
   *
   * Reusa a mesma regra da aprovação de desconto, que já existia — duas regras
   * de "quem manda" divergiriam no primeiro dia em que alguém mudasse uma.
   */
  it('admin sempre aprova', () => {
    expect(podeAprovarFechamento({ papel: 'admin', aprova_desconto: false })).toBe(true)
  })

  it('quem tem a flag aprova, qualquer que seja o papel', () => {
    expect(podeAprovarFechamento({ papel: 'financeiro', aprova_desconto: true })).toBe(true)
    expect(podeAprovarFechamento({ papel: 'pcp', aprova_desconto: true })).toBe(true)
  })

  it('vendedora não aprova a própria venda', () => {
    expect(podeAprovarFechamento({ papel: 'vendedor', aprova_desconto: false })).toBe(false)
  })

  /** Flag ausente não vira permissão por omissão. */
  it('sem a flag e sem ser admin, não aprova', () => {
    expect(podeAprovarFechamento({ papel: 'financeiro' })).toBe(false)
  })
})

describe('em que pé está o fechamento — a cor do card', () => {
  /**
   * A régua que o Rodrigo descreveu: "vai ficar em amarelo, vai passar pela
   * aprovação, após aprovado sai do amarelo e entra para o PCP".
   */
  it('venda ainda não ganha não tem fechamento a mostrar', () => {
    expect(situacaoDoFechamento({ etapa: 'ORCAMENTO', fechadoEm: null, liberadoEm: null })).toBe('N_A')
  })

  it('ganha e aguardando aprovação = AMARELO', () => {
    expect(situacaoDoFechamento({ etapa: 'VENDIDO', fechadoEm: '2026-08-11T10:00:00Z', liberadoEm: null })).toBe('AGUARDANDO')
  })

  it('aprovada e liberada = foi para a produção', () => {
    expect(
      situacaoDoFechamento({ etapa: 'VENDIDO', fechadoEm: '2026-08-11T10:00:00Z', liberadoEm: '2026-08-11T12:00:00Z' }),
    ).toBe('LIBERADO')
  })

  /**
   * ⚠️ Ganha sem registro de fechamento é venda que veio de antes desta regra,
   * ou que entrou por outro caminho (importação do ERP). Ela não pode aparecer
   * como "aguardando aprovação" — ninguém pediu aprovação nenhuma —, mas
   * também não é liberada. Fica identificada como pendente de registro.
   */
  it('ganha sem fechamento registrado é caso à parte, não amarelo', () => {
    expect(situacaoDoFechamento({ etapa: 'VENDIDO', fechadoEm: null, liberadoEm: null })).toBe('SEM_REGISTRO')
  })
})
