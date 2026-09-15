// O ORÇAMENTO IMPRESSO — as duas versões (Rodrigo, 14/09/2026).
//
// Cada teste é uma frase que o cliente leria errada se a regra quebrasse: a
// parcela que não bate com o fechamento, o "desconto" que não existe, a prova
// social com número inventado.

import { describe, it, expect, afterEach } from 'vitest'
import { render, cleanup, within } from '@testing-library/react'
import { opcoesDePagamento, condicaoCartao } from '@/domain/taxa-cartao'
import { resumoDeDesconto } from '@/domain/desconto-orcamento'
import { BlocoPagamento, EntradaESaldo } from './bloco-pagamento'
import { FolhaApresentacao, type DadosDaApresentacao } from './folha-apresentacao'
import { FolhaOrcamento, type DadosDaFolha } from './folha-orcamento'

afterEach(cleanup)

const texto = (el: HTMLElement) => (el.textContent ?? '').replace(/ /g, ' ')

function opcoes(v: Parameters<typeof opcoesDePagamento>[0]) {
  const o = opcoesDePagamento(v)
  if (!o) throw new Error('opções nulas')
  return o
}

describe('🔴 condições de pagamento — entrada, cartão e PIX em todo orçamento', () => {
  it('10.000 com 30%: entrada, saldo, TODAS as parcelas de 3x a 12x e o PIX sem juros', () => {
    const entrada = texto(render(<EntradaESaldo opcoes={opcoes({ total: 10_000, aceitaCartao: true })} />).container)
    expect(entrada).toMatch(/Entrada de 30% · PIX\s*R\$ 3\.000,00/)
    expect(entrada).toMatch(/Saldo\s*R\$ 7\.000,00/)
    cleanup()
    const { container } = render(<BlocoPagamento opcoes={opcoes({ total: 10_000, aceitaCartao: true })} parcelasCombinadas={null} />)
    const t = texto(container)
    expect(t).toMatch(/os juros incidem só sobre o saldo; a entrada é paga em PIX/)
    const cartoes = container.querySelectorAll<HTMLElement>('[data-parcelas]')
    // Rodrigo, 14/09/2026: "é importante ter todas as parcelas pro lead escolher".
    expect([...cartoes].map((c) => c.dataset.parcelas)).toEqual(['3', '4', '5', '6', '7', '8', '9', '10', '11', '12'])
    // Em tabela: vezes, parcela e total no cartão — a coluna de juros saiu
    // (Rodrigo, 14/09/2026: "tira essa barra dos JUROS: melhor").
    expect(t).toMatch(/VezesParcelaTotal no cartão/)
    expect(container.querySelector('table')!.textContent).not.toMatch(/Juros|\d%/)
    const linha = (el: HTMLElement) => [...el.querySelectorAll('td')].map((td) => texto(td))
    expect(linha(cartoes[0])).toEqual(['3x', 'R$ 2.452,33', 'R$ 10.357,00'])
    expect(linha(cartoes[2])).toEqual(['5x', 'R$ 1.519,00', 'R$ 10.595,00'])
    expect(linha(cartoes[7])).toEqual(['10x', 'R$ 819,00', 'R$ 11.190,00'])
    expect(linha(cartoes[9])).toEqual(['12x', 'R$ 702,33', 'R$ 11.428,00'])
    // Duas colunas de cinco: 3x–7x e 8x–12x, cada uma lida de cima para baixo.
    const tabelas = container.querySelectorAll('table')
    expect(tabelas).toHaveLength(2)
    expect([...tabelas[0].querySelectorAll<HTMLElement>('[data-parcelas]')].map((c) => c.dataset.parcelas)).toEqual(['3', '4', '5', '6', '7'])
    expect(t).toMatch(/À VISTA NO PIX/)
    expect(t).toMatch(/Saldo sem juros de cartão · total da compra R\$ 10\.000,00/)
    expect(t).toMatch(/R\$ 7\.000,00\s*até R\$ 1\.428,00 a menos que no cartão/)
  })

  it('🔴 a parcela do papel é a MESMA do fechamento da venda — até o centavo', () => {
    const { container } = render(<BlocoPagamento opcoes={opcoes({ total: 13_377.84, entradaPct: 20, aceitaCartao: true })} parcelasCombinadas={null} />)
    for (const p of [3, 6, 9, 12]) {
      const c = condicaoCartao({ total: 13_377.84, parcelas: p, entradaPct: 20 })!
      const reais = `R$ ${c.valorParcela.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      expect(texto(container.querySelector<HTMLElement>(`[data-parcelas="${p}"]`)!)).toContain(reais)
    }
  })

  it('🔴 não anuncia "desconto" — o preço é o mesmo, o PIX só evita o juro', () => {
    const { container } = render(<BlocoPagamento opcoes={opcoes({ total: 10_000, aceitaCartao: true })} parcelasCombinadas={null} />)
    expect(texto(container)).not.toMatch(/desconto/i)
  })

  it('a condição combinada com o cliente aparece destacada — e só ela', () => {
    const { container } = render(<BlocoPagamento opcoes={opcoes({ total: 10_000, aceitaCartao: true })} parcelasCombinadas={6} />)
    const destacadas = container.querySelectorAll<HTMLElement>('[data-combinada="sim"]')
    expect(destacadas).toHaveLength(1)
    expect(destacadas[0].dataset.parcelas).toBe('6')
    expect(within(destacadas[0]).getByText('COMBINADA')).toBeTruthy()
  })

  it('🔴 quando a tabela não aceita cartão: só entrada, saldo e PIX', () => {
    const { container } = render(<BlocoPagamento opcoes={opcoes({ total: 10_000, aceitaCartao: false })} parcelasCombinadas={null} />)
    expect(container.querySelectorAll('[data-parcelas]')).toHaveLength(0)
    expect(texto(container)).not.toMatch(/cartão de crédito|juros de/i)
    expect(texto(container)).toMatch(/À VISTA NO PIX/)
    expect(texto(container)).not.toMatch(/a menos que no cartão/)
  })

  it('🔴 venda fechada: o papel repete a condição fechada e não oferece o PIX como alternativa', () => {
    const o = opcoes({ total: 10_000, aceitaCartao: true })
    const soA6x = { ...o, cartao: o.cartao.filter((c) => c.parcelas === 6), economiaNoPix: null }
    const { container } = render(<BlocoPagamento opcoes={soA6x} parcelasCombinadas={6} fechada />)
    const t = texto(container)
    expect(t).toMatch(/Condição de pagamento fechada/)
    expect(t).not.toMatch(/Condições de pagamento/)
    expect([...container.querySelectorAll<HTMLElement>('[data-parcelas]')].map((c) => c.dataset.parcelas)).toEqual(['6'])
    expect(t).not.toMatch(/À VISTA NO PIX/)
    expect(t).not.toMatch(/a menos que no cartão/)
  })

  it('entrada zero diz "Sem entrada" — não "Entrada de 0% · R$ 0,00"', () => {
    const t = texto(render(<EntradaESaldo opcoes={opcoes({ total: 10_000, entradaPct: 0, aceitaCartao: true })} />).container)
    expect(t).toMatch(/Sem entrada/)
    expect(t).not.toMatch(/Entrada de 0%/)
  })

  it('entrada de 100%: saldo quitado, sem cartão e sem caixa de PIX vazia', () => {
    expect(texto(render(<EntradaESaldo opcoes={opcoes({ total: 10_000, entradaPct: 100, aceitaCartao: true })} />).container)).toMatch(
      /Saldo · quitado na entrada/,
    )
    cleanup()
    const { container } = render(<BlocoPagamento opcoes={opcoes({ total: 10_000, entradaPct: 100, aceitaCartao: true })} parcelasCombinadas={null} />)
    expect(texto(container)).not.toMatch(/À VISTA NO PIX/)
    expect(container.querySelectorAll('[data-parcelas]')).toHaveLength(0)
  })
})

const APRESENTACAO: DadosDaApresentacao = {
  clienteNome: 'Construtora Exemplo',
  numeroDoc: 'ORC-10021',
  ehPedido: false,
  emitidaEm: '14/09/2026',
  validaAte: '29/09/2026',
  atendimento: 'Kaique',
  hojeISO: '2026-09-14',
}

describe('🔴 a apresentação da Toledo — prova social sem número inventado', () => {
  it('capa com o cliente, o documento, a validade e o atendimento', () => {
    const { container } = render(<FolhaApresentacao d={APRESENTACAO} />)
    const t = texto(container)
    expect(t).toMatch(/PROPOSTA COMERCIAL/)
    expect(t).toMatch(/Construtora Exemplo/)
    expect(t).toMatch(/ORÇAMENTOORC-10021/)
    expect(t).toMatch(/14\/09\/2026 · válida até 29\/09\/2026/)
    expect(t).toMatch(/ATENDIMENTOKaique/)
  })

  it('os três números da prova social — os que o Rodrigo passou', () => {
    const t = texto(render(<FolhaApresentacao d={APRESENTACAO} />).container)
    expect(t).toMatch(/16 anos\s*no mercado · desde 2010/)
    expect(t).toMatch(/\+5 milhões\s*de m² de telhas fabricados/)
    expect(t).toMatch(/4,8\s*\+180 avaliações no Google/)
    expect(t).toMatch(/Proposta preparada pela Toledo Metais para\s*Construtora Exemplo/)
    // "no mercado" é o que o site afirma ("atua desde 2010"); "fabricando telhas" ia além da fonte.
    expect(t).toMatch(/16 ANOS NO MERCADO/)
  })

  it('🔴 os anos saem da data do documento — em 2027 não diz 16', () => {
    const t = texto(render(<FolhaApresentacao d={{ ...APRESENTACAO, hojeISO: '2027-03-01' }} />).container)
    expect(t).toMatch(/17 anos/)
    expect(t).not.toMatch(/16 anos/)
  })

  it('🔴 os três depoimentos, sem nome da equipe no papel', () => {
    const { container } = render(<FolhaApresentacao d={APRESENTACAO} />)
    const cartoes = [...container.querySelectorAll('figure')].map((f) => texto(f))
    expect(cartoes).toHaveLength(3)
    expect(cartoes[0]).toMatch(/Ivan Antonio de Queiróz · Google$/)
    expect(cartoes[1]).toMatch(/Welling Tom$/)
    expect(cartoes[2]).toMatch(/Paulo Sérgio Rodrigues · Google$/)
    const t = texto(container)
    expect(t).not.toMatch(/Creuza|Creusa|Cido/)
    // O tempo relativo do Google envelhece no papel.
    expect(t).not.toMatch(/8 meses|1 ano/)
  })

  it('pedido liberado não é proposta: diz PEDIDO e não tem validade', () => {
    const t = texto(render(<FolhaApresentacao d={{ ...APRESENTACAO, ehPedido: true, numeroDoc: 'PED-10021', validaAte: null }} />).container)
    expect(t).toMatch(/PEDIDO/)
    expect(t).not.toMatch(/PROPOSTA COMERCIAL/)
    expect(t).not.toMatch(/válida até/)
  })

  it('é uma folha só, marcada para quebrar a página antes do orçamento', () => {
    const { container } = render(<FolhaApresentacao d={APRESENTACAO} />)
    expect(container.querySelector('.orc-apresentacao')).not.toBeNull()
  })
})

function folha(parcial: Partial<DadosDaFolha>): DadosDaFolha {
  return {
    ehPedido: false,
    numeroDoc: 'ORC-10021',
    emitidaEm: '14/09/2026',
    validaAte: '29/09/2026',
    cliente: { nome: 'Construtora Exemplo', detalhe: '(19) 99999-0000' },
    atendimento: 'Kaique',
    produtos: [],
    perfis: [],
    metrosTotal: 0,
    resumo: resumoDeDesconto([]),
    opcoes: null,
    parcelasCombinadas: null,
    condicoes: [{ rotulo: 'Frete', texto: 'A combinar conforme o local de entrega.' }],
    validadeDias: 15,
    observacoes: [],
    ...parcial,
  }
}

describe('a folha do orçamento — a mesma na versão simples e na segunda página da completa', () => {
  it('com opções de cartão, o total vira "TOTAL À VISTA", e a entrada, o saldo e as condições de pagamento aparecem', () => {
    const t = texto(render(<FolhaOrcamento d={folha({ opcoes: opcoes({ total: 10_000, aceitaCartao: true }) })} />).container)
    expect(t).toMatch(/TOTAL À VISTA/)
    expect(t).toMatch(/Entrada de 30% · PIX\s*R\$ 3\.000,00/)
    expect(t).toMatch(/Condições de pagamento/)
  })

  it('sem cartão entre as opções, o total é só "TOTAL"', () => {
    const t = texto(render(<FolhaOrcamento d={folha({ opcoes: opcoes({ total: 10_000, aceitaCartao: false }) })} />).container)
    expect(t).toMatch(/TOTAL(?! À VISTA)/)
    expect(t).not.toMatch(/TOTAL À VISTA/)
  })

  it('🔴 a folha inteira fica dentro do bloco que encolhe para caber no A4', () => {
    const { container } = render(<FolhaOrcamento d={folha({ opcoes: opcoes({ total: 10_000, aceitaCartao: true }) })} />)
    const encaixe = container.querySelector('.orc-folha > [data-encaixe]')
    expect(encaixe).not.toBeNull()
    // O rodapé também: se ficasse fora, era ele que ia sozinho para a terceira folha.
    expect(encaixe!.textContent).toMatch(/não é documento fiscal/)
    expect(encaixe!.textContent).toMatch(/Condições de pagamento/)
  })

  it('dois perfis saem lado a lado, não um embaixo do outro', () => {
    const perfil = (maquina: string) => ({
      maquina,
      nome: `Perfil ${maquina}`,
      norma: 'NBR 14513',
      larguraUtilMm: 980,
      alturaCotadaMm: 40,
    })
    const { container } = render(
      <FolhaOrcamento
        d={folha({
          perfis: [
            { perfil: perfil('TM 40/980') as never, imagemSrc: '/perfis/tm40-980.png' },
            { perfil: perfil('TM 25/1020') as never, imagemSrc: '/perfis/tm25-1020.png' },
          ],
        })}
      />,
    )
    const blocos = container.querySelectorAll<HTMLElement>('[data-perfil]')
    expect(blocos).toHaveLength(2)
    expect(blocos[0].parentElement!.style.gridTemplateColumns).toBe('1fr 1fr')
    for (const img of container.querySelectorAll<HTMLImageElement>('[data-perfil] img')) expect(img.style.maxHeight).toBe('26mm')
  })

  it('orçamento sem itens não inventa condição de pagamento de R$ 0', () => {
    const t = texto(render(<FolhaOrcamento d={folha({ opcoes: null })} />).container)
    expect(t).toMatch(/Nenhum produto anexado/)
    expect(t).not.toMatch(/Condições de pagamento/)
  })
})
