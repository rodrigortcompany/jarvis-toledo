import { describe, it, expect } from 'vitest'
import { ESCOPO_FERRAMENTAS, ferramentasPermitidas, papelPodeUsar } from './luis-permissoes'

const NOMES_FERRAMENTAS = Object.keys(ESCOPO_FERRAMENTAS)

/**
 * REGRA (Rodrigo, 28/07/2026): "o Luisinho só pode funcionar na tela que o
 * funcionário tem acesso, ou ADM que é completão."
 *
 * O Luís não pode virar atalho para ver o que a pessoa não veria navegando.
 * Estes testes são a rede de segurança disso.
 */

describe('escopo do Luís por papel', () => {
  it('toda ferramenta declara explicitamente quem pode usar', () => {
    for (const nome of NOMES_FERRAMENTAS) {
      expect(ESCOPO_FERRAMENTAS[nome], `ferramenta "${nome}" sem escopo declarado`).toBeDefined()
      expect(ESCOPO_FERRAMENTAS[nome].length, `ferramenta "${nome}" com escopo vazio`).toBeGreaterThan(0)
    }
  })

  it('admin é completão — usa todas', () => {
    for (const nome of NOMES_FERRAMENTAS) {
      expect(papelPodeUsar('admin', nome), nome).toBe(true)
    }
    expect(ferramentasPermitidas('admin')).toHaveLength(NOMES_FERRAMENTAS.length)
  })

  it('o LOG é só do admin — auditoria mostra o que cada pessoa fez', () => {
    expect(papelPodeUsar('admin', 'buscar_log')).toBe(true)
    for (const papel of ['vendedor', 'pcp', 'producao', 'logistica', 'motorista', 'financeiro']) {
      expect(papelPodeUsar(papel, 'buscar_log'), `${papel} não pode ler o log`).toBe(false)
    }
  })

  it('a EQUIPE é só do admin', () => {
    for (const papel of ['vendedor', 'pcp', 'producao', 'logistica', 'financeiro']) {
      expect(papelPodeUsar(papel, 'equipe'), papel).toBe(false)
    }
  })

  it('produção vê o chão de fábrica, não o comercial nem o dinheiro', () => {
    expect(papelPodeUsar('producao', 'producao_ops')).toBe(true)
    expect(papelPodeUsar('producao', 'maquinas')).toBe(true)
    expect(papelPodeUsar('producao', 'funil_crm')).toBe(false)
    expect(papelPodeUsar('producao', 'buscar_pedidos')).toBe(false)
    expect(papelPodeUsar('producao', 'estoque_materiais')).toBe(false)
  })

  it('vendedor vê comercial e pedidos, não vê máquina nem estoque', () => {
    expect(papelPodeUsar('vendedor', 'funil_crm')).toBe(true)
    expect(papelPodeUsar('vendedor', 'buscar_pedidos')).toBe(true)
    expect(papelPodeUsar('vendedor', 'catalogo_produtos')).toBe(true)
    expect(papelPodeUsar('vendedor', 'maquinas')).toBe(false)
    expect(papelPodeUsar('vendedor', 'estoque_materiais')).toBe(false)
    expect(papelPodeUsar('vendedor', 'producao_ops')).toBe(false)
  })

  it('motorista não tem ferramenta nenhuma — não é papel de consulta', () => {
    expect(ferramentasPermitidas('motorista')).toHaveLength(0)
  })

  it('papel desconhecido não ganha acesso por descuido', () => {
    expect(ferramentasPermitidas('chutei_um_papel')).toHaveLength(0)
    expect(papelPodeUsar('chutei_um_papel', 'buscar_pedidos')).toBe(false)
  })

  it('ferramenta inexistente é negada, não explode', () => {
    expect(papelPodeUsar('admin', 'ferramenta_que_nao_existe')).toBe(false)
  })

  it('a lista entregue ao modelo é exatamente a lista permitida', () => {
    for (const papel of ['vendedor', 'pcp', 'producao', 'logistica', 'financeiro', 'admin']) {
      const nomes = ferramentasPermitidas(papel)
      for (const n of nomes) expect(papelPodeUsar(papel, n), `${papel} recebeu ${n} sem poder`).toBe(true)
      for (const n of NOMES_FERRAMENTAS) {
        if (!papelPodeUsar(papel, n)) expect(nomes, `${papel} recebeu ${n} indevidamente`).not.toContain(n)
      }
    }
  })
})
