// A TELA DO NEGÓCIO, RENDERIZADA E USADA DE VERDADE.
//
// 🔴 POR QUE EXISTE: em 18/08/2026 três defeitos graves passaram por revisão de
// código e só apareceram na tela — um deles era um filtro que destacava o item,
// mexia no contador e não filtrava nada. A regra da casa
// (`testar-no-navegador-antes-de-entregar.md`) manda ABRIR E USAR.
//
// Este arquivo não substitui o navegador — layout, colapso de altura e cor
// computada continuam pedindo olho. Ele cobre o que dá para provar sem sessão:
// a cascata é ANDADA clique a clique, como a vendedora anda, e no fim se
// pergunta o que a marcação REALMENTE mostra.
//
// O catálogo sai de `__fixtures__/motor.json`, tirado do cadastro real (nomes,
// códigos, as seis perfiladeiras). ⚠️ Os NÚMEROS ali são sintéticos de
// propósito: planilha de custo da Toledo não entra em repositório.

import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PainelNegocio } from './painel-negocio'
import { rotuloEtapa } from '@/domain/crm'
import motor from '../__fixtures__/motor.json'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

afterEach(cleanup)

const NEGOCIO = {
  id: 'neg-teste', etapa: 'ORCAMENTO' as const, temPedido: false, pedidoLiberado: false,
  origem: null, cidade: null, contatoNome: 'Contato', contatoTelefone: null,
  clienteNome: 'Cliente de teste', clienteTelefone: null, valorEstimado: null,
  previsaoFechamento: null, comNf: true,
  // Sem condição de cartão: estes testes andam a cascata de produto.
  tabelaPreco: null, cartaoParcelas: null, entradaCombinada: null,
}

function montar() {
  render(
    <PainelNegocio
      negocio={NEGOCIO} produtos={[]} catalogo={[]} matriz={[]}
      motor={motor as never} eletrostaticas={[]} coresBobina={[]}
      atividades={[]} ligacoes={[]} hoje="2026-08-18"
    />,
  )
}

const botao = (re: RegExp) =>
  screen.getAllByRole('button').find((b) => re.test(b.textContent ?? ''))! as HTMLButtonElement

/**
 * Anda a cascata do jeito que a vendedora anda: produto → perfil → espessura.
 * `tipo` é o rótulo do botão de telha; `duasFaces` diz se o teste espera dois
 * campos de cor ou um.
 */
async function ateAsCores(tipo: RegExp) {
  const u = userEvent.setup()
  montar()
  await u.click(botao(/item livre/i))
  await u.click(botao(tipo))
  // ⚠️ A PERFILADEIRA É ESCOLHIDA ENTRE AS QUE APARECEREM, não fixada.
  // Fixar a TM100/952 fazia o Termoforro falhar com zero campos de cor: ele só
  // existe na TM40/980, então o clique não pegava nada e a cascata parava — um
  // teste vermelho que acusava a tela por um defeito do próprio teste.
  const maquinas = screen.getAllByRole('button').filter((b) => /^TM\d/.test(b.textContent ?? ''))
  expect(maquinas.length).toBeGreaterThan(0)
  await u.click(maquinas[0])
  const eps = screen.getAllByRole('button').find((b) => /^\d+ mm$/.test(b.textContent ?? ''))
  if (eps) await u.click(eps)
  return u
}

/** Os selects que oferecem cor de chapa — os únicos com "Natural" na lista. */
const selectsDeCor = () =>
  screen.getAllByRole('combobox').filter((s) =>
    within(s).queryAllByRole('option').some((o) => /natural/i.test(o.textContent ?? '')),
  ) as HTMLSelectElement[]

// ── O GANHO DE UM ORÇAMENTO SEM PAPEL ────────────────────────────────────────
//
// 🔴 Cartão é sempre com papel (Kaique, call de 18/08/2026). O modal de Ganho é
// a porta mais usada para fechar a venda, e até 10/09 ele oferecia cartão em
// qualquer tabela — a regra estava escrita e ninguém a conferia.
describe('🔴 Ganho: cartão é sempre com papel', () => {
  async function abrirGanho(tabela: 'COM_NF' | 'SEM_NF') {
    const u = userEvent.setup()
    render(
      <PainelNegocio
        negocio={{ ...NEGOCIO, temPedido: true, valorEstimado: 10_000, comNf: tabela !== 'SEM_NF', tabelaPreco: tabela }}
        produtos={[]} catalogo={[]} matriz={[]}
        motor={motor as never} eletrostaticas={[]} coresBobina={[]}
        atividades={[]} ligacoes={[]} hoje="2026-08-18"
      />,
    )
    const ganho = screen.getAllByRole('button').find((b) => (b.textContent ?? '').trim() === rotuloEtapa('VENDIDO'))
    expect(ganho).toBeDefined()
    await u.click(ganho!)
    // Desde 15/09/2026 o Ganho pede o meio da entrada e o do SALDO separados; é
    // no saldo que o cartão entra.
    const forma = screen.getByRole('combobox', { name: /Meio do saldo/ }) as HTMLSelectElement
    return within(forma).getByRole('option', { name: /^Cartão/ }) as HTMLOptionElement
  }

  it('em orçamento sem papel, Cartão aparece desabilitado e o modal diz a regra', async () => {
    const cartao = await abrirGanho('SEM_NF')
    expect(cartao.disabled).toBe(true)
    expect(cartao.textContent).toBe('Cartão — só com papel')
    expect(document.body.textContent).toMatch(/Cartão é sempre com papel/)
  })

  it('em orçamento com papel, Cartão é escolhível e não há aviso', async () => {
    const cartao = await abrirGanho('COM_NF')
    expect(cartao.disabled).toBe(false)
    expect(cartao.textContent).toBe('Cartão')
    expect(document.body.textContent).not.toMatch(/Cartão é sempre com papel/)
  })
})

describe('cascata de cor — Telha Termoacústica (duas faces)', () => {
  it('🔴 as DUAS faces abrem em "Natural 0,40"', async () => {
    // O defeito que isto tranca: o select abria numa opção VAZIA rotulada
    // "Natural (sem pintura)". Existem TRÊS naturais (0,40 / 0,50 / 0,65) com
    // preço de chapa diferente — a tela não dizia qual estava no orçamento.
    await ateAsCores(/^Termoac/i)
    const cores = selectsDeCor()
    expect(cores).toHaveLength(2) // interna + externa
    for (const s of cores) {
      expect(s.value).toBe('Natural 0,40')
      // `value` bater com uma <option> REAL é o que separa "selecionado" de
      // "o navegador desenhou a primeira da lista".
      const op = within(s).getByRole('option', { name: 'Natural 0,40' }) as HTMLOptionElement
      expect(op.selected).toBe(true)
    }
  })

  it('o rótulo "Natural (sem pintura)" saiu da tela', async () => {
    await ateAsCores(/^Termoac/i)
    expect(screen.queryByText(/sem pintura/i)).toBeNull()
  })

  it('nenhum campo de cor guarda opção vazia', async () => {
    // A opção vazia era a selecionada por padrão. Se voltasse, voltaria junto o
    // estado em que a tela não diz qual chapa está no preço.
    await ateAsCores(/^Termoac/i)
    for (const s of selectsDeCor()) {
      const vazias = within(s).getAllByRole('option').filter((o) => (o as HTMLOptionElement).value === '')
      expect(vazias).toHaveLength(0)
    }
  })

  it('as sete outras cores continuam à mão para trocar', async () => {
    // "vai ter a zero ponto cinquenta zero meia cinco branco preto cerâmica
    // amadeirado e grafite" (Rodrigo, 18/08/2026).
    await ateAsCores(/^Termoac/i)
    const nomes = within(selectsDeCor()[0]).getAllByRole('option').map((o) => o.textContent)
    for (const c of ['Natural 0,50', 'Natural 0,65', 'Branco', 'Preto', 'Cerâmica', 'Amadeirado', 'Grafite']) {
      expect(nomes).toContain(c)
    }
  })

  it('trocar a cor externa não arrasta a interna junto', async () => {
    // Os dois campos compartilham `corPadrao`. Se um passasse a espelhar o
    // outro, a telha sairia pintada dos dois lados sem ninguém pedir — e o
    // preço subiria calado.
    const u = await ateAsCores(/^Termoac/i)
    const [interna, externa] = selectsDeCor()
    await u.selectOptions(externa, 'Branco')
    expect(externa.value).toBe('Branco')
    expect(interna.value).toBe('Natural 0,40')
  })
})

describe('cascata de cor — telhas de uma face', () => {
  it('Semitermo mostra UM campo de cor, e ele abre em Natural 0,40', async () => {
    // 🔴 Aqui morava um erro de R$ 16,59/m: a telha de uma face mostrava dois
    // campos e o preço saía do INTERNO, escondido. O campo some; o padrão fica.
    await ateAsCores(/^Semitermo/i)
    const cores = selectsDeCor()
    expect(cores).toHaveLength(1)
    expect(cores[0].value).toBe('Natural 0,40')
  })

  it('Simples idem — uma face só, já em Natural 0,40', async () => {
    await ateAsCores(/^Simples/i)
    const cores = selectsDeCor()
    expect(cores).toHaveLength(1)
    expect(cores[0].value).toBe('Natural 0,40')
  })
})

describe('cascata de cor — Termoforro', () => {
  it('duas faces, ambas em Natural 0,40', async () => {
    await ateAsCores(/^Termoforro/i)
    const cores = selectsDeCor()
    expect(cores).toHaveLength(2)
    for (const s of cores) expect(s.value).toBe('Natural 0,40')
  })
})

// ─────────────────────────────────────────────────────────────────────────────

/**
 * A JANELA DE EDITAR PRODUTO.
 *
 * 🔴 Rodrigo, 19/08/2026, com print: "quando clico em EDITAR tá meio quebrado e
 * não aparecem botões de salvar". Não era estilo — era tarefa bloqueada. A
 * janela não tinha altura máxima nem rolagem, então o formulário da cascata
 * sangrava para fora da tela e o botão de confirmar ficava num lugar onde
 * ninguém alcançava. Item lançado errado não podia ser corrigido.
 *
 * jsdom não mede pixel, então o que se trava aqui é o que sobrevive sem layout:
 * a janela é um diálogo de verdade e a ação de confirmar EXISTE e está LIGADA ao
 * formulário certo. A altura, a rolagem e o rodapé firme foram medidos no
 * navegador (`.harness/`), e estão anotados no comentário do `Modal`.
 */
const PRODUTO_NA_LISTA = {
  id: 'item-1', produto_id: null, produtoNome: 'Telha Termo', descricao: null,
  acabamento: 'Natural 0,40 / Natural 0,40 · 50 mm', medidas: [],
  quantidade_m: 90, preco_metro: 73.4, desconto_pct: 0, subtotal: 6606,
  tipo_telha: 'TELHA TERMO', maquina: 'TM25/1020', espessura_mm: 50,
  cor_interna: 'Natural 0,40', cor_externa: 'Natural 0,40',
  eletrostatica_superior: null, eletrostatica_inferior: null,
}

describe('janela de editar produto', () => {
  async function abrir() {
    const u = userEvent.setup()
    render(
      <PainelNegocio
        negocio={NEGOCIO} produtos={[PRODUTO_NA_LISTA as never]} catalogo={[]} matriz={[]}
        motor={motor as never} eletrostaticas={[]} coresBobina={[]}
        atividades={[]} ligacoes={[]} hoje="2026-08-18"
      />,
    )
    await u.click(screen.getByRole('button', { name: /^Editar$/ }))
    return u
  }

  it('🔴 abre com o botão de SALVAR à vista — o defeito de 19/08', async () => {
    await abrir()
    const janela = screen.getByRole('dialog')
    expect(within(janela).getByRole('button', { name: /salvar produto/i })).toBeDefined()
  })

  it('o botão do rodapé está LIGADO ao formulário que ele submete', async () => {
    // O botão vive FORA da tag <form> (é rodapé fixo da janela) e chega lá pelo
    // atributo `form`. Se o id mudar de um lado só, o clique não submete nada e
    // a tela fica muda — falha silenciosa, a pior delas.
    await abrir()
    const janela = screen.getByRole('dialog')
    const salvar = within(janela).getByRole('button', { name: /salvar produto/i })
    const idDoForm = salvar.getAttribute('form')
    expect(idDoForm).toBeTruthy()
    const form = document.getElementById(idDoForm!)
    expect(form?.tagName).toBe('FORM')
  })

  it('é um diálogo de verdade — com rótulo e modal para leitor de tela', async () => {
    await abrir()
    const janela = screen.getByRole('dialog')
    expect(janela.getAttribute('aria-modal')).toBe('true')
    const rotulo = document.getElementById(janela.getAttribute('aria-labelledby') ?? '')
    expect(rotulo?.textContent).toBe('Editar produto')
  })

  it('dá para desistir: tem Cancelar e um X de fechar', async () => {
    await abrir()
    const janela = screen.getByRole('dialog')
    expect(within(janela).getByRole('button', { name: /cancelar/i })).toBeDefined()
    expect(within(janela).getByRole('button', { name: /fechar/i })).toBeDefined()
  })

  it('a cascata abre SEMEADA com o item, não em branco', async () => {
    // O item já é uma Telha Termo TM25/1020 de 50 mm: reabrir a edição tem que
    // trazer isso marcado. Formulário em branco fazia a vendedora reconstruir a
    // telha do zero para mudar uma medida.
    await abrir()
    const janela = screen.getByRole('dialog')
    const cores = within(janela).getAllByRole('combobox')
      .filter((s) => within(s).queryAllByRole('option').some((o) => /natural/i.test(o.textContent ?? '')))
    expect(cores.length).toBeGreaterThan(0)
    for (const s of cores) expect((s as HTMLSelectElement).value).toBe('Natural 0,40')
  })
})

// ── A VENDA FECHADA NÃO SE REESCREVE, E A TELA MOSTRA ISSO ───────────────────
//
// 🔴 24/08/2026, Rodrigo: "Hoje está sendo vendido a cem reais o metro. Amanhã
// teve aumento de trinta por cento no aço... os que foram vendidos hoje têm que
// ficar amarrados que foi vendido a cem. No sistema deles, mudavam o valor de um
// insumo e todas as vendas anteriores mudavam junto. Isso não pode acontecer."
//
// O preço vendido já era coluna gravada. O que faltava era a porta: quatro ações
// do CRM reescreviam o item do negócio sem perguntar se ele já tinha virado
// pedido LIBERADO — e a pior delas, a troca C/Papel ↔ S/Papel, REPRECIFICA tudo
// pela régua de hoje.
//
// O servidor recusa (`travaDaVenda`). Aqui se prova que a TELA também para de
// oferecer — porque botão que existe e dá erro é pior que botão que não existe.
describe('venda liberada trava os itens', () => {
  const PRODUTO = {
    id: 'item-1', produto_id: null, produtoNome: 'Telha Termo', descricao: null,
    acabamento: 'Natural 0,40 / Natural 0,40 · 50 mm · TM25/1020',
    // DOIS lotes, como no print de 24/08 — é com dois que o separador importa.
    medidas: [
      { quantidade: 6, comprimento_m: 7, pingadeira: false, pingadeira_tamanho_cm: null },
      { quantidade: 10, comprimento_m: 4, pingadeira: false, pingadeira_tamanho_cm: null },
    ],
    quantidade_m: 82, preco_metro: 73.4, desconto_pct: 0, preco_cheio: 73.4, subtotal: 6606,
    tipo_telha: 'TELHA TERMO', maquina: 'TM25/1020', espessura_mm: 50,
    cor_interna: 'Natural 0,40', cor_externa: 'Natural 0,40',
    eletrostatica_superior: null, eletrostatica_inferior: null,
  }

  function montarCom(pedidoLiberado: boolean) {
    render(
      <PainelNegocio
        negocio={{ ...NEGOCIO, etapa: 'VENDIDO' as const, temPedido: true, pedidoLiberado }}
        produtos={[PRODUTO as never]} catalogo={[]} matriz={[]}
        motor={motor as never} eletrostaticas={[]} coresBobina={[]}
        atividades={[]} ligacoes={[]} hoje="2026-08-24"
      />,
    )
  }

  it('🔴 liberado: Editar, Remover e a troca de tabela ficam DESABILITADOS', () => {
    montarCom(true)
    expect(botao(/^Editar$/).disabled).toBe(true)
    expect(botao(/^Remover$/).disabled).toBe(true)
    // A troca de tabela é a mais perigosa: ela reprecifica pela régua de hoje.
    expect(botao(/C\/ Papel/).disabled).toBe(true)
    expect(botao(/S\/ Papel/).disabled).toBe(true)
  })

  it('🔴 liberado: some o formulário de adicionar produto', () => {
    montarCom(true)
    expect(screen.queryByText(/adicionar medida/i)).toBeNull()
    expect(screen.getAllByRole('button').some((b) => /Adicionar produto/i.test(b.textContent ?? ''))).toBe(false)
  })

  it('🔴 liberado: a tela DIZ por que, não só desabilita', () => {
    montarCom(true)
    const naTela = document.body.textContent ?? ''
    // O texto EXATO do bloco de produtos. Não vale casar com "Venda fechada",
    // que é o aviso do FUNIL logo acima e já existia antes desta trava — a
    // asserção passaria sem a mudança e o teste não provaria nada.
    expect(naTela).toMatch(/Itens e preços travados/i)
    expect(naTela).toMatch(/mesmo que o custo mude depois/i)
  })

  // O contraste que faz o teste valer: com os MESMOS produtos e a MESMA etapa,
  // só trocando `pedidoLiberado`, tudo volta a ser editável. Sem esta metade, um
  // bug que desabilitasse o painel inteiro passaria verde.
  it('NÃO liberado: continua tudo editável — é o trabalho da vendedora', () => {
    montarCom(false)
    expect(botao(/^Editar$/).disabled).toBe(false)
    expect(botao(/^Remover$/).disabled).toBe(false)
    expect(botao(/C\/ Papel/).disabled).toBe(false)
    expect(document.body.textContent ?? '').not.toMatch(/Itens e preços travados/i)
    expect(screen.getAllByRole('button').some((b) => /Adicionar produto/i.test(b.textContent ?? ''))).toBe(true)
  })
})

// ── DOIS LOTES TÊM QUE PARECER DUAS COISAS ──────────────────────────────────
//
// 🔴 Rodrigo, 24/08/2026, sobre a linha `6 × 7,00 m · 10 × 4,00 m` no orçamento:
// "tem um pontinho muito discreto... tem que distinguir bem uma telha da outra".
//
// O `·` fazia dois trabalhos na mesma linha de produto: separava os ATRIBUTOS de
// uma telha (EPS 30 mm · cor Natural) e separava LOTES DIFERENTES. Mesmo sinal
// para "e também" e para "outra coisa" — e um lote inteiro passava batido.
describe('a linha de medidas separa um lote do outro', () => {
  const DOIS_LOTES = {
    id: 'item-1', produto_id: null, produtoNome: 'Telha Termo', descricao: null,
    acabamento: 'Natural 0,40 / Natural 0,40 · 50 mm · TM25/1020',
    medidas: [
      { quantidade: 6, comprimento_m: 7, pingadeira: false, pingadeira_tamanho_cm: null },
      { quantidade: 10, comprimento_m: 4, pingadeira: false, pingadeira_tamanho_cm: null },
    ],
    quantidade_m: 82, preco_metro: 73.4, desconto_pct: 0, preco_cheio: 73.4, subtotal: 6018.8,
    tipo_telha: 'TELHA TERMO', maquina: 'TM25/1020', espessura_mm: 50,
    cor_interna: 'Natural 0,40', cor_externa: 'Natural 0,40',
    eletrostatica_superior: null, eletrostatica_inferior: null,
  }

  function montar() {
    render(
      <PainelNegocio
        negocio={NEGOCIO} produtos={[DOIS_LOTES as never]} catalogo={[]} matriz={[]}
        motor={motor as never} eletrostaticas={[]} coresBobina={[]}
        atividades={[]} ligacoes={[]} hoje="2026-08-24"
      />,
    )
  }

  it('🔴 a linha sai com BARRA entre os lotes', () => {
    montar()
    // O matcher normaliza espaço (inclusive nbsp), então aqui é um espaço só —
    // o respiro de verdade é o `\u00A0`, travado em `medidas-texto.test.ts`.
    // Em mm desde 15/09/2026 ("Qtd: 10 x Tam: 5,000 mm").
    expect(screen.getByText('Qtd: 6 x Tam: 7.000 mm | Qtd: 10 x Tam: 4.000 mm')).toBeTruthy()
  })

  it('🔴 e NÃO com o pontinho que ninguém via', () => {
    montar()
    const linha = [...document.querySelectorAll('p')].find((p) => /7\.000 mm/.test(p.textContent ?? ''))!
    expect(linha.textContent).not.toContain('·')
  })

  // A outra metade: o `·` continua certo onde separa pedaços de UMA telha só.
  // Trocar tudo por barra teria matado a distinção que a linha de cima criou.
  it('o acabamento (atributos de uma telha só) mantém o ponto', () => {
    montar()
    expect(document.body.textContent).toContain('Natural 0,40 / Natural 0,40 · 50 mm · TM25/1020')
  })
})
