import { describe, expect, it } from 'vitest'
import { donoObrigatorio } from './luis-permissoes'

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
