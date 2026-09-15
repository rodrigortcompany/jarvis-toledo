import { describe, it, expect } from 'vitest'
import { areaDaAcao, descreverMudanca, frase, linhaDeAuditoria, rotuloAcao } from './auditoria'

describe('rotuloAcao', () => {
  it('traduz a ação para linguagem de gente', () => {
    expect(rotuloAcao('pedido.criar')).toBe('criou o pedido')
    expect(rotuloAcao('op.transicao_status')).toBe('moveu a ordem de produção')
  })

  it('ação desconhecida mostra o código cru — feio, mas honesto', () => {
    expect(rotuloAcao('modulo.acao_nova')).toBe('modulo.acao_nova')
  })
})

describe('areaDaAcao', () => {
  it('classifica por prefixo', () => {
    expect(areaDaAcao('negocio.criar')).toBe('COMERCIAL')
    expect(areaDaAcao('crm.produto_add')).toBe('COMERCIAL')
    expect(areaDaAcao('op.transicao_status')).toBe('PRODUCAO')
    expect(areaDaAcao('gerar_pdf_producao')).toBe('PRODUCAO')
    expect(areaDaAcao('romaneio.status')).toBe('LOGISTICA')
    expect(areaDaAcao('estoque.movimentar')).toBe('ESTOQUE')
    expect(areaDaAcao('cliente.criar')).toBe('PEDIDOS')
  })

  it('pagamento é financeiro, mesmo com prefixo de pedido', () => {
    expect(areaDaAcao('pedido.marcar_pagamento')).toBe('FINANCEIRO')
    expect(areaDaAcao('pedido.registrar_pagamento')).toBe('FINANCEIRO')
  })

  it('desconhecida cai em OUTRO', () => {
    expect(areaDaAcao('zzz')).toBe('OUTRO')
  })
})

describe('descreverMudanca', () => {
  it('mostra só o que mudou, no formato antes → depois', () => {
    const r = descreverMudanca({ status: 'PENDENTE', numero: 10 }, { status: 'EM_PRODUCAO', numero: 10 })
    expect(r).toEqual(['status: PENDENTE → EM_PRODUCAO'])
  })

  it('registro de criação (sem antes) vira resumo, não diff', () => {
    const r = descreverMudanca(null, { numero: 10007, origem: 'MANUAL' })
    expect(r).toContain('número: 10007')
    expect(r.join(' ')).not.toContain('→')
  })

  it('humaniza o nome do campo', () => {
    const r = descreverMudanca({ status_pagamento: 'PENDENTE' }, { status_pagamento: 'PAGO' })
    expect(r[0]).toBe('pagamento: PENDENTE → PAGO')
  })

  it('booleano vira sim/não', () => {
    expect(descreverMudanca({ prioridade: false }, { prioridade: true })[0]).toBe('prioridade: não → sim')
  })

  it('nulo vira travessão em vez de "null"', () => {
    const r = descreverMudanca({ liberado_em: null }, { liberado_em: '2026-07-27T10:00:00Z' })
    expect(r[0]).toContain('— → 2026-07-27 10:00')
  })

  it('nada mudou = lista vazia', () => {
    expect(descreverMudanca({ a: 1 }, { a: 1 })).toEqual([])
  })

  it('texto muito longo é cortado, não estoura a tela', () => {
    const r = descreverMudanca({ obs: 'x' }, { obs: 'y'.repeat(200) })
    expect(r[0].length).toBeLessThan(90)
  })

  it('não quebra com antes/depois não-objeto', () => {
    expect(descreverMudanca(null, null)).toEqual([])
    expect(descreverMudanca('a', 'b')).toEqual([])
  })

  it('limita a quantidade de campos para não virar parede de texto', () => {
    const antes: Record<string, number> = {}
    const depois: Record<string, number> = {}
    for (let i = 0; i < 30; i++) {
      antes[`c${i}`] = i
      depois[`c${i}`] = i + 1
    }
    expect(descreverMudanca(antes, depois).length).toBeLessThanOrEqual(10)
  })
})

describe('frase', () => {
  it('monta "quem fez o quê"', () => {
    expect(frase({ usuarioNome: 'Celeste', acao: 'op.transicao_status' })).toBe('Celeste moveu a ordem de produção')
  })

  it('sem usuário é o Sistema — automação também tem autor', () => {
    expect(frase({ usuarioNome: null, acao: 'pedido.criar' })).toBe('Sistema criou o pedido')
    expect(frase({ usuarioNome: '  ', acao: 'pedido.criar' })).toBe('Sistema criou o pedido')
  })
})

describe('areaDaAcao — as ações que o log realmente grava (varredura 31/07)', () => {
  it('estoque grava MOVIMENTAR_ESTOQUE_* e APLICAR_CONSUMO_TEORICO, não "estoque."', () => {
    // Filtrar o log por Estoque não trazia NADA — nenhuma dessas casava.
    expect(areaDaAcao('MOVIMENTAR_ESTOQUE_ENTRADA')).toBe('ESTOQUE')
    expect(areaDaAcao('MOVIMENTAR_ESTOQUE_AJUSTE')).toBe('ESTOQUE')
    expect(areaDaAcao('APLICAR_CONSUMO_TEORICO')).toBe('ESTOQUE')
  })

  it('verbo solto só se classifica com a ENTIDADE junto', () => {
    expect(areaDaAcao('criar')).toBe('OUTRO')
    expect(areaDaAcao('criar', 'toledo_fin_titulos_pagar')).toBe('FINANCEIRO')
    expect(areaDaAcao('baixar', 'toledo_fin_titulos_pagar')).toBe('FINANCEIRO')
    expect(areaDaAcao('estornar_baixa', 'toledo_fin_titulos_pagar')).toBe('FINANCEIRO')
    expect(areaDaAcao('ajuste_caixa', 'toledo_fin_contas_bancarias')).toBe('FINANCEIRO')
  })

  it('veículo é logística', () => {
    expect(areaDaAcao('veiculo.salvar')).toBe('LOGISTICA')
  })

  it('as ações novas do pedido continuam em Pedidos', () => {
    expect(areaDaAcao('pedido.enviar_producao')).toBe('PEDIDOS')
    expect(areaDaAcao('pedido.importar_pdf')).toBe('PEDIDOS')
  })

  it('toda ação gravada tem rótulo em português (nada de nome cru pro dono)', () => {
    const gravadas = [
      'pedido.enviar_producao',
      'pedido.definir_preco_item',
      'pedido.importar_pdf',
      'negocio.vendido',
      'crm.atividade',
      'romaneio.criar',
      'romaneio.add_pedido',
      'veiculo.salvar',
      'MOVIMENTAR_ESTOQUE_ENTRADA',
      'APLICAR_CONSUMO_TEORICO',
      'estornar_baixa',
      'gerar_cobranca',
      'equipe.criar_pessoa',
      'cargo.criar',
    ]
    for (const a of gravadas) expect(rotuloAcao(a)).not.toBe(a)
  })
})

describe('linhaDeAuditoria', () => {
  const base = { usuario_id: 'u1', acao: 'config.condicoes_orcamento', entidade: 'toledo_config_orcamento' }

  // 🔴 A coluna `entidade_id` é uuid. Onze telas de configuração mandavam '1' ou
  // 'ELETROSTATICA', o insert falhava calado e nenhuma mudança de margem, pintura
  // ou condição do orçamento ficava no log (achado em 15/09/2026).
  it('id que não é uuid vira null — senão o banco recusa a linha inteira', () => {
    expect(linhaDeAuditoria({ ...base, entidade_id: '1', depois: { dias_validade: 3 } }).entidade_id).toBeNull()
    expect(linhaDeAuditoria({ ...base, entidade_id: 'ELETROSTATICA' }).entidade_id).toBeNull()
  })

  it('uuid passa intacto', () => {
    const id = '7a000000-0000-4000-8000-000000000001'
    expect(linhaDeAuditoria({ ...base, entidade_id: id }).entidade_id).toBe(id)
  })

  it('o resto da linha não muda', () => {
    expect(linhaDeAuditoria({ ...base, entidade_id: '1', antes: { a: 1 }, depois: { a: 2 } })).toEqual({
      ...base,
      entidade_id: null,
      antes: { a: 1 },
      depois: { a: 2 },
    })
    expect(linhaDeAuditoria(base)).toEqual({ ...base, entidade_id: null, antes: null, depois: null })
  })
})
