import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * ORÇAMENTO TEM UMA TELA SÓ — a do lead, onde a cascata de preço mora.
 *
 * 🔴 "as telas de ORÇAMENTOS e do LEAD estão diferentes, falei 10x pra ser
 * iguais" (Rodrigo, 05/08/2026 — e não foi a primeira vez; em 04/08 já tinha
 * sido "QUE PORRA, arruma isso").
 *
 * O que existia: DOIS jeitos de montar orçamento.
 *   · pelo funil → tela do negócio, com cascata (tipo → máquina → EPS → cores →
 *     pintura), tabela com papel/sem papel, faixa de metragem, mínimo, desconto
 *   · por "+ Novo orçamento" → formulário antigo, com cor superior/inferior,
 *     isolante, filme plástico e o preço digitado solto
 *
 * ⚠️ NÃO É SÓ INCONSISTÊNCIA VISUAL. A segunda tela não passava pela matriz de
 * preço: dava para gravar um orçamento por um valor que a cascata jamais
 * deixaria — sem faixa de metragem, sem mínimo, sem o check de nota. Era um
 * furo na precificação inteira, com cara de "outro layout".
 *
 * Este teste existe porque a regra já foi quebrada mais de uma vez, e um
 * comentário no arquivo não é lido por quem cria uma rota nova.
 */

const APP = join(__dirname, '..', 'app')

/** Rotas que já foram (ou parecem) "criar orçamento por fora". */
const ROTAS_DE_CRIACAO = ['painel/orcamentos/novo/page.tsx', 'painel/pedidos/novo/page.tsx']

describe('criar orçamento cai sempre no funil', () => {
  for (const rota of ROTAS_DE_CRIACAO) {
    it(`/${rota.replace('/page.tsx', '')} manda para o funil quando não é confirmação de venda`, () => {
      const src = readFileSync(join(APP, rota), 'utf8')

      // Tem que redirecionar…
      expect(src).toMatch(/redirect\(/)
      // …para o funil, com o cadastro já aberto.
      expect(src).toContain('/painel/crm?novo=1')

      // ⚠️ E o redirect precisa ser CONDICIONADO a não haver `?negocio=`: com
      // negócio a tela é outra coisa (a confirmação da venda, duplo check antes
      // do PCP). Redirecionar sempre quebraria o fluxo de fechar a venda.
      expect(src).toMatch(/if\s*\(\s*!\s*sp\.negocio\s*\)/)
    })
  }

  it('o botão "+ Novo orçamento" não abre formulário próprio', () => {
    const lista = readFileSync(join(APP, 'painel/pedidos/lista.tsx'), 'utf8')
    const trecho = lista.slice(Math.max(0, lista.indexOf('Novo orçamento') - 400), lista.indexOf('Novo orçamento'))
    // Ele aponta para /painel/orcamentos/novo, que por sua vez redireciona ao
    // funil (coberto acima). O que não pode é apontar para outra tela de form.
    expect(trecho).toContain('/painel/orcamentos/novo')
  })

  it('a tela do negócio é a MESMA nos dois lugares — reusada, não copiada', () => {
    // O detalhe do pedido monta `PainelNegocio`, o mesmo componente do CRM.
    // Duas cópias divergem no primeiro ajuste que alguém fizer só de um lado.
    const detalhe = readFileSync(join(APP, 'painel/pedidos/[id]/detalhe.tsx'), 'utf8')
    expect(detalhe).toContain("from '@/app/painel/crm/[id]/painel-negocio'")
  })
})
