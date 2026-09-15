// O ORÇAMENTO IMPRESSO — as duas versões (Rodrigo, 14/09/2026).
//
// Cada teste é uma frase que o cliente leria errada se a regra quebrasse: a
// parcela que não bate com o fechamento, o "desconto" que não existe, a prova
// social com número inventado.

import { describe, it, expect, afterEach } from 'vitest'
import { render, cleanup, within } from '@testing-library/react'
import { opcoesDePagamento, condicaoCartao } from '@/domain/taxa-cartao'
import { BlocoPagamento } from './bloco-pagamento'
import { FolhaApresentacao, type DadosDaApresentacao } from './folha-apresentacao'
import { FolhaOrcamento, type DadosDaFolha } from './folha-orcamento'

afterEach(cleanup)

const texto = (el: HTMLElement) => (el.textContent ?? '').replace(/ /g, ' ')

/** As linhas de entrada e saldo, cada uma como o cliente lê. */
const linhas = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('[data-resumo] [data-linha]')].map(texto)

function opcoes(v: Parameters<typeof opcoesDePagamento>[0]) {
  const o = opcoesDePagamento(v)
  if (!o) throw new Error('opções nulas')
  return o
}

describe('🔴 condições de pagamento — entrada, cartão e PIX em todo orçamento', () => {
  it('10.000 com 30%: "entrada + saldo no cartão", TODAS as parcelas de 3x a 12x e a condição especial à vista', () => {
    const { container } = render(<BlocoPagamento opcoes={opcoes({ total: 10_000, aceitaCartao: true })} parcelasCombinadas={null} />)
    const t = texto(container)
    // Rodrigo, 15/09/2026: "Deixar somente a Entrada xxx 30% + saldo" e "esse saldo deve
    // ficar escrito: Saldo em até 12x: xxxxxxx. E abaixo as parcelas todas".
    expect(linhas(container)).toEqual(['Entrada de 30% no PIX: R$ 3.000,00', 'Saldo em até 12x:'])
    // Rodrigo, 15/09/2026 (depois): "Tirar esse valor TOTAL do restante saldo" — com a tabela embaixo, só o rótulo.
    // A tabela vem DEPOIS da linha do saldo.
    const saldo = container.querySelector('[data-linha="saldo"]')!
    expect(saldo.compareDocumentPosition(container.querySelector('[data-parcelas]')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const cartoes = container.querySelectorAll<HTMLElement>('[data-parcelas]')
    // Rodrigo, 14/09/2026: "é importante ter todas as parcelas pro lead escolher".
    expect([...cartoes].map((c) => c.dataset.parcelas)).toEqual(['3', '4', '5', '6', '7', '8', '9', '10', '11', '12'])
    // Em tabela: só vezes e parcela — juros e total no cartão saíram
    // (Rodrigo, 14/09: "tira essa barra dos JUROS"; 15/09: "tira esse total").
    expect(t).toMatch(/VezesParcela/)
    for (const tabela of container.querySelectorAll('table')) expect(tabela.textContent).not.toMatch(/Juros|Total|\d%/)
    const linha = (el: HTMLElement) => [...el.querySelectorAll('td')].map((td) => texto(td))
    expect(linha(cartoes[0])).toEqual(['3x', 'R$ 2.452,33'])
    expect(linha(cartoes[2])).toEqual(['5x', 'R$ 1.519,00'])
    expect(linha(cartoes[7])).toEqual(['10x', 'R$ 819,00'])
    expect(linha(cartoes[9])).toEqual(['12x', 'R$ 702,33'])
    const tabelas = container.querySelectorAll('table')
    expect(tabelas).toHaveLength(2)
    expect([...tabelas[0].querySelectorAll<HTMLElement>('[data-parcelas]')].map((c) => c.dataset.parcelas)).toEqual(['3', '4', '5', '6', '7'])
    // Rodrigo, 15/09/2026: "condição especial por pagamento à vista (valor total no pix, e tbm o valor pix do saldo)".
    const especial = texto(container.querySelector<HTMLElement>('[data-condicao-especial]')!)
    expect(especial).toMatch(/CONDIÇÃO ESPECIAL À VISTA NO PIX · sem juros de cartão/)
    expect(especial).toMatch(/Valor total no PIXR\$ 10\.000,00/)
    expect(especial).toMatch(/Saldo no PIX, depois da entradaR\$ 7\.000,00/)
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

  it('🔴 quando a tabela não aceita cartão: entrada + saldo e a condição à vista, sem falar em cartão', () => {
    const { container } = render(<BlocoPagamento opcoes={opcoes({ total: 10_000, aceitaCartao: false })} parcelasCombinadas={null} />)
    expect(container.querySelectorAll('[data-parcelas]')).toHaveLength(0)
    expect(texto(container)).not.toMatch(/cartão/i)
    expect(linhas(container)).toEqual(['Entrada de 30% no PIX: R$ 3.000,00', 'Saldo: R$ 7.000,00'])
    expect(texto(container)).toMatch(/Valor total no PIXR\$ 10\.000,00/)
  })

  it('🔴 venda fechada: repete a condição fechada e não oferece alternativa à vista', () => {
    const o = opcoes({ total: 10_000, aceitaCartao: true })
    const soA6x = { ...o, cartao: o.cartao.filter((c) => c.parcelas === 6), economiaNoPix: null }
    const { container } = render(<BlocoPagamento opcoes={soA6x} parcelasCombinadas={6} fechada />)
    const t = texto(container)
    expect(t).toMatch(/Condição de pagamento fechada/)
    expect(t).not.toMatch(/Condições de pagamento/)
    expect(linhas(container)).toEqual(['Entrada de 30% no PIX: R$ 3.000,00', 'Saldo em 6x:'])
    expect([...container.querySelectorAll<HTMLElement>('[data-parcelas]')].map((c) => c.dataset.parcelas)).toEqual(['6'])
    expect(container.querySelector('[data-condicao-especial]')).toBeNull()
  })

  it('entrada zero diz "Sem entrada" — não "Entrada de 0% · R$ 0,00"', () => {
    const { container } = render(<BlocoPagamento opcoes={opcoes({ total: 10_000, entradaPct: 0, aceitaCartao: true })} parcelasCombinadas={null} />)
    expect(linhas(container)).toEqual(['Sem entrada', 'Saldo em até 12x:'])
    expect(texto(container)).not.toMatch(/Entrada de 0%/)
    // Sem entrada, "saldo no PIX" seria o mesmo número do total: sai só o total.
    expect(texto(container)).not.toMatch(/Saldo no PIX/)
  })

  it('entrada de 100%: pagamento integral na entrada, sem tabela de cartão', () => {
    const { container } = render(<BlocoPagamento opcoes={opcoes({ total: 10_000, entradaPct: 100, aceitaCartao: true })} parcelasCombinadas={null} />)
    expect(linhas(container)).toEqual(['Pagamento integral na entrada: R$ 10.000,00'])
    expect(texto(container)).not.toMatch(/Saldo em/)
    expect(container.querySelectorAll('[data-parcelas]')).toHaveLength(0)
    expect(texto(container)).not.toMatch(/Saldo no PIX/)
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
    opcoes: null,
    parcelasCombinadas: null,
    condicoes: [{ rotulo: 'Frete', texto: 'A combinar conforme o local de entrega.' }],
    validadeDias: 15,
    observacoes: [],
    ...parcial,
  }
}

describe('a folha do orçamento — a mesma na versão simples e na segunda página da completa', () => {
  it('🔴 sem R$/m, sem total por item e sem o TOTAL grande — o dinheiro aparece só nas condições de pagamento', () => {
    // Rodrigo, 15/09/2026: "remover essas colunas" (R$/M e TOTAL) e "tirar esse TOTAL grande tbm".
    const item = {
      id: 'i1',
      produtoNome: 'Telha Termo',
      maquina: 'TM 40/980',
      descricao: null,
      quantidade_m: 28,
      preco_metro: 141.92,
      subtotal: 3973.76,
      medidas: [],
      acabamento: null,
      eletrostatica_superior: null,
      eletrostatica_inferior: null,
    }
    const { container } = render(
      <FolhaOrcamento d={folha({ produtos: [item as never], metrosTotal: 28, opcoes: opcoes({ total: 3973.76, aceitaCartao: true }) })} />,
    )
    const itens = container.querySelector<HTMLElement>('table.orc-tab')!
    expect([...itens.querySelectorAll('th')].map((th) => th.textContent)).toEqual(['Produto', 'Quantidade'])
    expect(texto(itens)).not.toMatch(/R\$/)
    expect(texto(itens)).toMatch(/Metragem total28,00 m/)
    const t = texto(container)
    expect(t).not.toMatch(/TOTAL À VISTA|R\$ 141,92/)
    expect(t).not.toMatch(/^TOTAL$|\bTOTAL\b(?! NO)/m)
    expect(linhas(container)).toEqual(['Entrada de 30% no PIX: R$ 1.192,13', 'Saldo em até 12x:'])
    expect(t).toMatch(/Valor total no PIXR\$ 3\.973,76/)
    // O rodapé não fala mais de "valores por metro linear", que o papel não mostra.
    expect(t).not.toMatch(/por metro linear/)
  })

  it('🔴 parafuso e cumieira saem em peças e ficam fora da metragem (15/09/2026)', () => {
    const base = { descricao: null, medidas: [], acabamento: null, eletrostatica_superior: null, eletrostatica_inferior: null }
    const produtos = [
      { ...base, id: 't', produtoNome: 'Telha Simples', maquina: 'TM25/1020', quantidade_m: 30.5, unidade: 'M', preco_metro: 50, subtotal: 1525 },
      { ...base, id: 'p', produtoNome: 'PARAFUSO AUTOBROCANTE COSTURA (14X7/8) CBÇ SEXT', maquina: null, quantidade_m: 500, unidade: 'UN', preco_metro: 0.43, subtotal: 215 },
      { ...base, id: 'c', produtoNome: 'Cumieira', maquina: 'TM25/1020', quantidade_m: 12, unidade: 'UN', preco_metro: 50, subtotal: 600, eletrostatica_superior: 'Branco', eletrostatica_inferior: 'Branco' },
    ]
    const { container } = render(<FolhaOrcamento d={folha({ produtos: produtos as never, metrosTotal: 30.5 })} />)
    const linhasDaTabela = [...container.querySelectorAll<HTMLElement>('table.orc-tab tbody tr')].map((tr) => texto(tr.lastElementChild as HTMLElement))
    expect(linhasDaTabela).toEqual(['30,50 m', '500 un', '12 un'])
    expect(texto(container.querySelector<HTMLElement>('table.orc-tab')!)).toMatch(/Metragem total30,50 m/)
  })

  it('orçamento só de peças não mostra "Metragem total 0,00 m"', () => {
    const peca = { id: 'p', produtoNome: 'Parafuso', maquina: null, descricao: null, medidas: [], acabamento: null, eletrostatica_superior: null, eletrostatica_inferior: null, quantidade_m: 100, unidade: 'UN', preco_metro: 1, subtotal: 100 }
    const t = texto(render(<FolhaOrcamento d={folha({ produtos: [peca as never], metrosTotal: 0 })} />).container)
    expect(t).not.toMatch(/Metragem total/)
    expect(t).toMatch(/100 un/)
  })

  it('🔴 venda fechada imprime o ACORDO: valor total, pagamento combinado e entrega — sem o cardápio de parcelas', () => {
    // Rodrigo, 15/09/2026: "No pedido, precisa estar como ficou acordado o pagamento,
    // endereço completo da entrega (com referência), e valor total, meios de pagamentos".
    const acordo = {
      total: 13_377.84,
      pagamento: ['Entrada: R$ 4.013,35 no PIX', 'Saldo: R$ 9.364,49 no cartão em 6x de R$ 1.719,94'],
      entrega: ['Rua das Palmeiras, 120 — Galpão 2', 'Centro · Itapira/SP · CEP 13970-000', 'Referência: Portão azul'],
    }
    const { container } = render(
      <FolhaOrcamento d={folha({ ehPedido: true, validaAte: null, acordo, opcoes: opcoes({ total: 13_377.84, aceitaCartao: true }) })} />,
    )
    expect(texto(container.querySelector<HTMLElement>('[data-total]')!)).toBe('R$ 13.377,84')
    const pagamento = texto(container.querySelector<HTMLElement>('[data-pagamento]')!)
    expect(pagamento).toMatch(/Pagamento acordadoEntrada: R\$ 4\.013,35 no PIXSaldo: R\$ 9\.364,49 no cartão em 6x de R\$ 1\.719,94/)
    const entrega = texto(container.querySelector<HTMLElement>('[data-entrega]')!)
    expect(entrega).toMatch(/Rua das Palmeiras, 120 — Galpão 2/)
    expect(entrega).toMatch(/Referência: Portão azul/)
    // Fechada não oferece alternativas: some a tabela de parcelas e a condição à vista.
    expect(container.querySelector('[data-parcelas]')).toBeNull()
    expect(container.querySelector('[data-condicao-especial]')).toBeNull()
  })

  it('retirada na fábrica sai como tal, sem endereço', () => {
    const acordo = { total: 5_000, pagamento: ['Pagamento integral: R$ 5.000,00 no PIX'], entrega: ['Cliente retira na fábrica'] }
    const t = texto(render(<FolhaOrcamento d={folha({ acordo })} />).container)
    expect(t).toMatch(/EntregaCliente retira na fábrica/)
  })

  it('as observações saem quando preenchidas, uma por linha', () => {
    const t = texto(render(<FolhaOrcamento d={folha({ observacoes: ['Entrega pela manhã.', 'Cliente retira as calhas.'] })} />).container)
    expect(t).toMatch(/ObservaçõesEntrega pela manhã\.\nCliente retira as calhas\./)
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
