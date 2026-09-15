// MEDIDAS EM MILÍMETROS NO ORÇAMENTO (Rodrigo, 15/09/2026).
//
// "nessa parte colocar por exemplo: Qtd: 10 x Tam: 5,000 mm — TODAS AS MEDIDAS DA
// PRODUÇÃO DEVEM VIR EM MM — deixar todas as medidas para milímetros do orçamento
// e pedido tbm". Decisões: "5.000 mm", DIGITA em mm, total e preço seguem em metro.
//
// A vendedora digita em mm; o que vai para o servidor continua em metro e
// centímetro, como o banco guarda. Confere-se o payload.

import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import motor from '../__fixtures__/motor.json'

const adicionar = vi.fn(async (..._args: unknown[]) => ({ ok: true as const, id: 'novo' }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock('@/app/painel/crm/actions', async (original) => ({
  ...(await original<typeof import('@/app/painel/crm/actions')>()),
  adicionarProdutoNegocio: (...args: unknown[]) => adicionar(...args),
}))

const { PainelNegocio } = await import('./painel-negocio')

afterEach(cleanup)
beforeEach(() => adicionar.mockClear())

const NEGOCIO = {
  id: 'neg-mm', etapa: 'ORCAMENTO' as const, temPedido: false, pedidoLiberado: false,
  origem: null, cidade: null, contatoNome: 'Contato', contatoTelefone: null,
  clienteNome: 'Cliente de teste', clienteTelefone: null, valorEstimado: null,
  previsaoFechamento: null, comNf: true, tabelaPreco: null, cartaoParcelas: null, entradaCombinada: null,
}

async function itemLivre() {
  const u = userEvent.setup()
  render(
    <PainelNegocio
      negocio={NEGOCIO} produtos={[]} catalogo={[]} matriz={[]}
      motor={motor as never} eletrostaticas={[]} coresBobina={[{ nome: 'Natural 0,40', tipo: 'NATURAL' }] as never}
      atividades={[]} ligacoes={[]} hoje="2026-09-15"
    />,
  )
  await u.click(screen.getAllByRole('button').find((b) => /^ITEM LIVRE/.test(b.textContent ?? ''))!)
  await u.type(screen.getByRole('textbox', { name: /Descrição do item/ }), 'Telha especial')
  return u
}

const comprimento = () => screen.getByRole('textbox', { name: /Comprimento \(mm\)/ }) as HTMLInputElement
const quantidade = () => screen.getAllByRole('spinbutton', { name: 'Quantidade' })[0] as HTMLInputElement
const adicionarProduto = () => screen.getAllByRole('button').find((b) => /Adicionar produto/.test(b.textContent ?? ''))!

describe('🔴 comprimento digitado em milímetros', () => {
  it('"5000" vira "5.000" no campo e chega ao servidor como 5 metros', async () => {
    const u = await itemLivre()
    await u.type(quantidade(), '10')
    await u.type(comprimento(), '5000')
    expect(comprimento().value).toBe('5.000')
    await u.click(adicionarProduto())
    expect(adicionar).toHaveBeenCalledTimes(1)
    const payload = adicionar.mock.calls[0][0] as { medidas: unknown[] }
    expect(payload.medidas).toEqual([{ quantidade: 10, comprimento_m: 5, pingadeira: false, tamanho_pingadeira_cm: null }])
  })

  it('medida quebrada no milímetro não arredonda: 4.850 mm = 4,85 m', async () => {
    const u = await itemLivre()
    await u.type(quantidade(), '3')
    await u.type(comprimento(), '4850')
    await u.click(adicionarProduto())
    expect((adicionar.mock.calls[0][0] as { medidas: { comprimento_m: number }[] }).medidas[0].comprimento_m).toBe(4.85)
  })

  it('⚠️ "5" (de 5 metros, o costume antigo) avisa ao sair do campo e não salva', async () => {
    const u = await itemLivre()
    await u.type(quantidade(), '10')
    await u.type(comprimento(), '5')
    // Enquanto digita, não grita.
    expect(screen.queryByText(/Digite em milímetros/)).toBeNull()
    await u.tab()
    expect(screen.getAllByText('Digite em milímetros: 5 metros é 5.000.').length).toBeGreaterThan(0)
    await u.click(adicionarProduto())
    expect(adicionar).not.toHaveBeenCalled()
  })

  it('acima do teto diz o teto em mm, na hora', async () => {
    const u = await itemLivre()
    await u.type(comprimento(), '12000')
    expect(screen.getByText('Máximo 10.000 mm')).toBeTruthy()
  })

  it('pingadeira também em mm: 100 mm chega como 10 cm', async () => {
    const u = await itemLivre()
    await u.type(quantidade(), '2')
    await u.type(comprimento(), '6000')
    await u.selectOptions(screen.getAllByRole('combobox', { name: 'Pingadeira' })[0], 'sim')
    await u.type(screen.getByRole('textbox', { name: /Tam\. pingadeira \(mm\)/ }), '100')
    await u.click(adicionarProduto())
    expect((adicionar.mock.calls[0][0] as { medidas: unknown[] }).medidas).toEqual([{ quantidade: 2, comprimento_m: 6, pingadeira: true, tamanho_pingadeira_cm: 10 }])
  })
})
