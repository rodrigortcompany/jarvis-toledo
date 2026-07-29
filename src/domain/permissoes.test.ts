import { describe, expect, it } from 'vitest'
import { normalizarTelas, origemDaPermissao, podeVerTela, telasPermitidas, type FontesDePermissao } from './permissoes'

const TODAS = ['/painel', '/painel/crm', '/painel/pedidos', '/painel/estoque', '/painel/financeiro', '/painel/log']

function fontes(p: Partial<FontesDePermissao> = {}): FontesDePermissao {
  return { papel: 'vendedor', telasUsuario: null, telasCargo: null, padraoDoPapel: ['/painel', '/painel/crm'], ...p }
}

describe('precedência: usuário > cargo > padrão do papel', () => {
  it('sem cargo e sem override, vale o padrão do papel — ninguém perde acesso no deploy', () => {
    const f = fontes()
    expect(origemDaPermissao(f)).toBe('papel')
    expect(telasPermitidas(f, TODAS)).toEqual(['/painel', '/painel/crm'])
  })

  it('cargo substitui o padrão do papel', () => {
    const f = fontes({ telasCargo: ['/painel', '/painel/pedidos'] })
    expect(origemDaPermissao(f)).toBe('cargo')
    expect(telasPermitidas(f, TODAS)).toEqual(['/painel', '/painel/pedidos'])
    expect(podeVerTela(f, '/painel/crm', TODAS)).toBe(false)
  })

  it('override do usuário vence o cargo — inclusive TIRANDO tela que o cargo dava', () => {
    const f = fontes({ telasCargo: ['/painel', '/painel/pedidos'], telasUsuario: ['/painel'] })
    expect(origemDaPermissao(f)).toBe('usuario')
    expect(podeVerTela(f, '/painel/pedidos', TODAS)).toBe(false)
  })

  it('override também CONCEDE tela que o papel não teria', () => {
    const f = fontes({ telasUsuario: ['/painel', '/painel/estoque'] })
    expect(podeVerTela(f, '/painel/estoque', TODAS)).toBe(true)
  })
})

describe('admin', () => {
  it('enxerga tudo, mesmo com cargo restrito — senão dá pra se trancar do lado de fora', () => {
    const f = fontes({ papel: 'admin', telasCargo: [], telasUsuario: [] })
    expect(origemDaPermissao(f)).toBe('admin')
    expect(telasPermitidas(f, TODAS)).toEqual(TODAS)
    expect(podeVerTela(f, '/painel/log', TODAS)).toBe(true)
  })
})

describe('lista vazia ≠ lista ausente', () => {
  it('cargo com NENHUMA tela marcada não vira acesso total', () => {
    const f = fontes({ telasCargo: [] })
    expect(origemDaPermissao(f)).toBe('cargo')
    expect(telasPermitidas(f, TODAS)).toEqual([])
    expect(podeVerTela(f, '/painel', TODAS)).toBe(false)
  })

  it('null cai pra próxima fonte; [] é respeitado', () => {
    expect(origemDaPermissao(fontes({ telasUsuario: null, telasCargo: [] }))).toBe('cargo')
    expect(origemDaPermissao(fontes({ telasUsuario: [], telasCargo: ['/painel'] }))).toBe('usuario')
  })
})

describe('fail-closed', () => {
  it('tela fora da lista é negada', () => {
    expect(podeVerTela(fontes(), '/painel/financeiro', TODAS)).toBe(false)
  })

  it('tela inexistente no catálogo é negada mesmo se alguém a gravou no cargo', () => {
    const f = fontes({ telasCargo: ['/painel/inventada'] })
    expect(podeVerTela(f, '/painel/inventada', TODAS)).toBe(true) // sem normalizar, passa…
    // …por isso o que vem do banco passa SEMPRE por normalizarTelas antes:
    const limpo = normalizarTelas(['/painel/inventada'], TODAS)
    expect(podeVerTela(fontes({ telasCargo: limpo }), '/painel/inventada', TODAS)).toBe(false)
  })
})

describe('normalizarTelas', () => {
  it('descarta chave que não existe mais no catálogo (tela renomeada)', () => {
    expect(normalizarTelas(['/painel', '/painel/tela-morta'], TODAS)).toEqual(['/painel'])
  })

  it('preserva a ordem do catálogo e remove duplicata', () => {
    expect(normalizarTelas(['/painel/pedidos', '/painel', '/painel/pedidos'], TODAS)).toEqual(['/painel', '/painel/pedidos'])
  })

  it('null/undefined = não configurado', () => {
    expect(normalizarTelas(null, TODAS)).toBeNull()
    expect(normalizarTelas(undefined, TODAS)).toBeNull()
  })

  it('lixo no jsonb vira não-configurado, não vira acesso', () => {
    expect(normalizarTelas('tudo', TODAS)).toBeNull()
    expect(normalizarTelas({ a: 1 }, TODAS)).toBeNull()
    expect(normalizarTelas([1, true, null], TODAS)).toEqual([])
  })

  it('array vazio continua sendo array vazio (configurado pra nada)', () => {
    expect(normalizarTelas([], TODAS)).toEqual([])
  })
})
