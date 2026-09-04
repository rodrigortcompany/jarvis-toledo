// OS CAMPOS DE CARTÃO, RENDERIZADOS E USADOS DE VERDADE.
//
// 🔴 POR QUE EXISTE: a conta do cartão vira o valor do link que a vendedora
// manda para o cliente, e o custo que a Toledo assume. Um teste de domínio prova
// que a função calcula certo; só a tela prova que o número calculado é o número
// EXIBIDO — que foi exatamente o defeito de 18/08/2026, quando um filtro mexia
// no contador e não filtrava nada (`testar-no-navegador-antes-de-entregar.md`).
//
// A regra que estes testes protegem (Kaique, WhatsApp, 31/08/2026):
// "Isso acrescenta no preço." · "Até 5 máximo."

import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { CamposCartao } from './campos-cartao'

afterEach(cleanup)

/** Casca com estado, porque o componente é controlado por quem o usa. */
function Bancada({
  total,
  entrada,
  custoTotal,
  totalCheio,
}: {
  total: number
  entrada: number
  custoTotal?: number | null
  totalCheio?: number | null
}) {
  const [parcelas, setParcelas] = useState<number | null>(null)
  return (
    <CamposCartao
      total={total}
      entrada={entrada}
      parcelas={parcelas}
      onParcelas={setParcelas}
      custoTotal={custoTotal}
      totalCheio={totalCheio}
    />
  )
}

/** O texto inteiro do bloco, com espaços normalizados — é o que a pessoa lê. */
function lido(): string {
  return (document.body.textContent ?? '').replace(/\s+/g, ' ')
}

const seletor = () => screen.getByRole('combobox')

describe('a vendedora escolhe o parcelamento e vê as duas metades', () => {
  it('antes de escolher, não há conta na tela — e nem número inventado', () => {
    render(<Bancada total={10_000} entrada={4_000} />)
    expect(lido()).not.toMatch(/Total do cliente/)
    expect(lido()).not.toMatch(/R\$ 0,00/)
  })

  it('🔴 o lado do CLIENTE: o juro acrescenta no preço', async () => {
    const u = userEvent.setup()
    render(<Bancada total={10_000} entrada={4_000} />)
    await u.selectOptions(seletor(), '5')

    const t = lido()
    expect(t).toMatch(/Entrada em PIX \(40%\).*R\$ 4\.000,00/)
    expect(t).toMatch(/Saldo do produto.*R\$ 6\.000,00/)
    expect(t).toMatch(/Juro do parcelamento \(8,56%\).*\+ R\$ 513,60/)
    expect(t).toMatch(/No link, em 5x.*R\$ 6\.513,60/)
    expect(t).toMatch(/5× de R\$ 1\.302,72/)
    // 🔴 O cliente paga MAIS que os 10.000 da venda — é isso que "acrescenta".
    expect(t).toMatch(/Total do cliente.*R\$ 10\.513,60/)
  })

  it('🔴 o lado da TOLEDO: a retenção é MAIOR que o juro repassado', async () => {
    const u = userEvent.setup()
    render(<Bancada total={10_000} entrada={4_000} />)
    await u.selectOptions(seletor(), '5')

    const t = lido()
    // 6.513,60 × 8,56% = 557,56 — e não os 513,60 que foram repassados.
    expect(t).toMatch(/Retenção da operadora.*− R\$ 557,56/)
    expect(t).toMatch(/Cai do cartão, em D\+2.*R\$ 5\.956,04/)
    expect(t).toMatch(/Líquido da venda.*R\$ 9\.956,04/)
  })

  it('🔴 o resíduo que a conta não recompõe é dito, não escondido', async () => {
    const u = userEvent.setup()
    render(<Bancada total={10_000} entrada={4_000} />)
    await u.selectOptions(seletor(), '5')
    const t = lido()
    expect(t).toMatch(/A retenção \(R\$ 557,56\) é maior que o juro repassado \(R\$ 513,60\)/)
    expect(t).toMatch(/R\$ 43,96 a menos/)
  })

  it('🔴 a taxa mostrada NÃO é a do total — 856,00 não pode aparecer', async () => {
    const u = userEvent.setup()
    render(<Bancada total={10_000} entrada={4_000} />)
    await u.selectOptions(seletor(), '5')
    // 10.000 × 8,56% = 856,00 cobraria taxa sobre a entrada, que é PIX.
    expect(lido()).not.toMatch(/856,00/)
  })
})

describe('🔴 o teto de 5 parcelas e a troca de parcelamento', () => {
  it('🔴 a lista NÃO oferece 6x a 12x — a Toledo não vende assim', () => {
    render(<Bancada total={10_000} entrada={4_000} />)
    const opcoes = Array.from(seletor().querySelectorAll('option'))
      .map((o) => o.value)
      .filter((v) => v !== '')
      .map(Number)
    expect(opcoes.sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5])
    expect(Math.max(...opcoes)).toBe(5)
  })

  it('as duas condições da casa (3x e 5x) vêm separadas das demais', () => {
    render(<Bancada total={10_000} entrada={4_000} />)
    const grupos = seletor().querySelectorAll('optgroup')
    expect(grupos.length).toBe(2)
    expect(grupos[0].label).toBe('Como a Toledo vende')
    expect(grupos[0].querySelectorAll('option').length).toBe(2)
    // Sobram 1x, 2x e 4x — não mais as dez de antes.
    expect(grupos[1].querySelectorAll('option').length).toBe(3)
  })

  it('🔴 trocar o parcelamento muda o que o CLIENTE paga', async () => {
    const u = userEvent.setup()
    render(<Bancada total={10_000} entrada={4_000} />)

    await u.selectOptions(seletor(), '3')
    const em3 = lido()
    expect(em3).toMatch(/Juro do parcelamento \(6,76%\).*\+ R\$ 405,60/)
    expect(em3).toMatch(/Total do cliente.*R\$ 10\.405,60/)

    await u.selectOptions(seletor(), '5')
    const em5 = lido()
    expect(em5).toMatch(/Juro do parcelamento \(8,56%\).*\+ R\$ 513,60/)
    expect(em5).toMatch(/Total do cliente.*R\$ 10\.513,60/)

    // A prova de que mudou, e não só o rótulo: o valor antigo sumiu.
    expect(em5).not.toBe(em3)
    expect(em5).not.toMatch(/10\.405,60/)
  })

  it('cada opção diz a taxa junto com as vezes', () => {
    render(<Bancada total={10_000} entrada={4_000} />)
    expect(screen.getByRole('option', { name: '5x — 8,56%' })).toBeTruthy()
    expect(screen.getByRole('option', { name: 'À vista — 4,44%' })).toBeTruthy()
  })

  it('a regra da casa aparece escrita, com o teto', () => {
    render(<Bancada total={10_000} entrada={4_000} />)
    const t = lido()
    expect(t).toMatch(/40% de entrada em PIX/)
    expect(t).toMatch(/em até 5x/)
    expect(t).toMatch(/acrescenta no preço/)
  })
})

describe('bordas que a tela precisa dizer em voz alta', () => {
  it('🔴 entrada maior que o total não some com o quadro em silêncio', async () => {
    const u = userEvent.setup()
    render(<Bancada total={10_000} entrada={12_000} />)
    await u.selectOptions(seletor(), '5')
    const t = lido()
    expect(t).not.toMatch(/Total do cliente/)
    expect(t).toMatch(/Ajuste a entrada para calcular o cartão/)
  })

  it('venda quitada na entrada não tem juro nem retenção', async () => {
    const u = userEvent.setup()
    render(<Bancada total={10_000} entrada={10_000} />)
    await u.selectOptions(seletor(), '3')
    const t = lido()
    expect(t).toMatch(/Entrada em PIX \(100%\).*R\$ 10\.000,00/)
    expect(t).toMatch(/Total do cliente.*R\$ 10\.000,00/)
    expect(t).toMatch(/Líquido da venda.*R\$ 10\.000,00/)
    expect(t).not.toMatch(/a menos/)
    expect(t).not.toMatch(/× de R\$/)
  })

  it('entrada maior deixa menos no cartão, e o juro cai junto', async () => {
    const u = userEvent.setup()
    render(<Bancada total={10_000} entrada={7_000} />)
    await u.selectOptions(seletor(), '5')
    const t = lido()
    expect(t).toMatch(/Saldo do produto.*R\$ 3\.000,00/)
    expect(t).toMatch(/\+ R\$ 256,80/) // 3.000 × 8,56%
    expect(t).toMatch(/Total do cliente.*R\$ 10\.256,80/)
  })

  it('a última parcela aparece quando difere das outras', async () => {
    const u = userEvent.setup()
    // Saldo 1.000 + 6,76% = 1.067,60 ÷ 3 = 355,86 + 355,86 + 355,88.
    render(<Bancada total={10_000} entrada={9_000} />)
    await u.selectOptions(seletor(), '3')
    expect(lido()).toMatch(/3× de R\$ 355,86 \(última de R\$ 355,88\)/)
  })
})

describe('marcação — o que o navegador vai receber', () => {
  it('🔴 todo <dl> só contém dt, dd e div (HTML válido)', async () => {
    const u = userEvent.setup()
    render(<Bancada total={10_000} entrada={4_000} />)
    await u.selectOptions(seletor(), '5')
    const listas = Array.from(document.querySelectorAll('dl'))
    expect(listas.length).toBe(2) // cliente e Toledo, separados de propósito
    for (const dl of listas) {
      const invalidos = Array.from(dl.children).filter((el) => !['DT', 'DD', 'DIV'].includes(el.tagName))
      expect(invalidos.map((e) => e.tagName)).toEqual([])
    }
  })

  it('o seletor tem rótulo — quem navega por teclado precisa saber o que é', () => {
    render(<Bancada total={10_000} entrada={4_000} />)
    expect(screen.getByText('Em quantas vezes o saldo')).toBeTruthy()
  })

  it('os valores usam algarismo tabular — coluna de dinheiro não pode dançar', async () => {
    const u = userEvent.setup()
    render(<Bancada total={10_000} entrada={4_000} />)
    await u.selectOptions(seletor(), '5')
    for (const dl of Array.from(document.querySelectorAll('dl'))) {
      expect(dl.className).toMatch(/tabular-nums/)
    }
  })
})

// ── A MARGEM DEPOIS DA TAXA ─────────────────────────────────────────────────
//
// 🔴 O buraco: o desconto é dado no orçamento, o parcelamento no ganho. Cada
// trava aprova no seu momento, e a taxa entra depois das duas. Estes testes
// provam que a tela junta os dois números antes de alguém clicar em Confirmar.

describe('🔴 a tela avisa quando a venda fica abaixo do custo', () => {
  // ⚠️ COM O REPASSE, O CARTÃO QUASE NÃO MEXE NA MARGEM. Sobra só o resíduo —
  // a retenção da operadora é maior que o juro repassado, e a diferença fica com
  // a Toledo para pagar. Em R$ 9.000 com 40% de entrada, 5x custa R$ 28,92 a
  // mais que à vista. Isso só vira prejuízo em margem já apertadíssima, que é
  // exatamente o cenário abaixo — e é por isso que o alerta continua valendo.
  const VENDA = { total: 9_000, entrada: 3_600, custoTotal: 8_980, totalCheio: 10_000 }

  it('à vista a venda ainda fecha no azul, por pouco', async () => {
    const u = userEvent.setup()
    render(<Bancada {...VENDA} />)
    await u.selectOptions(seletor(), '1')
    expect(lido()).not.toMatch(/Prejuízo nesta condição/)
    expect(lido()).toMatch(/Margem sobre o custo dos itens/)
  })

  it('🔴 em 5x, o resíduo empurra abaixo do custo e o aviso aparece', async () => {
    const u = userEvent.setup()
    render(<Bancada {...VENDA} />)
    await u.selectOptions(seletor(), '5')
    const t = lido()
    expect(t).toMatch(/Prejuízo nesta condição/)
    expect(t).toMatch(/entrega R\$ 8\.960,43/)
    expect(t).toMatch(/custo dos itens é R\$ 8\.980,00/)
    expect(t).toMatch(/faltam R\$ 19,57/)
  })

  it('🔴 voltar para 1x faz o aviso SUMIR — o alerta não fica preso', async () => {
    const u = userEvent.setup()
    render(<Bancada {...VENDA} />)
    await u.selectOptions(seletor(), '5')
    expect(lido()).toMatch(/Prejuízo nesta condição/)
    await u.selectOptions(seletor(), '1')
    expect(lido()).not.toMatch(/Prejuízo nesta condição/)
  })

  it('numa venda com margem folgada, nenhum parcelamento acusa prejuízo', async () => {
    const u = userEvent.setup()
    render(<Bancada total={9_000} entrada={3_600} custoTotal={8_400} totalCheio={10_000} />)
    for (const p of ['1', '3', '5']) {
      await u.selectOptions(seletor(), p)
      expect(lido()).not.toMatch(/Prejuízo nesta condição/)
    }
    expect(lido()).toMatch(/Margem sobre o custo dos itens/)
  })
})

describe('🔴 sem custo congelado, a tela diz que não sabe', () => {
  it('não afirma margem nem aprova em silêncio', async () => {
    const u = userEvent.setup()
    render(<Bancada total={9_000} entrada={3_600} custoTotal={null} totalCheio={10_000} />)
    await u.selectOptions(seletor(), '5')
    const t = lido()
    expect(t).toMatch(/Não dá para conferir a margem/)
    expect(t).not.toMatch(/Margem sobre o custo dos itens/)
    expect(t).not.toMatch(/Prejuízo nesta condição/)
  })

  it('🔴 o kanban (sem os produtos) não mostra bloco de margem nenhum', async () => {
    const u = userEvent.setup()
    // `undefined`, e não `null`: lá os produtos nem foram carregados. A rede
    // naquele caminho é a do servidor, em `moverEtapa`.
    render(<Bancada total={9_000} entrada={3_600} />)
    await u.selectOptions(seletor(), '5')
    const t = lido()
    expect(t).not.toMatch(/Margem sobre o custo/)
    expect(t).not.toMatch(/Não dá para conferir a margem/)
    // Mas a conta do cartão continua inteira.
    expect(t).toMatch(/Líquido da venda/)
  })
})
