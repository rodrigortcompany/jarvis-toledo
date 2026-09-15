// ENTER PULA DE CAMPO, NÃO SALVA (Rodrigo, 15/09/2026): "No sistema todo, quando
// apertar ENTER ele salva. Tem como deixar o SALVAR somente clicando no botão —
// QUANDO CLICAR NO ENTER, fazer mesmo função do TAB (pula pro próximo campo)?"

import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { EnterComoTab } from './enter-como-tab'

afterEach(cleanup)

function montar(extra: { metodo?: string; enviaComEnter?: boolean } = {}) {
  const salvar = vi.fn((e: React.FormEvent) => e.preventDefault())
  render(
    <>
      <EnterComoTab />
      <form onSubmit={salvar} method={extra.metodo} data-enter-envia={extra.enviaComEnter ? '' : undefined} aria-label="form">
        <label>
          Nome <input name="nome" />
        </label>
        <label>
          Quantidade <input name="qtd" type="number" />
        </label>
        <label>
          Oculto <input name="id" type="hidden" />
        </label>
        <label>
          Desligado <input name="off" disabled />
        </label>
        <label>
          Estado
          <select name="uf" defaultValue="SP">
            <option>SP</option>
            <option>MG</option>
          </select>
        </label>
        <label>
          Obs <textarea name="obs" />
        </label>
        <label>
          Último <input name="ultimo" />
        </label>
        <button type="button">Voltar</button>
        <button type="submit">Salvar</button>
      </form>
    </>,
  )
  return { salvar, u: userEvent.setup() }
}

const campo = (nome: string) => screen.getByRole('textbox', { name: nome }) as HTMLInputElement

describe('🔴 Enter pula para o próximo campo e não salva', () => {
  it('texto → número → select, sem enviar o formulário', async () => {
    const { u, salvar } = montar()
    await u.click(campo('Nome'))
    await u.keyboard('Toledo{Enter}')
    expect(document.activeElement).toBe(screen.getByRole('spinbutton', { name: 'Quantidade' }))
    // Pula o oculto e o desligado.
    await u.keyboard('10{Enter}')
    expect(document.activeElement).toBe(screen.getByRole('combobox', { name: 'Estado' }))
    await u.keyboard('{Enter}')
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Obs' }))
    expect(salvar).not.toHaveBeenCalled()
  })

  it('textarea continua quebrando linha', async () => {
    const { u, salvar } = montar()
    await u.click(campo('Obs'))
    await u.keyboard('linha 1{Enter}linha 2')
    expect(campo('Obs').value).toBe('linha 1\nlinha 2')
    expect(salvar).not.toHaveBeenCalled()
  })

  it('⚠️ no último campo Enter não faz nada — não vai para "Voltar" nem salva', async () => {
    const { u, salvar } = montar()
    await u.click(campo('Último'))
    await u.keyboard('x{Enter}')
    expect(document.activeElement).toBe(campo('Último'))
    expect(salvar).not.toHaveBeenCalled()
  })

  it('salvar continua sendo o botão — clique e Enter NO botão', async () => {
    const { u, salvar } = montar()
    await u.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(salvar).toHaveBeenCalledTimes(1)
    screen.getByRole('button', { name: 'Salvar' }).focus()
    await u.keyboard('{Enter}')
    expect(salvar).toHaveBeenCalledTimes(2)
  })
})

describe('onde Enter continua enviando', () => {
  it('busca e filtro (method="get"): Enter busca', async () => {
    const { u, salvar } = montar({ metodo: 'get' })
    await u.click(campo('Nome'))
    await u.keyboard('Toledo{Enter}')
    expect(salvar).toHaveBeenCalledTimes(1)
  })

  it('formulário marcado data-enter-envia (o login)', async () => {
    const { u, salvar } = montar({ enviaComEnter: true })
    await u.click(campo('Nome'))
    await u.keyboard('Toledo{Enter}')
    expect(salvar).toHaveBeenCalledTimes(1)
  })
})
