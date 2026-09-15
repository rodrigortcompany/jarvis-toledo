// A ENTRADA DA PROPOSTA, USADA DE VERDADE — o percentual que a vendedora
// escolhe e a prévia do que o papel vai mostrar (Rodrigo, 14/09/2026).

import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { EntradaProposta } from './entrada-proposta'
import type { TabelaPreco } from '@/domain/tabela-preco'

// A action é server-side; aqui só interessa a tela e o que ela prepara.
vi.mock('@/app/painel/crm/actions', () => ({ salvarEntradaProposta: vi.fn() }))

afterEach(cleanup)

function montar(p?: { total?: number; tabela?: TabelaPreco; gravada?: number | null; daCondicao?: number | null; temItens?: boolean }) {
  return render(
    <EntradaProposta
      negocioId="neg-1"
      total={p?.total ?? 10_000}
      tabela={p?.tabela ?? 'COM_NF'}
      entradaPctGravada={p?.gravada ?? null}
      entradaDaCondicaoPct={p?.daCondicao ?? null}
      temItens={p?.temItens}
    />,
  )
}

const previa = () => (screen.getByLabelText('Prévia das opções de pagamento').textContent ?? '').replace(/ /g, ' ')

describe('🔴 todo orçamento nasce com 30% de entrada e as opções do papel', () => {
  it('sem nada gravado: 30% do padrão, as quatro faixas e o PIX sem juros', () => {
    montar()
    const t = previa()
    expect(t).toMatch(/Entrada em PIX \(30%\)R\$ 3\.000,00/)
    // O mesmo rótulo do papel (Rodrigo, 15/09/2026: "Saldo em até 12x: xxxxxxx").
    expect(t).toMatch(/Saldo em até 12xR\$ 7\.000,00/)
    expect(t).toMatch(/Saldo em 3x · juros de 5,1%3x de R\$ 2\.452,33/)
    expect(t).toMatch(/Saldo em 12x · juros de 20,4%12x de R\$ 702,33/)
    expect(t).toMatch(/Saldo à vista no PIX · sem jurosR\$ 7\.000,00/)
    // O campo fica vazio: vazio É o padrão, e o placeholder diz qual é.
    expect(screen.getByLabelText('Entrada (%)')).toHaveProperty('value', '')
    expect(screen.getByLabelText('Entrada (%)').getAttribute('placeholder')).toBe('30')
  })

  it('🔴 o atalho de 50% muda o que o papel vai mostrar', async () => {
    montar()
    await userEvent.click(screen.getByRole('button', { name: '50%' }))
    expect(previa()).toMatch(/Entrada em PIX \(50%\)R\$ 5\.000,00/)
    expect(previa()).toMatch(/3x de R\$ 1\.751,66/) // 5.000 × 1,051 = 5.255 ÷ 3
    expect(screen.getByLabelText('Entrada (%)')).toHaveProperty('value', '50')
    expect(screen.getByRole('button', { name: '50%' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('clicar em 30% volta ao padrão (campo vazio, nada congelado)', async () => {
    montar({ gravada: 20 })
    await userEvent.click(screen.getByRole('button', { name: '30%' }))
    expect(screen.getByLabelText('Entrada (%)')).toHaveProperty('value', '')
    expect(previa()).toMatch(/\(30%\)/)
  })

  it('🔴 digitação torta avisa e some com a prévia — não mostra conta de um número inválido', async () => {
    montar()
    await userEvent.type(screen.getByLabelText('Entrada (%)'), '120')
    expect(screen.getByText('A entrada precisa ser um percentual entre 0 e 100.')).toBeTruthy()
    expect(screen.queryByLabelText('Prévia das opções de pagamento')).toBeNull()
  })

  it('🔴 sem papel, a prévia não oferece cartão', () => {
    montar({ tabela: 'SEM_NF' })
    expect(previa()).not.toMatch(/juros de/)
    expect(previa()).not.toMatch(/em até/)
    expect(previa()).toMatch(/Saldo à vista no PIX/)
    expect(screen.getByText('Orçamento sem papel: o impresso não oferece cartão.')).toBeTruthy()
  })

  it('🔴 com condição de cartão combinada, a entrada dela manda — sem segundo campo', () => {
    montar({ gravada: 50, daCondicao: 20 })
    expect(screen.queryByLabelText('Entrada (%)')).toBeNull()
    expect(screen.getByText(/define a entrada desta proposta/)).toBeTruthy()
    expect(previa()).toMatch(/Entrada em PIX \(20%\)R\$ 2\.000,00/)
  })

  it('🔴 mexeu e não salvou: avisa que o papel ainda sai com a entrada gravada', async () => {
    montar({ gravada: 20 })
    expect(screen.queryByText(/Ainda não salvo/)).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: '50%' }))
    expect(screen.getByText('Ainda não salvo: o orçamento impresso continua com 20% de entrada.')).toBeTruthy()
    // Voltar ao valor gravado apaga o aviso.
    await userEvent.click(screen.getByRole('button', { name: '20%' }))
    expect(screen.queryByText(/Ainda não salvo/)).toBeNull()
  })

  it('30% gravado por extenso e o atalho de 30%: é a mesma entrada, sem aviso', async () => {
    montar({ gravada: 30 })
    await userEvent.click(screen.getByRole('button', { name: '30%' }))
    expect(screen.queryByText(/Ainda não salvo/)).toBeNull()
  })

  it('🔴 negócio sem itens: nada de prévia — o impresso também não mostra bloco de pagamento', () => {
    // Com os produtos removidos, o valor do negócio pode continuar preenchido;
    // a prévia não pode anunciar parcelas que o papel não vai ter.
    montar({ total: 10_000, temItens: false })
    expect(screen.queryByLabelText('Prévia das opções de pagamento')).toBeNull()
    expect(screen.getByText('Anexe os produtos para ver as opções de pagamento.')).toBeTruthy()
  })

  it('o que sobe no formulário é o texto do campo e o negócio', async () => {
    const { container } = montar()
    await userEvent.type(screen.getByLabelText('Entrada (%)'), '12,5')
    const form = container.querySelector('form')!
    const dados = new FormData(form)
    expect(dados.get('negocio_id')).toBe('neg-1')
    expect(dados.get('orc_entrada_pct')).toBe('12,5')
  })
})
