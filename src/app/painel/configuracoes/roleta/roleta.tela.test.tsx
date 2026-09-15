// A TELA DA ROLETA, USADA DE VERDADE — o que o Kaique vê e o que cada clique faz
// (Rodrigo, 14/09/2026: "deixa visual a configuração da roleta, pro Kaique poder alterar").

import { describe, it, expect, afterEach, vi, beforeEach } from 'vitest'
import { render, screen, cleanup, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const acoes = vi.hoisted(() => ({
  definirModoRoleta: vi.fn(),
  alternarNaRoleta: vi.fn(),
  moverNaRoleta: vi.fn(),
  passarAVez: vi.fn(),
  conectarWhatsappRoleta: vi.fn(),
  situacaoWhatsappRoleta: vi.fn(),
  desconectarWhatsappRoleta: vi.fn(),
}))
const refresh = vi.hoisted(() => vi.fn())
vi.mock('./actions', () => acoes)
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))

import { RoletaVisual } from './roleta-visual'
import { ConexaoWhatsapp } from './conexao-whatsapp'

const fila = [
  { id: 'ana', nome: 'Ana', hoje: 2, semana: 9 },
  { id: 'bia', nome: 'Bia', hoje: 1, semana: 7 },
  { id: 'cris', nome: 'Cris', hoje: 0, semana: 8 },
]
const fora = [{ id: 'dani', nome: 'Dani', hoje: 0, semana: 0 }]

beforeEach(() => {
  for (const f of Object.values(acoes)) f.mockReset().mockResolvedValue({ ok: true })
  refresh.mockReset()
})
afterEach(cleanup)

describe('🔴 a roleta visual', () => {
  it('mostra a fila na ordem, quem é a próxima (o único ouro) e quantos leads cada uma recebeu', () => {
    render(<RoletaVisual modo="LIGADA" fila={fila} fora={fora} proximaId="bia" whatsappConectado />)
    const itens = within(screen.getByRole('list', { name: 'Ordem da roleta' })).getAllByRole('listitem')
    expect(itens.map((li) => li.textContent?.match(/Ana|Bia|Cris/)?.[0])).toEqual(['Ana', 'Bia', 'Cris'])
    expect(itens[1].dataset.proxima).toBe('sim')
    expect(screen.getAllByText('Próxima da vez')).toHaveLength(1)
    expect(itens[0].textContent).toMatch(/Hoje: 2 · 7 dias: 9 recebidos/)
  })

  it('cada botão chama a sua ação — tirar, subir, passar a vez, colocar quem está fora', async () => {
    const u = userEvent.setup()
    render(<RoletaVisual modo="LIGADA" fila={fila} fora={fora} proximaId="bia" whatsappConectado />)
    const itens = within(screen.getByRole('list', { name: 'Ordem da roleta' })).getAllByRole('listitem')

    await u.click(within(itens[2]).getByRole('button', { name: 'Tirar' }))
    expect(acoes.alternarNaRoleta).toHaveBeenCalledWith('cris', false)

    await u.click(screen.getByRole('button', { name: 'Subir Cris' }))
    expect(acoes.moverNaRoleta).toHaveBeenCalledWith('cris', -1)

    await u.click(within(itens[0]).getByRole('button', { name: 'É a próxima' }))
    expect(acoes.passarAVez).toHaveBeenCalledWith('ana')

    await u.click(screen.getByRole('button', { name: '+ Dani' }))
    expect(acoes.alternarNaRoleta).toHaveBeenCalledWith('dani', true)
    await waitFor(() => expect(refresh).toHaveBeenCalled())
  })

  it('a primeira não sobe, a última não desce, e a próxima não tem "É a próxima"', () => {
    render(<RoletaVisual modo="LIGADA" fila={fila} fora={[]} proximaId="bia" whatsappConectado />)
    expect(screen.getByRole('button', { name: 'Subir Ana' })).toHaveProperty('disabled', true)
    expect(screen.getByRole('button', { name: 'Descer Cris' })).toHaveProperty('disabled', true)
    const itens = within(screen.getByRole('list', { name: 'Ordem da roleta' })).getAllByRole('listitem')
    expect(within(itens[1]).queryByRole('button', { name: 'É a próxima' })).toBeNull()
  })

  it('🔴 sem WhatsApp conectado, não dá para testar nem ligar — só desligada', () => {
    render(<RoletaVisual modo="DESLIGADA" fila={fila} fora={[]} proximaId="ana" whatsappConectado={false} />)
    expect(screen.getByRole('radio', { name: 'Ligada' })).toHaveProperty('disabled', true)
    expect(screen.getByRole('radio', { name: 'Modo teste' })).toHaveProperty('disabled', true)
    expect(screen.getByRole('radio', { name: 'Desligada' }).getAttribute('aria-checked')).toBe('true')
  })

  it('🔴 ligar pede confirmação — e cancelar não liga', async () => {
    const u = userEvent.setup()
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    render(<RoletaVisual modo="TESTE" fila={fila} fora={[]} proximaId="ana" whatsappConectado />)
    await u.click(screen.getByRole('radio', { name: 'Ligada' }))
    expect(acoes.definirModoRoleta).not.toHaveBeenCalled()
    await u.click(screen.getByRole('radio', { name: 'Ligada' }))
    expect(acoes.definirModoRoleta).toHaveBeenCalledWith('LIGADA')
    confirmar.mockRestore()
  })

  it('o erro do servidor aparece na tela', async () => {
    const u = userEvent.setup()
    acoes.definirModoRoleta.mockResolvedValue({ ok: false, erro: 'Conecte o WhatsApp antes de ligar a roleta.' })
    render(<RoletaVisual modo="DESLIGADA" fila={fila} fora={[]} proximaId="ana" whatsappConectado />)
    await u.click(screen.getByRole('radio', { name: 'Modo teste' }))
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'Conecte o WhatsApp antes de ligar a roleta.')
  })
})

describe('🔴 o WhatsApp da roleta', () => {
  it('conectado: mostra o número e oferece desconectar', () => {
    render(<ConexaoWhatsapp inicial={{ estado: 'conectado', numero: '551938432616', qr: null }} erroInicial={null} contaConfigurada />)
    expect(screen.getByText(/Conectado/).textContent).toMatch(/\(19\) 3843-2616/)
    expect(screen.getByRole('button', { name: 'Desconectar' })).toBeTruthy()
  })

  it('desconectado: conectar gera o QR e mostra o passo a passo', async () => {
    const u = userEvent.setup()
    acoes.conectarWhatsappRoleta.mockResolvedValue({ ok: true, estado: 'desconectado', numero: null, qr: 'data:image/png;base64,AAA' })
    render(<ConexaoWhatsapp inicial={{ estado: 'sem_instancia', numero: null, qr: null }} erroInicial={null} contaConfigurada />)
    await u.click(screen.getByRole('button', { name: 'Conectar WhatsApp' }))
    expect((await screen.findByRole('img', { name: 'Código para conectar o WhatsApp' })).getAttribute('src')).toBe('data:image/png;base64,AAA')
    expect(screen.getByText(/Aparelhos conectados/)).toBeTruthy()
  })

  it('sem a conta da RT neste servidor e sem instância: não oferece um botão que vai falhar', () => {
    render(<ConexaoWhatsapp inicial={{ estado: 'sem_instancia', numero: null, qr: null }} erroInicial={null} contaConfigurada={false} />)
    expect(screen.queryByRole('button', { name: 'Conectar WhatsApp' })).toBeNull()
    expect(screen.getByText(/ainda não foi liberada pela RT Company/)).toBeTruthy()
  })

  it('falha ao conectar aparece como erro, sem QR', async () => {
    const u = userEvent.setup()
    acoes.conectarWhatsappRoleta.mockResolvedValue({ ok: false, erro: 'O servidor do WhatsApp não respondeu. Tente de novo em instantes.' })
    render(<ConexaoWhatsapp inicial={{ estado: 'desconectado', numero: null, qr: null }} erroInicial={null} contaConfigurada />)
    await u.click(screen.getByRole('button', { name: 'Conectar WhatsApp' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/não respondeu/)
    expect(screen.queryByRole('img')).toBeNull()
  })
})
