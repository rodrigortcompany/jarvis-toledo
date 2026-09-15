// PARAFUSO E CUMIEIRA NA TELA DO NEGÓCIO — vendidos por unidade (Rodrigo, 15/09/2026).
//
// "Sobe esses produtos tbm, o valor de venda já é esse ... Sobe tbm um produto
// chamado Cumieira (é o preço do m2 da telha simples) cada unidade. E tbm é
// possivel colocar pintura eletrostática em ambas as faces (interno e externo)."
//
// A cascata é andada clique a clique e, no fim, confere-se o que a tela MANDA
// para o servidor — é o payload que decide o que vira orçamento.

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
  id: 'neg-teste', etapa: 'ORCAMENTO' as const, temPedido: false, pedidoLiberado: false,
  origem: null, cidade: null, contatoNome: 'Contato', contatoTelefone: null,
  clienteNome: 'Cliente de teste', clienteTelefone: null, valorEstimado: null,
  previsaoFechamento: null, comNf: true,
  tabelaPreco: null, cartaoParcelas: null, entradaCombinada: null,
}

const PARAFUSO = {
  id: 'parafuso-costura', nome: 'PARAFUSO AUTOBROCANTE COSTURA (14X7/8) CBÇ SEXT', tipo: 'PARAFUSO',
  precoM2: null, larguraUtilM: 1, matrizTipo: null, matrizMaquina: null, unidadeVenda: 'UN' as const, precoUnitario: 0.43,
}
const CUMIEIRA = {
  id: 'cumieira', nome: 'Cumieira', tipo: 'CUMIEIRA',
  precoM2: null, larguraUtilM: 1, matrizTipo: 'TELHA SIMPLES', matrizMaquina: null, unidadeVenda: 'UN' as const, precoUnitario: null,
}

function montar(produtos: unknown[] = []) {
  render(
    <PainelNegocio
      negocio={NEGOCIO} produtos={produtos as never} catalogo={[PARAFUSO, CUMIEIRA]} matriz={[]}
      motor={motor as never} eletrostaticas={[{ nome: 'Branco eletrostático', preco_m2: 12 }]}
      coresBobina={[{ nome: 'Natural 0,40', tipo: 'NATURAL' }] as never}
      atividades={[]} ligacoes={[]} hoje="2026-09-15"
    />,
  )
}

const botao = (re: RegExp) => screen.getAllByRole('button').find((b) => re.test(b.textContent ?? ''))! as HTMLButtonElement
const quantidade = () => screen.getByLabelText('Quantidade de peças') as HTMLInputElement

describe('seletor de produto (Rodrigo, 15/09/2026)', () => {
  it('🔴 parafusos num botão só, que abre as opções — e tudo em maiúsculas', async () => {
    const u = userEvent.setup()
    montar()
    const rotulos = () => screen.getAllByRole('button').map((b) => (b.textContent ?? '').trim())
    // Fechado: nenhum parafuso solto na lista, um botão PARAFUSOS com a contagem.
    expect(rotulos().some((t) => /AUTOBROCANTE/.test(t))).toBe(false)
    expect(rotulos()).toContain('PARAFUSOS1 opções')
    expect(rotulos()).toContain('CUMIEIRA')
    expect(rotulos().some((t) => t === 'Cumieira')).toBe(false)
    await u.click(botao(/^PARAFUSOS/))
    expect(screen.getByText('Qual parafuso')).toBeTruthy()
    // Dentro do grupo, sem repetir a palavra PARAFUSO em cada botão.
    expect(rotulos()).toContain('AUTOBROCANTE COSTURA (14X7/8) CBÇ SEXT')
    // Voltar para outro produto fecha o grupo.
    await u.click(botao(/^CUMIEIRA/))
    expect(screen.queryByText('Qual parafuso')).toBeNull()
  })
})

describe('🔴 parafuso: quantidade × preço final do cadastro', () => {
  it('troca as medidas pela quantidade de peças e some a cascata', async () => {
    const u = userEvent.setup()
    montar()
    await u.click(botao(/^PARAFUSOS/))
    await u.click(botao(/^AUTOBROCANTE COSTURA/))
    expect(quantidade()).toBeTruthy()
    expect(screen.queryByText('Medidas')).toBeNull()
    expect(screen.queryByText(/Acabamento e preço/i)).toBeNull()
    // "mantem esses valores como finais": nada de ideal × mínimo para negociar.
    expect(screen.queryByText('Valor ideal')).toBeNull()
    expect(screen.queryByText('Valor mínimo')).toBeNull()
    expect(document.body.textContent).toMatch(/Preço por peçaR\$ 0,43/)
  })

  it('500 peças: subtotal R$ 215,00 e o payload leva a quantidade, sem medida', async () => {
    const u = userEvent.setup()
    montar()
    await u.click(botao(/^PARAFUSOS/))
    await u.click(botao(/^AUTOBROCANTE COSTURA/))
    await u.type(quantidade(), '500')
    expect(document.body.textContent).toMatch(/Subtotal · 500 unR\$ 215,00/)
    await u.click(screen.getByRole('button', { name: 'Adicionar produto' }))
    expect(adicionar).toHaveBeenCalledTimes(1)
    const payload = adicionar.mock.calls[0][0] as Record<string, unknown>
    expect(payload).toMatchObject({
      negocio_id: 'neg-teste',
      produto_id: 'parafuso-costura',
      medidas: [],
      quantidade_pecas: 500,
      preco_metro: 0.43,
      tipo_telha: null,
      maquina: null,
    })
  })

  it('quantidade quebrada não sai da tela', async () => {
    const u = userEvent.setup()
    montar()
    await u.click(botao(/^PARAFUSOS/))
    await u.click(botao(/^AUTOBROCANTE COSTURA/))
    await u.type(quantidade(), '2.5')
    await u.click(screen.getByRole('button', { name: 'Adicionar produto' }))
    expect(adicionar).not.toHaveBeenCalled()
    expect(document.body.textContent).toMatch(/Peça é vendida inteira/)
  })
})

describe('🔴 cumieira: preço da Telha Simples por peça, pintura nas duas faces', () => {
  async function ateOPreco() {
    const u = userEvent.setup()
    montar()
    await u.click(botao(/^CUMIEIRA/))
    const perfis = screen.getAllByRole('button').filter((b) => /^TM\d/.test(b.textContent ?? ''))
    expect(perfis.length).toBeGreaterThan(0)
    await u.click(perfis[0])
    await u.type(quantidade(), '12')
    return u
  }

  it('mantém a cascata da Simples, com a quantidade de peças no lugar das medidas', async () => {
    await ateOPreco()
    expect(screen.queryByText('Medidas')).toBeNull()
    expect(document.body.textContent).toMatch(/cada peça sai pelo preço do metro desta telha/)
    // A conta é por peça — e diz isso.
    expect(document.body.textContent).toMatch(/Valor de venda R\$\/peça/)
    expect(document.body.textContent).toMatch(/Subtotal · 12 un/)
    expect(document.body.textContent).toMatch(/você está em 12 un/)
    expect(document.body.textContent).not.toMatch(/Valor de venda R\$\/m\b/)
  })

  it('"ambas as faces (interno e externo)": as duas faces de pintura aparecem', async () => {
    await ateOPreco()
    expect(screen.getByText('Face externa')).toBeTruthy()
    expect(screen.getByText('Face interna')).toBeTruthy()
  })

  it('o payload leva peças, perfil e o tipo da Telha Simples', async () => {
    const u = await ateOPreco()
    await u.click(screen.getByRole('button', { name: 'Adicionar produto' }))
    expect(adicionar).toHaveBeenCalledTimes(1)
    const payload = adicionar.mock.calls[0][0] as Record<string, unknown>
    expect(payload).toMatchObject({ produto_id: 'cumieira', medidas: [], quantidade_pecas: 12, tipo_telha: 'TELHA SIMPLES' })
    expect(payload.maquina).toMatch(/^TM\d/)
    expect(Number(payload.preco_metro)).toBeGreaterThan(0)
  })
})

describe('telha continua igual', () => {
  it('Item livre pede medidas e manda quantidade_pecas nula', async () => {
    const u = userEvent.setup()
    montar()
    await u.click(botao(/item livre/i))
    expect(screen.getByText('Medidas')).toBeTruthy()
    expect(screen.queryByLabelText('Quantidade de peças')).toBeNull()
  })
})

describe('lista do negócio', () => {
  it('🔴 peça aparece como "500 un × R$ 0,43/un", nunca em metros', () => {
    montar([
      {
        id: 'i1', produto_id: 'parafuso-costura', produtoNome: PARAFUSO.nome, descricao: null, acabamento: null,
        medidas: [], quantidade_m: 500, unidade: 'UN', preco_metro: 0.43, desconto_pct: 0, subtotal: 215,
        preco_cheio: 0.43, custo_liquido_m: 0.43, tipo_telha: null, maquina: null, espessura_mm: null,
        cor_interna: null, cor_externa: null, eletrostatica_superior: null, eletrostatica_inferior: null,
      },
    ])
    const t = (document.body.textContent ?? '').replace(/ /g, ' ')
    expect(t).toMatch(/500 un × R\$ 0,43\/un/)
    expect(t).not.toMatch(/500,00 m/)
  })
})
