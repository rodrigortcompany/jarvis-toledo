// OS CAMPOS DE CARTÃO, RENDERIZADOS E USADOS DE VERDADE.
//
// 🔴 POR QUE EXISTE: a conta do cartão vira o valor do link que a vendedora
// manda para o cliente, e o custo que a Toledo assume. Um teste de domínio prova
// que a função calcula certo; só a tela prova que o número calculado é o número
// EXIBIDO — que foi exatamente o defeito de 18/08/2026, quando um filtro mexia
// no contador e não filtrava nada (`testar-no-navegador-antes-de-entregar.md`).
//
// A regra que estes testes protegem:
//   Kaique, WhatsApp, 31/08/2026: "Isso acrescenta no preço."
//   Rodrigo, 14/09/2026, tabela "CONDIÇÕES DE PARCELAMENTO / ENTRADA 30%":
//   saldo em 3x 5,1% · 6x 10,2% · 9x 15,3% · 12x 20,4%. O "até 5 máximo" de
//   31/08 e a entrada de 40% caíram nesse dia.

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
    render(<Bancada total={10_000} entrada={3_000} />)
    expect(lido()).not.toMatch(/Total do cliente/)
    expect(lido()).not.toMatch(/R\$ 0,00/)
  })

  it('🔴 o lado do CLIENTE: o juro acrescenta no preço', async () => {
    const u = userEvent.setup()
    render(<Bancada total={10_000} entrada={3_000} />)
    await u.selectOptions(seletor(), '3')

    const t = lido()
    expect(t).toMatch(/Entrada em PIX \(30%\).*R\$ 3\.000,00/)
    expect(t).toMatch(/Saldo do produto.*R\$ 7\.000,00/)
    expect(t).toMatch(/Juro do parcelamento \(5,10%\).*\+ R\$ 357,00/)
    expect(t).toMatch(/No link, em 3x.*R\$ 7\.357,00/)
    expect(t).toMatch(/3× de R\$ 2\.452,33/)
    // 🔴 O cliente paga MAIS que os 10.000 da venda — é isso que "acrescenta".
    expect(t).toMatch(/Total do cliente.*R\$ 10\.357,00/)
  })

  it('🔴 o lado da TOLEDO: a retenção é MAIOR que o juro repassado', async () => {
    const u = userEvent.setup()
    render(<Bancada total={10_000} entrada={3_000} />)
    await u.selectOptions(seletor(), '3')

    const t = lido()
    // 7.357,00 × 6,76% (o CET da operadora) = 497,33 — e não os 357,00 que foram
    // repassados. Desde 14/09 a retenção sai do CET, e o juro, da tabela da Toledo.
    expect(t).toMatch(/Retenção da operadora \(6,76% sobre R\$ 7\.357,00\).*− R\$ 497,33/)
    expect(t).not.toMatch(/Retenção da operadora \(5,10%/)
    expect(t).toMatch(/Cai do cartão, em D\+2.*R\$ 6\.859,67/)
    expect(t).toMatch(/Líquido da venda.*R\$ 9\.859,67/)
  })

  it('🔴 o resíduo que a conta não recompõe é dito, não escondido', async () => {
    const u = userEvent.setup()
    render(<Bancada total={10_000} entrada={3_000} />)
    await u.selectOptions(seletor(), '3')
    const t = lido()
    expect(t).toMatch(/A retenção da operadora \(R\$ 497,33\) é maior que o juro cobrado do cliente \(R\$ 357,00\) nesta faixa/)
    // A explicação antiga ("porque incide sobre o valor já com juro") não vale em 3x: o CET
    // de 6,76% já é maior que o juro de 5,1% antes de qualquer base.
    expect(t).not.toMatch(/porque incide sobre o valor já com juro/)
    expect(t).toMatch(/R\$ 140,33 a menos/)
  })

  it('🔴 a taxa mostrada NÃO é a do total — 510,00 e 676,00 não podem aparecer', async () => {
    const u = userEvent.setup()
    render(<Bancada total={10_000} entrada={3_000} />)
    await u.selectOptions(seletor(), '3')
    // 10.000 × 5,1% = 510,00 cobraria juro sobre a entrada, que é PIX; e
    // 10.000 × 6,76% = 676,00 seria a retenção sobre dinheiro que nem passa pela operadora.
    expect(lido()).not.toMatch(/510,00/)
    expect(lido()).not.toMatch(/676,00/)
  })
})

describe('🔴 as parcelas da tabela (de 3x a 12x) e a troca de parcelamento', () => {
  it('🔴 a lista oferece de 3x a 12x, todas — nada de 1x, 2x ou 13x', () => {
    render(<Bancada total={10_000} entrada={3_000} />)
    const opcoes = Array.from(seletor().querySelectorAll('option'))
      .map((o) => o.value)
      .filter((v) => v !== '')
      .map(Number)
    expect(opcoes.sort((a, b) => a - b)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
    for (const fora of [1, 2, 13]) expect(opcoes).not.toContain(fora)
    expect(Math.max(...opcoes)).toBe(12)
  })

  it('as dez parcelas aparecem numa lista só, em ordem, cada uma com o juro', () => {
    render(<Bancada total={10_000} entrada={3_000} />)
    // Até 14/09 havia dois grupos ("Como a Toledo vende" / "Outras condições").
    // Com só as faixas da tabela, não sobra o que separar.
    expect(seletor().querySelectorAll('optgroup').length).toBe(0)
    const rotulos = Array.from(seletor().querySelectorAll('option'))
      .filter((o) => o.value !== '')
      .map((o) => o.textContent)
    expect(rotulos).toEqual([
      '3x — juros de 5,1%',
      '4x — juros de 6,8%',
      '5x — juros de 8,5%',
      '6x — juros de 10,2%',
      '7x — juros de 11,9%',
      '8x — juros de 13,6%',
      '9x — juros de 15,3%',
      '10x — juros de 17%',
      '11x — juros de 18,7%',
      '12x — juros de 20,4%',
    ])
  })

  it('🔴 trocar o parcelamento muda o que o CLIENTE paga', async () => {
    const u = userEvent.setup()
    render(<Bancada total={10_000} entrada={3_000} />)

    await u.selectOptions(seletor(), '3')
    const em3 = lido()
    expect(em3).toMatch(/Juro do parcelamento \(5,10%\).*\+ R\$ 357,00/)
    expect(em3).toMatch(/Total do cliente.*R\$ 10\.357,00/)

    await u.selectOptions(seletor(), '12')
    const em12 = lido()
    expect(em12).toMatch(/Juro do parcelamento \(20,40%\).*\+ R\$ 1\.428,00/)
    expect(em12).toMatch(/Total do cliente.*R\$ 11\.428,00/)

    // A prova de que mudou, e não só o rótulo: o valor antigo sumiu.
    expect(em12).not.toBe(em3)
    expect(em12).not.toMatch(/10\.357,00/)
  })

  it('cada opção diz o juro do cliente junto com as vezes — não o CET da operadora', () => {
    render(<Bancada total={10_000} entrada={3_000} />)
    expect(screen.getByRole('option', { name: '3x — juros de 5,1%' })).toBeTruthy()
    expect(screen.getByRole('option', { name: '12x — juros de 20,4%' })).toBeTruthy()
    // 6,76% é o CET de 3x: mede a retenção, não é preço, e não vai no rótulo.
    expect(screen.queryByRole('option', { name: /6,76/ })).toBeNull()
  })

  it('a regra da casa aparece escrita, com as faixas', () => {
    render(<Bancada total={10_000} entrada={3_000} />)
    const t = lido()
    expect(t).toMatch(/30% de entrada em PIX/)
    expect(t).toMatch(/saldo no link de 3x a 12x/)
    expect(t).toMatch(/acrescenta no preço/)
    expect(t).not.toMatch(/até 5x/)
  })
})

describe('bordas que a tela precisa dizer em voz alta', () => {
  it('🔴 entrada maior que o total não some com o quadro em silêncio', async () => {
    const u = userEvent.setup()
    render(<Bancada total={10_000} entrada={12_000} />)
    await u.selectOptions(seletor(), '3')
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
    await u.selectOptions(seletor(), '3')
    const t = lido()
    expect(t).toMatch(/Saldo do produto.*R\$ 3\.000,00/)
    expect(t).toMatch(/\+ R\$ 153,00/) // 3.000 × 5,1%
    expect(t).toMatch(/Total do cliente.*R\$ 10\.153,00/)
  })

  it('a última parcela aparece quando difere das outras', async () => {
    const u = userEvent.setup()
    // Saldo 1.000 + 5,1% = 1.051,00 ÷ 3 = 350,33 + 350,33 + 350,34.
    render(<Bancada total={10_000} entrada={9_000} />)
    await u.selectOptions(seletor(), '3')
    expect(lido()).toMatch(/3× de R\$ 350,33 \(última de R\$ 350,34\)/)
  })
})

describe('marcação — o que o navegador vai receber', () => {
  it('🔴 todo <dl> só contém dt, dd e div (HTML válido)', async () => {
    const u = userEvent.setup()
    render(<Bancada total={10_000} entrada={3_000} />)
    await u.selectOptions(seletor(), '3')
    const listas = Array.from(document.querySelectorAll('dl'))
    expect(listas.length).toBe(2) // cliente e Toledo, separados de propósito
    for (const dl of listas) {
      const invalidos = Array.from(dl.children).filter((el) => !['DT', 'DD', 'DIV'].includes(el.tagName))
      expect(invalidos.map((e) => e.tagName)).toEqual([])
    }
  })

  it('o seletor tem rótulo — quem navega por teclado precisa saber o que é', () => {
    render(<Bancada total={10_000} entrada={3_000} />)
    expect(screen.getByText('Em quantas vezes o saldo')).toBeTruthy()
  })

  it('os valores usam algarismo tabular — coluna de dinheiro não pode dançar', async () => {
    const u = userEvent.setup()
    render(<Bancada total={10_000} entrada={3_000} />)
    await u.selectOptions(seletor(), '3')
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
  // ⚠️ DESDE 14/09/2026 A FAIXA CURTA É A QUE PESA. O juro do cliente é a
  // tabela da Toledo e a retenção é o CET da operadora: em 3x o juro (5,1%) não
  // cobre o CET (6,76%) e sobra resíduo; em 9x e 12x o juro passa do CET. Em
  // R$ 9.000 com 30% de entrada, 3x entrega R$ 8.873,70 e 6x R$ 8.986,52. Isso
  // só vira prejuízo em margem já apertadíssima, que é exatamente o cenário
  // abaixo — e é por isso que o alerta continua valendo.
  const VENDA = { total: 9_000, entrada: 2_700, custoTotal: 8_980, totalCheio: 10_000 }

  it('em 6x a venda ainda fecha no azul, por pouco', async () => {
    const u = userEvent.setup()
    render(<Bancada {...VENDA} />)
    await u.selectOptions(seletor(), '6')
    expect(lido()).not.toMatch(/Prejuízo nesta condição/)
    expect(lido()).toMatch(/Margem sobre o custo dos itens/)
  })

  it('🔴 em 3x, o resíduo empurra abaixo do custo e o aviso aparece', async () => {
    const u = userEvent.setup()
    render(<Bancada {...VENDA} />)
    await u.selectOptions(seletor(), '3')
    const t = lido()
    expect(t).toMatch(/Prejuízo nesta condição/)
    expect(t).toMatch(/entrega R\$ 8\.873,70/)
    expect(t).toMatch(/custo dos itens é R\$ 8\.980,00/)
    expect(t).toMatch(/faltam R\$ 106,30/)
  })

  it('🔴 trocar para 6x faz o aviso SUMIR — o alerta não fica preso', async () => {
    const u = userEvent.setup()
    render(<Bancada {...VENDA} />)
    await u.selectOptions(seletor(), '3')
    expect(lido()).toMatch(/Prejuízo nesta condição/)
    await u.selectOptions(seletor(), '6')
    expect(lido()).not.toMatch(/Prejuízo nesta condição/)
  })

  it('numa venda com margem folgada, nenhum parcelamento acusa prejuízo', async () => {
    const u = userEvent.setup()
    render(<Bancada total={9_000} entrada={2_700} custoTotal={8_400} totalCheio={10_000} />)
    for (const p of ['3', '6', '9', '12']) {
      await u.selectOptions(seletor(), p)
      expect(lido()).not.toMatch(/Prejuízo nesta condição/)
    }
    expect(lido()).toMatch(/Margem sobre o custo dos itens/)
  })
})

describe('🔴 sem custo congelado, a tela diz que não sabe', () => {
  it('não afirma margem nem aprova em silêncio', async () => {
    const u = userEvent.setup()
    render(<Bancada total={9_000} entrada={2_700} custoTotal={null} totalCheio={10_000} />)
    await u.selectOptions(seletor(), '3')
    const t = lido()
    expect(t).toMatch(/Não dá para conferir a margem/)
    expect(t).not.toMatch(/Margem sobre o custo dos itens/)
    expect(t).not.toMatch(/Prejuízo nesta condição/)
  })

  it('🔴 o kanban (sem os produtos) não mostra bloco de margem nenhum', async () => {
    const u = userEvent.setup()
    // `undefined`, e não `null`: lá os produtos nem foram carregados. A rede
    // naquele caminho é a do servidor, em `moverEtapa`.
    render(<Bancada total={9_000} entrada={2_700} />)
    await u.selectOptions(seletor(), '3')
    const t = lido()
    expect(t).not.toMatch(/Margem sobre o custo/)
    expect(t).not.toMatch(/Não dá para conferir a margem/)
    // Mas a conta do cartão continua inteira.
    expect(t).toMatch(/Líquido da venda/)
  })
})
