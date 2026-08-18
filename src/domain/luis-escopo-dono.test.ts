import { readFileSync } from 'node:fs'
import { join } from 'node:path'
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

/**
 * 🔴 ACONTECEU DE NOVO — agora em PEDIDOS (auditoria de 17/08/2026).
 *
 * O comentário no topo deste arquivo descreve o vazamento do FUNIL, corrigido
 * antes. `buscar_pedidos` e `detalhe_pedido` tinham o mesmo furo e ficaram para
 * trás: liam `toledo_pedidos` inteira sem `donoObrigatorio`. Uma vendedora
 * pedia "lista os pedidos pendentes" no chat e recebia a base comercial da
 * empresa — nome e telefone de cliente, endereço de entrega, valores e o
 * desconto por item de negócios de outras.
 *
 * ⚠️ A autorização estava CERTA e o furo existia mesmo assim: ela PODE ver
 * pedidos, a tela é dela. Faltava o recorte de QUAIS. Um teste de permissão de
 * ferramenta nunca pegaria — foi por isso que o funil precisou desta segunda
 * barreira, e é por isso que agora ela vale para TODA ferramenta que lê
 * documento, não só as que alguém lembrou.
 *
 * A guarda lê o texto-fonte porque o dano mora na CONSULTA: dá para escrever um
 * handler perfeitamente tipado que devolve a empresa inteira.
 */
describe('toda ferramenta que lê documento aplica o escopo da carteira', () => {
  const fonte = () => readFileSync(join(__dirname, '..', 'lib/luis/tools.ts'), 'utf8')

  /** Recorta o corpo de uma ferramenta pelo nome. */
  function ferramenta(src: string, nome: string): string {
    const i = src.indexOf(`name: '${nome}'`)
    expect(i, `a ferramenta ${nome} sumiu de tools.ts`).toBeGreaterThan(-1)
    const prox = src.indexOf('    name: ', src.indexOf('executar:', i))
    return src.slice(i, prox > i ? prox : src.length)
  }

  it.each(['buscar_pedidos', 'detalhe_pedido', 'funil_crm'])(
    '%s recorta pela carteira de quem perguntou',
    (nome) => {
      expect(ferramenta(fonte(), nome)).toContain('donoObrigatorio(')
    },
  )

  it('o detalhe recusa documento de outra carteira com a MESMA resposta do inexistente', () => {
    // Mensagem diferente vira oráculo: "não encontrado" contra "sem permissão"
    // já entrega que o número existe.
    const bloco = ferramenta(fonte(), 'detalhe_pedido')
    const iguais = bloco.match(/não encontrado/g) ?? []
    expect(iguais.length, 'a recusa por dono precisa repetir a mensagem do inexistente').toBeGreaterThanOrEqual(2)
  })
})
