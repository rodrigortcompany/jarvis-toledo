import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { validarPrecoPraticado, precoDoItem } from './precificacao'
import { baseNaTabela } from './tabela-preco'

/**
 * A TRAVA DO PREÇO MÍNIMO NÃO PODE FICAR MUDA.
 *
 * REGRA (Rodrigo, 05/08/2026): "não pode em hipótese nenhuma estar errado nada
 * com VALOR ou PORCENTAGEM."
 *
 * 🔴 O QUE A AUDITORIA DE 05/08 ACHOU NO BANCO: os 4 itens gravados estavam com
 * `tipo_telha` NULL e, por consequência, `preco_piso` NULL. A cadeia:
 *
 *   1. o produto novo tem `matriz_tipo` mas `matriz_maquina` NULO (a máquina
 *      virou passo da cascata quando o Rodrigo pediu "1 cadastro de produto")
 *   2. o form só chamava `setTipoTelha` quando o cadastro tinha os DOIS → nunca
 *   3. o payload mandava o state cru, então gravava `tipo_telha: null`
 *   4. `precoDaMatriz` começa com `if (!p.tipo_telha || !p.maquina) return null`
 *   5. `preco_piso` gravou null
 *   6. `validarPrecoPraticado(x, null)` SEMPRE passa
 *   7. `pisosDoOrcamento` (que alimenta o pedido) devolvia mapa VAZIO
 *
 * Resultado: dava para vender abaixo do mínimo nas duas telas, sem nada acusar.
 * Nenhum teste pegava, porque cada peça estava certa sozinha.
 *
 * Este arquivo trava os dois lados: o comportamento (piso nulo não trava) e a
 * causa (as condições que produziram o piso nulo).
 */

describe('piso nulo não trava — por isso ele NÃO pode acontecer por acidente', () => {
  it('sem piso, qualquer preço passa', () => {
    // Não é bug: é o comportamento correto quando o produto realmente não tem
    // tabela (item livre). O bug é CHEGAR aqui com um produto que tem tabela.
    expect(validarPrecoPraticado(1, null).ok).toBe(true)
    expect(validarPrecoPraticado(0.01, null).ok).toBe(true)
  })

  it('com piso, o centavo abaixo é barrado', () => {
    const base = baseNaTabela({ preco_cheio_base: 43.4, preco_piso_base: 38.47 }, 'COM_NF')!
    const p = precoDoItem(base, 200)
    expect(validarPrecoPraticado(38.47, p.piso).ok).toBe(true)
    expect(validarPrecoPraticado(38.46, p.piso).ok).toBe(false)
  })

  it('a tolerância é de meio centavo, não mais — senão vira desconto escondido', () => {
    expect(validarPrecoPraticado(38.466, 38.47).ok).toBe(true)
    expect(validarPrecoPraticado(38.4, 38.47).ok).toBe(false)
  })
})

describe('as condições que apagavam o piso', () => {
  const raiz = join(__dirname, '..')
  const form = readFileSync(join(raiz, 'app/painel/crm/[id]/painel-negocio.tsx'), 'utf8')
  const actions = readFileSync(join(raiz, 'app/painel/crm/actions.ts'), 'utf8')

  it('o payload manda o tipo EFETIVO, nunca o state cru', () => {
    // `tipoTelha` só é preenchido no onChange; num remount fica vazio.
    expect(form).toContain('tipo_telha: tipoEfetivo || null')
    expect(form).not.toContain('tipo_telha: tipoTelha || null')
  })

  it('o payload manda a máquina EFETIVA', () => {
    expect(form).toContain('maquina: maquinaEfetiva || null')
  })

  it('o produto preenche o tipo mesmo sem máquina no cadastro', () => {
    // Todos os produtos ATIVOS hoje têm matriz_maquina NULO de propósito.
    // Exigir os dois fazia o ramo nunca executar.
    expect(form).not.toContain('if (item?.matrizTipo && item.matrizMaquina)')
    expect(form).toContain('if (item?.matrizTipo)')
  })

  it('a guarda do servidor reconhece produto de matriz só pelo TIPO', () => {
    // Exigindo as duas colunas, `produtoUsaMatriz` daria false para TODO produto
    // ativo — a guarda existiria e nunca dispararia.
    expect(actions).toContain("select('matriz_tipo')")
    expect(actions).not.toContain("data?.matriz_tipo && data?.matriz_maquina")
  })

  it('o servidor RECUSA item de matriz que não achou linha de preço', () => {
    // Sem isto, item quebrado entra sem piso e a trava fica muda para sempre.
    // ⚠️ Era `!tabSemTinta`. Virou `!tab` em 08/08/2026, quando o preço passou a
    // poder vir de DUAS origens (insumo ou planilha) e a variável deixou de ser
    // só a da matriz — a guarda tem que valer para as duas.
    expect(actions).toContain('exigeMatriz && !tab')
    expect(actions).toContain('exigeMatriz && (!payload.tipo_telha || !payload.maquina)')
  })
})
