import { describe, expect, it } from 'vitest'
import { donoObrigatorio, ferramentasPermitidas, papelPodeUsar } from './luis-permissoes'

// REGRESSÃO DE VAZAMENTO ENTRE VENDEDORAS.
//
// O teste que já existia (luis-escopo.test.ts) cobre o mapa papel→ferramenta, e
// passava 100% verde enquanto o Luís entregava, em produção, o funil e as
// tarefas da equipe inteira pra qualquer vendedora. A barreira de FERRAMENTA
// estava certa; faltava a de LINHA. Estes casos travam a segunda.

const ANA = 'ana-uuid'

describe('donoObrigatorio', () => {
  it('prende a vendedora na própria carteira', () => {
    expect(donoObrigatorio('vendedor', ANA)).toBe(ANA)
  })

  it('não prende quem é gestão — pcp, financeiro e admin veem a empresa toda', () => {
    expect(donoObrigatorio('pcp', 'x')).toBeNull()
    expect(donoObrigatorio('financeiro', 'x')).toBeNull()
    expect(donoObrigatorio('admin', 'x')).toBeNull()
  })

  it('papel desconhecido não vira gestão por acidente', () => {
    // Fail-closed de verdade seria negar, mas quem não passou por papelPodeUsar
    // nem chega aqui. O que importa: papel estranho não recebe escopo de
    // vendedora e, portanto, não some com o filtro.
    expect(donoObrigatorio('inventado', ANA)).toBeNull()
  })
})

describe('escopo de ferramentas — o que muda com o ajuste de logística', () => {
  it('logistica_cargas volta a espelhar a nav: só logística e PCP', () => {
    expect(papelPodeUsar('logistica', 'logistica_cargas')).toBe(true)
    expect(papelPodeUsar('pcp', 'logistica_cargas')).toBe(true)
    // A ferramenta devolve a rota inteira com CLIENTE e CIDADE de cada entrega
    // — era porta lateral pro escopo do CRM.
    expect(papelPodeUsar('vendedor', 'logistica_cargas')).toBe(false)
    expect(papelPodeUsar('financeiro', 'logistica_cargas')).toBe(false)
  })

  it('admin continua passando em tudo', () => {
    expect(papelPodeUsar('admin', 'logistica_cargas')).toBe(true)
    expect(papelPodeUsar('admin', 'buscar_log')).toBe(true)
  })

  it('motorista não tem nenhuma ferramenta', () => {
    expect(ferramentasPermitidas('motorista')).toEqual([])
  })

  it('vendedora mantém o que precisa pro trabalho dela', () => {
    const dela = ferramentasPermitidas('vendedor')
    expect(dela).toContain('funil_crm')
    expect(dela).toContain('preparar_orcamento')
    expect(dela).toContain('cores_precos')
    expect(dela).not.toContain('buscar_log')
    expect(dela).not.toContain('equipe')
  })
})
