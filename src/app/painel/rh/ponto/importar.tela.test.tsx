// A TELA DE IMPORTAÇÃO DE PONTO, USADA DE VERDADE.
//
// 🔴 Rodrigo, 07/09/2026: fluxo de DOIS PASSOS, nunca um só — escolher o
// arquivo só mostra a prévia; importar exige um segundo clique. Estes testes
// andam esse caminho como quem usa: escolhe o arquivo, olha o que a prévia
// diz sobre quem casou e quem não, só então confirma — e verificam que o
// botão de confirmar fica realmente desabilitado quando não há o que
// importar, não só visualmente cinza.
//
// A action é server-side; aqui só interessa o que a tela faz com o que ela
// devolve (ver o mesmo padrão em `condicao-cartao-orcamento.tela.test.tsx`).

import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ImportarAFD } from './importar'
import type { PreviaImportacao, ResultadoImportacao } from './actions'

const { previsualizarAFD, confirmarImportacao } = vi.hoisted(() => ({
  previsualizarAFD: vi.fn(),
  confirmarImportacao: vi.fn(),
}))
vi.mock('./actions', () => ({ previsualizarAFD, confirmarImportacao }))

afterEach(() => {
  cleanup()
  // Os mocks são compartilhados entre os `it` (declarados uma vez via
  // `vi.hoisted`) — sem limpar, a contagem de chamadas de um teste vaza para
  // o próximo e `toHaveBeenCalledTimes(1)` mente.
  vi.clearAllMocks()
})

const lido = () => (document.body.textContent ?? '').replace(/\s+/g, ' ')
const botaoConfirmar = () => screen.getByRole('button', { name: /confirmar importação/i }) as HTMLButtonElement

const PREVIA_BASE: PreviaImportacao = {
  ok: true,
  arquivoNome: 'relogio.afd',
  leiaute: 'P671',
  tipoDocumento: 'CPF',
  primeiroDia: '2026-07-01',
  ultimoDia: '2026-07-31',
  totalMarcacoes: 194,
  casamentos: [
    { documento: '01234567890', status: 'CASADO', funcionarioId: 'f1', funcionarioNome: 'Kaique', marcacoes: 88, candidatos: [] },
    { documento: '02234567890', status: 'CASADO', funcionarioId: 'f2', funcionarioNome: 'Marcos', marcacoes: 90, candidatos: [] },
    { documento: '03234567890', status: 'NAO_ENCONTRADO', funcionarioId: null, funcionarioNome: null, marcacoes: 4, candidatos: [] },
    {
      documento: '04234567890',
      status: 'AMBIGUO',
      funcionarioId: null,
      funcionarioNome: null,
      marcacoes: 12,
      candidatos: [
        { id: 'f3', nome: 'José da Silva' },
        { id: 'f4', nome: 'José da Silva Neto' },
      ],
    },
  ],
  resumo: { casados: 2, naoEncontrados: 1, ambiguos: 1, marcacoesCasadas: 178, marcacoesOrfas: 16, podeImportar: true },
  // Base sem duplicata — `marcacoesAGravar` bate com `resumo.marcacoesCasadas`.
  marcacoesAGravar: 178,
  marcacoesDuplicadas: 0,
  problemas: ['Linha 214: NSR 190 vem depois de 210 — o arquivo não está ordenado.'],
}

/** Um AFD sintético qualquer — o CONTEÚDO não importa aqui, `lerAFD` está mockado por trás da action. */
function arquivoAfd(nome = 'relogio.afd') {
  return new File(['0000000001100000000000000            TOLEDO METAIS'], nome, { type: 'text/plain' })
}

async function escolherArquivo(nome = 'relogio.afd') {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  await userEvent.upload(input, arquivoAfd(nome))
}

describe('antes de qualquer arquivo, não existe botão de confirmar', () => {
  it('🔴 sem prévia, não há como pular direto para importar', () => {
    render(<ImportarAFD />)
    expect(screen.queryByRole('button', { name: /confirmar importação/i })).toBeNull()
    expect(screen.getByLabelText(/arquivo afd do relógio de ponto/i)).not.toBeNull()
  })
})

describe('escolher o arquivo só mostra a prévia — não grava nada', () => {
  it('mostra o leiaute por extenso, o período e quem casou', async () => {
    previsualizarAFD.mockResolvedValueOnce(PREVIA_BASE)
    render(<ImportarAFD />)
    await escolherArquivo()

    await waitFor(() => botaoConfirmar())
    expect(confirmarImportacao).not.toHaveBeenCalled()

    const t = lido()
    // 🔴 por extenso — "P671" sozinho não diria nada a quem não decorou o
    // número da portaria, e é a defesa contra ler a data pelo leiaute errado.
    expect(t).toMatch(/Portaria 671\/2021/)
    expect(t).toMatch(/01\/07\/2026 a 31\/07\/2026/)
    expect(t).toMatch(/Arquivo:\s*relogio\.afd/)
  })

  it('🔴 cada NAO_ENCONTRADO e AMBIGUO aparece NOMINALMENTE, não só num contador', async () => {
    previsualizarAFD.mockResolvedValueOnce(PREVIA_BASE)
    render(<ImportarAFD />)
    await escolherArquivo()
    await waitFor(() => botaoConfirmar())

    const t = lido()
    expect(t).toMatch(/03234567890/)
    expect(t).toMatch(/4 marcações/)
    expect(t).toMatch(/04234567890/)
    expect(t).toMatch(/12 marcações/)
    // o AMBIGUO mostra COM QUEM ele empatou, para quem decide não confiar cego
    expect(t).toMatch(/José da Silva.*José da Silva Neto/)
  })

  it('mostra os problemas do parser com o número da linha', async () => {
    previsualizarAFD.mockResolvedValueOnce(PREVIA_BASE)
    render(<ImportarAFD />)
    await escolherArquivo()
    await waitFor(() => botaoConfirmar())
    expect(lido()).toMatch(/Linha 214: NSR 190 vem depois de 210/)
  })

  it('🔴 sem duplicata no arquivo, a promessa usa o número deduplicado e não menciona duplicata', async () => {
    // `marcacoesAGravar` bate com `resumo.marcacoesCasadas` — não há o que avisar.
    previsualizarAFD.mockResolvedValueOnce(PREVIA_BASE)
    render(<ImportarAFD />)
    await escolherArquivo()
    await waitFor(() => botaoConfirmar())

    const t = lido()
    expect(t).toMatch(/178 marcações serão gravadas/)
    expect(t).not.toMatch(/duplicata/)
  })

  it('🔴 ACHADO DA REVISÃO FINAL: arquivo com duplicata anuncia o número JÁ DEDUPLICADO, não o bruto de `resumo.marcacoesCasadas`', async () => {
    // Sem isto, a prévia prometia 178 (bruto) e o card de resultado, depois de
    // confirmar, só fechava 175 (`gravadas + jaExistiam`) — os dois números
    // nunca se falavam, e nada na tela explicava a diferença.
    previsualizarAFD.mockResolvedValueOnce({
      ...PREVIA_BASE,
      marcacoesAGravar: 175,
      marcacoesDuplicadas: 3,
    })
    render(<ImportarAFD />)
    await escolherArquivo()
    await waitFor(() => botaoConfirmar())

    const t = lido()
    expect(t).toMatch(/175 marcações serão gravadas/)
    expect(t).not.toMatch(/178 marcações serão gravadas/)
    expect(t).toMatch(/3 eram duplicatas da mesma batida dentro do próprio arquivo/)
  })

  it('previsualizarAFD recebe FormData com o arquivo no campo "arquivo"', async () => {
    previsualizarAFD.mockResolvedValueOnce(PREVIA_BASE)
    render(<ImportarAFD />)
    await escolherArquivo('ponto-setembro.afd')
    await waitFor(() => expect(previsualizarAFD).toHaveBeenCalledTimes(1))

    const formData = previsualizarAFD.mock.calls[0][0] as FormData
    expect(formData).toBeInstanceOf(FormData)
    expect((formData.get('arquivo') as File).name).toBe('ponto-setembro.afd')
  })
})

describe('🔴 o botão de confirmar reflete `podeImportar`, não só ter uma prévia', () => {
  it('nenhum casamento — o botão fica desabilitado e a tela explica por quê', async () => {
    previsualizarAFD.mockResolvedValueOnce({
      ...PREVIA_BASE,
      casamentos: PREVIA_BASE.casamentos.map((c) => ({ ...c, status: 'NAO_ENCONTRADO', funcionarioId: null, funcionarioNome: null })),
      resumo: { casados: 0, naoEncontrados: 4, ambiguos: 0, marcacoesCasadas: 0, marcacoesOrfas: 194, podeImportar: false },
      marcacoesAGravar: 0,
      marcacoesDuplicadas: 0,
    })
    render(<ImportarAFD />)
    await escolherArquivo()

    await waitFor(() => botaoConfirmar())
    expect(botaoConfirmar().disabled).toBe(true)
    expect(lido()).toMatch(/Nenhum documento do arquivo bate com o cadastro/)
  })

  it('arquivo que não é AFD — mostra erro, e não existe botão de confirmar', async () => {
    previsualizarAFD.mockResolvedValueOnce({
      ok: false,
      erro: 'Não reconheci este arquivo como AFD (nem Portaria 671, nem 1510).',
      arquivoNome: 'planilha.txt',
      leiaute: null,
      tipoDocumento: null,
      primeiroDia: null,
      ultimoDia: null,
      totalMarcacoes: 0,
      casamentos: [],
      resumo: { casados: 0, naoEncontrados: 0, ambiguos: 0, marcacoesCasadas: 0, marcacoesOrfas: 0, podeImportar: false },
      marcacoesAGravar: 0,
      marcacoesDuplicadas: 0,
      problemas: [],
    } satisfies PreviaImportacao)
    render(<ImportarAFD />)
    await escolherArquivo('planilha.txt')

    await waitFor(() => expect(lido()).toMatch(/Não reconheci este arquivo como AFD/))
    expect(screen.queryByRole('button', { name: /confirmar importação/i })).toBeNull()
    // 🔴 mesmo dando erro, a tela continua dizendo QUAL arquivo foi tentado —
    // sem isso "Nenhum arquivo escolhido" (texto nativo do input, que este
    // componente limpa de propósito) ficaria mentindo ao lado do erro.
    expect(lido()).toMatch(/Arquivo:\s*planilha\.txt/)
  })
})

describe('confirmar refaz a pergunta ao servidor — o navegador não manda o casamento pronto', () => {
  it('🔴 confirmarImportacao recebe só {arquivoNome, conteudo}, nunca os casamentos calculados', async () => {
    previsualizarAFD.mockResolvedValueOnce(PREVIA_BASE)
    confirmarImportacao.mockResolvedValueOnce({ ok: true, gravadas: 178, jaExistiam: 0, orfas: 16, importacaoId: 'imp-1' } satisfies ResultadoImportacao)
    const u = userEvent.setup()
    render(<ImportarAFD />)
    await escolherArquivo()
    await waitFor(() => expect(botaoConfirmar().disabled).toBe(false))

    await u.click(botaoConfirmar())

    await waitFor(() => expect(confirmarImportacao).toHaveBeenCalledTimes(1))
    const payload = confirmarImportacao.mock.calls[0][0]
    expect(Object.keys(payload).sort()).toEqual(['arquivoNome', 'conteudo'])
    expect(payload.arquivoNome).toBe('relogio.afd')
    expect(typeof payload.conteudo).toBe('string')
  })

  it('depois de confirmar, mostra gravadas/já existiam/órfãs — e o botão de confirmar some', async () => {
    previsualizarAFD.mockResolvedValueOnce(PREVIA_BASE)
    confirmarImportacao.mockResolvedValueOnce({ ok: true, gravadas: 178, jaExistiam: 5, orfas: 16, importacaoId: 'imp-1' } satisfies ResultadoImportacao)
    const u = userEvent.setup()
    render(<ImportarAFD />)
    await escolherArquivo()
    await waitFor(() => expect(botaoConfirmar().disabled).toBe(false))
    await u.click(botaoConfirmar())

    await waitFor(() => expect(lido()).toMatch(/Importação concluída/))
    const t = lido()
    expect(t).toMatch(/Gravadas.*178/)
    expect(t).toMatch(/Já existiam.*5/)
    expect(t).toMatch(/Órfãs.*16/)
    expect(screen.queryByRole('button', { name: /confirmar importação/i })).toBeNull()
  })

  it('🔴 "Importar outro arquivo" volta ao estado inicial, sem prévia nem resultado anterior', async () => {
    previsualizarAFD.mockResolvedValueOnce(PREVIA_BASE)
    confirmarImportacao.mockResolvedValueOnce({ ok: true, gravadas: 178, jaExistiam: 0, orfas: 16, importacaoId: 'imp-1' } satisfies ResultadoImportacao)
    const u = userEvent.setup()
    render(<ImportarAFD />)
    await escolherArquivo()
    await waitFor(() => expect(botaoConfirmar().disabled).toBe(false))
    await u.click(botaoConfirmar())
    await waitFor(() => screen.getByRole('button', { name: /importar outro arquivo/i }))

    await u.click(screen.getByRole('button', { name: /importar outro arquivo/i }))

    const t = lido()
    expect(t).not.toMatch(/Importação concluída/)
    expect(t).not.toMatch(/Portaria 671/)
    expect(screen.queryByRole('button', { name: /confirmar importação/i })).toBeNull()
  })

  it('resultado com erro do servidor mostra a mensagem, sem fingir sucesso', async () => {
    previsualizarAFD.mockResolvedValueOnce(PREVIA_BASE)
    confirmarImportacao.mockResolvedValueOnce({
      ok: false,
      erro: 'Erro ao gravar as marcações: conexão perdida.',
      gravadas: 0,
      jaExistiam: 0,
      orfas: 16,
      importacaoId: 'imp-1',
    } satisfies ResultadoImportacao)
    const u = userEvent.setup()
    render(<ImportarAFD />)
    await escolherArquivo()
    await waitFor(() => expect(botaoConfirmar().disabled).toBe(false))
    await u.click(botaoConfirmar())

    await waitFor(() => expect(lido()).toMatch(/Erro ao gravar as marcações: conexão perdida\./))
    expect(lido()).not.toMatch(/Importação concluída/)
  })
})

describe('🔴 ACHADO DA REVISÃO FINAL: a promise da server action REJEITAR não pode travar a tela para sempre', () => {
  it('previsualizarAFD rejeitando sai de "Lendo…", mostra erro de conexão e libera escolher outro arquivo', async () => {
    previsualizarAFD.mockRejectedValueOnce(new Error('Failed to fetch'))
    render(<ImportarAFD />)
    await escolherArquivo()

    // Sem o try/catch, a tela ficaria presa aqui para sempre.
    await waitFor(() => expect(lido()).toMatch(/Não consegui falar com o servidor/))
    expect(lido()).not.toMatch(/Lendo/)
    expect(screen.queryByRole('button', { name: /confirmar importação/i })).toBeNull()
    // O input volta a ficar habilitado — nada ficou "carregando" escondido.
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    expect(input.disabled).toBe(false)
  })

  it('confirmarImportacao rejeitando sai de "Importando…" com mensagem que não afirma sucesso nem fracasso da gravação', async () => {
    previsualizarAFD.mockResolvedValueOnce(PREVIA_BASE)
    confirmarImportacao.mockRejectedValueOnce(new Error('Failed to fetch'))
    const u = userEvent.setup()
    render(<ImportarAFD />)
    await escolherArquivo()
    await waitFor(() => expect(botaoConfirmar().disabled).toBe(false))

    await u.click(botaoConfirmar())

    await waitFor(() => expect(lido()).toMatch(/Não recebi confirmação do servidor/))
    expect(lido()).not.toMatch(/Importando/)
    expect(lido()).not.toMatch(/Importação concluída/)
    // A tela avisa para CONFERIR, nunca finge saber se a gravação aconteceu.
    expect(lido()).toMatch(/Confira a lista de importações/)
    // `resultado` continua `null` (nunca chegou resposta) — o botão volta a
    // ficar disponível para tentar de novo, em vez de sumir como sumiria se a
    // tela achasse (sem provas) que a importação tinha terminado.
    expect(botaoConfirmar().disabled).toBe(false)
  })
})
