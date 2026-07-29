import { describe, it, expect } from 'vitest'
import { TELAS_DA_FERRAMENTA, ferramentasPermitidas, podeUsarFerramenta, type QuemPergunta } from './luis-permissoes'
import { telasPadraoDoPapel } from '../app/painel/nav'

const NOMES_FERRAMENTAS = Object.keys(TELAS_DA_FERRAMENTA)

/**
 * REGRA (Rodrigo, 28/07/2026): "o Luisinho só pode funcionar na tela que o
 * funcionário tem acesso, ou ADM que é completão."
 * REFORÇADA (29/07): "o Luís de cada usuário deve ver e responder somente
 * coisas a que o usuário TENHA acesso."
 *
 * O Luís não pode virar atalho para ver o que a pessoa não veria navegando.
 * Estes testes são a rede de segurança disso.
 */

/** Pessoa sem cargo: telas = padrão do papel (o comportamento histórico). */
function comPapel(papel: string): QuemPergunta {
  return { papel, telas: telasPadraoDoPapel(papel) }
}

describe('escopo do Luís por TELA', () => {
  it('toda ferramenta declara pelo menos uma tela', () => {
    for (const nome of NOMES_FERRAMENTAS) {
      expect(TELAS_DA_FERRAMENTA[nome], `ferramenta "${nome}" sem tela declarada`).toBeDefined()
      expect(TELAS_DA_FERRAMENTA[nome].length, `ferramenta "${nome}" com lista vazia`).toBeGreaterThan(0)
    }
  })

  it('admin é completão — usa todas', () => {
    const admin = comPapel('admin')
    for (const nome of NOMES_FERRAMENTAS) expect(podeUsarFerramenta(admin, nome), nome).toBe(true)
    expect(ferramentasPermitidas(admin)).toHaveLength(NOMES_FERRAMENTAS.length)
  })

  it('o LOG e a EQUIPE são só do admin', () => {
    expect(podeUsarFerramenta(comPapel('admin'), 'buscar_log')).toBe(true)
    for (const papel of ['vendedor', 'pcp', 'producao', 'logistica', 'financeiro', 'motorista']) {
      expect(podeUsarFerramenta(comPapel(papel), 'buscar_log'), papel).toBe(false)
      expect(podeUsarFerramenta(comPapel(papel), 'equipe'), papel).toBe(false)
    }
  })

  it('motorista não tem ferramenta nenhuma', () => {
    expect(ferramentasPermitidas(comPapel('motorista'))).toEqual([])
  })

  it('produção não enxerga dinheiro: sem pedidos, sem funil, sem resumo', () => {
    const producao = comPapel('producao')
    expect(podeUsarFerramenta(producao, 'producao_ops')).toBe(true)
    expect(podeUsarFerramenta(producao, 'maquinas')).toBe(true)
    expect(podeUsarFerramenta(producao, 'buscar_pedidos')).toBe(false)
    expect(podeUsarFerramenta(producao, 'funil_crm')).toBe(false)
    // resumo_operacional traz valor em aberto — exige PCP *e* Relatórios.
    expect(podeUsarFerramenta(producao, 'resumo_operacional')).toBe(false)
  })

  it('resumo_operacional exige TODAS as telas, não qualquer uma', () => {
    const soPcp: QuemPergunta = { papel: 'pcp', telas: ['/painel/pcp'] }
    const soRelatorios: QuemPergunta = { papel: 'financeiro', telas: ['/painel/relatorios'] }
    expect(podeUsarFerramenta(soPcp, 'resumo_operacional')).toBe(false)
    expect(podeUsarFerramenta(soRelatorios, 'resumo_operacional')).toBe(false)
    expect(podeUsarFerramenta({ papel: 'pcp', telas: ['/painel/pcp', '/painel/relatorios'] }, 'resumo_operacional')).toBe(true)
  })

  it('logistica_cargas acompanha a tela de Romaneios — não vaza a rota pra vendedora', () => {
    expect(podeUsarFerramenta(comPapel('logistica'), 'logistica_cargas')).toBe(true)
    expect(podeUsarFerramenta(comPapel('pcp'), 'logistica_cargas')).toBe(true)
    expect(podeUsarFerramenta(comPapel('vendedor'), 'logistica_cargas')).toBe(false)
    expect(podeUsarFerramenta(comPapel('financeiro'), 'logistica_cargas')).toBe(false)
  })
})

describe('o Luís SEGUE o cargo — é o ponto da feature', () => {
  it('tela CONCEDIDA por cargo libera a ferramenta correspondente', () => {
    // Vendedora que o admin autorizou a ver Estoque MP.
    const vendedoraComEstoque: QuemPergunta = {
      papel: 'vendedor',
      telas: [...telasPadraoDoPapel('vendedor'), '/painel/estoque'],
    }
    expect(podeUsarFerramenta(comPapel('vendedor'), 'estoque_materiais')).toBe(false)
    expect(podeUsarFerramenta(vendedoraComEstoque, 'estoque_materiais')).toBe(true)
  })

  it('tela REMOVIDA pelo cargo tira a ferramenta, mesmo mantendo o papel', () => {
    // PCP que o admin restringiu: perdeu o Funil.
    const pcpSemCrm: QuemPergunta = {
      papel: 'pcp',
      telas: telasPadraoDoPapel('pcp').filter((t) => t !== '/painel/crm'),
    }
    expect(podeUsarFerramenta(comPapel('pcp'), 'funil_crm')).toBe(true)
    expect(podeUsarFerramenta(pcpSemCrm, 'funil_crm')).toBe(false)
    expect(podeUsarFerramenta(pcpSemCrm, 'preparar_orcamento')).toBe(false)
  })

  it('pessoa sem nenhuma tela não usa nada', () => {
    expect(ferramentasPermitidas({ papel: 'vendedor', telas: [] })).toEqual([])
  })

  it('fail-closed: ferramenta desconhecida é negada até pro papel mais alto que não seja admin', () => {
    expect(podeUsarFerramenta(comPapel('pcp'), 'ferramenta_que_nao_existe')).toBe(false)
  })
})

describe('paridade com a nav — as telas declaradas existem de verdade', () => {
  it('toda tela exigida por uma ferramenta está no catálogo do menu', () => {
    const catalogo = new Set(telasPadraoDoPapel('admin'))
    for (const [nome, telas] of Object.entries(TELAS_DA_FERRAMENTA)) {
      for (const t of telas) {
        expect(catalogo.has(t), `ferramenta "${nome}" aponta pra tela inexistente "${t}"`).toBe(true)
      }
    }
  })
})
