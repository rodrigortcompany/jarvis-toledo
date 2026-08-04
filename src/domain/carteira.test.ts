import { describe, it, expect } from 'vitest'
import { escopoCarteira, podeVerDocumento } from './carteira'

const VERA = { papel: 'vendedor', user_id: 'u-vera' }
const JU = { papel: 'vendedor', user_id: 'u-ju' }
const KAIQUE = { papel: 'admin', user_id: 'u-kaique' }
const FABI = { papel: 'financeiro', user_id: 'u-fabi' }
const PAULO = { papel: 'pcp', user_id: 'u-paulo' }

describe('escopoCarteira — quem tem a leitura recortada', () => {
  it('vendedora é recortada nela mesma', () => {
    expect(escopoCarteira(VERA)).toBe('u-vera')
  })

  it('gestão enxerga a carteira inteira', () => {
    expect(escopoCarteira(KAIQUE)).toBeNull()
    expect(escopoCarteira(FABI)).toBeNull()
    expect(escopoCarteira(PAULO)).toBeNull()
  })
})

describe('podeVerDocumento — uma vendedora não vê nada da outra', () => {
  it('vê o próprio documento', () => {
    expect(podeVerDocumento(VERA, { vendedor_id: 'u-vera' })).toBe(true)
  })

  it('NÃO vê o documento da colega', () => {
    // O buraco que isto fecha: bastava trocar o id na URL para ler a venda da
    // outra — cliente, telefone, valor e desconto.
    expect(podeVerDocumento(VERA, { vendedor_id: 'u-ju' })).toBe(false)
    expect(podeVerDocumento(JU, { vendedor_id: 'u-vera' })).toBe(false)
  })

  it('documento SEM vendedor não é de vendedora nenhuma (fail-closed)', () => {
    // "Sem dono é de todas" transformaria todo pedido importado do ERP sem
    // vendedor num vazamento silencioso.
    expect(podeVerDocumento(VERA, { vendedor_id: null })).toBe(false)
    expect(podeVerDocumento(VERA, {})).toBe(false)
  })

  it('gestão vê tudo, inclusive o órfão que ninguém atribuiu', () => {
    for (const quem of [KAIQUE, FABI, PAULO]) {
      expect(podeVerDocumento(quem, { vendedor_id: 'u-vera' })).toBe(true)
      expect(podeVerDocumento(quem, { vendedor_id: null })).toBe(true)
    }
  })
})
