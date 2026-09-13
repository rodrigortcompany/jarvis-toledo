// PAINEL TV — a tela onde o Kaique escolhe quais painéis giram na parede.
//
// 🔴 Task 4 (task-4-brief.md): três testes obrigatórios do brief — o painel
// que mostra dinheiro avisa ANTES de ser ligado (não depois do desastre na
// TV), o link pronto pra copiar aparece, e "desligada" precisa estar escrito
// na tela, senão o Kaique culpa a TV em vez de checar a configuração.
//
// Mais dois daqui: os testes do brief nunca mexem em ORDEM, e reordenar é
// metade da tela — sem eles a troca de posição dos ↑/↓ podia estar
// silenciosamente quebrada (grava sempre a ordem do catálogo, por exemplo) e
// nenhum teste perceberia.
//
// A action é server-side; aqui só interessa a tela e o que ela prepara (mesmo
// padrão de condicao-cartao-orcamento.tela.test.tsx).

import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FormPainelTv } from './form'
import type { ChavePainelTv } from '@/domain/painel-tv'

vi.mock('./actions', () => ({
  salvarPainelTv: vi.fn(),
  trocarCodigoTv: vi.fn(),
  alternarParedeTv: vi.fn(),
}))

afterEach(cleanup)

function config(paineis: ChavePainelTv[], extra?: { publico?: boolean; segundosPorTela?: number }) {
  return {
    codigo: 'ABC234',
    publico: extra?.publico ?? false,
    paineis,
    segundosPorTela: extra?.segundosPorTela ?? 45,
    atualizadoEm: null,
  }
}

const paineisOcultos = () => document.querySelector<HTMLInputElement>('input[name="paineis"]')!.value

it('🔴 o painel que mostra dinheiro avisa antes de ser ligado', () => {
  render(<FormPainelTv config={config(['PRODUCAO'])} />)
  const linha = screen.getByText(/Vendas do mês/i).closest('label')!
  expect(linha.textContent).toMatch(/mostra R\$/i)
})

it('o link da parede aparece pronto para copiar', () => {
  render(<FormPainelTv config={config(['PRODUCAO'], { publico: true })} />)
  expect(document.body.textContent).toMatch(/\/tv\/ABC234/)
})

it('🔴 parede desligada diz que está desligada — senão o Kaique culpa a TV', () => {
  render(<FormPainelTv config={config(['PRODUCAO'])} />)
  expect(document.body.textContent).toMatch(/desligada/i)
})

it('🔴 depois de salvar, o campo de segundos mostra o valor GRAVADO, não o que foi digitado', async () => {
  // O servidor grampeia (5 vira 15). O `<input>` não controlado guardava o "5"
  // digitado: a tela dizia 5 segundos e a TV girava a cada 15.
  const u = userEvent.setup()
  const { rerender } = render(<FormPainelTv config={{ ...config(['PRODUCAO'], { segundosPorTela: 45 }), atualizadoEm: '2026-09-13T10:00:00.000Z' }} />)
  const campo = () => document.querySelector<HTMLInputElement>('input[name="segundos_por_tela"]')!
  await u.clear(campo())
  await u.type(campo(), '5')
  expect(campo().value).toBe('5')

  // A action grava e redireciona: a página volta com a config que ficou no banco.
  rerender(<FormPainelTv config={{ ...config(['PRODUCAO'], { segundosPorTela: 15 }), atualizadoEm: '2026-09-13T10:01:00.000Z' }} />)
  expect(campo().value).toBe('15')
})

it('🔴 mesmo quando o valor gravado não mudou (digitou 5, já estava 15), o campo volta ao gravado', async () => {
  const u = userEvent.setup()
  const { rerender } = render(<FormPainelTv config={{ ...config(['PRODUCAO'], { segundosPorTela: 15 }), atualizadoEm: '2026-09-13T10:00:00.000Z' }} />)
  const campo = () => document.querySelector<HTMLInputElement>('input[name="segundos_por_tela"]')!
  await u.clear(campo())
  await u.type(campo(), '5')

  rerender(<FormPainelTv config={{ ...config(['PRODUCAO'], { segundosPorTela: 15 }), atualizadoEm: '2026-09-13T10:01:00.000Z' }} />)
  expect(campo().value).toBe('15')
})

describe('ordem dos painéis ligados', () => {
  it('com um só painel ligado, os botões de subir e descer ficam desabilitados', () => {
    render(<FormPainelTv config={config(['PRODUCAO'])} />)
    expect((screen.getByRole('button', { name: /subir/i }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: /descer/i }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('🔴 subir um painel troca a ordem que vai no campo escondido', async () => {
    const u = userEvent.setup()
    render(<FormPainelTv config={config(['PRODUCAO', 'ENTREGAS'])} />)

    expect(paineisOcultos()).toBe('PRODUCAO,ENTREGAS')

    // O primeiro ligado não tem "subir" (já está no topo) — o botão habilitado
    // é o do SEGUNDO painel, que é quem sobe.
    const botoesSubir = screen.getAllByRole('button', { name: /subir/i })
    const subirHabilitado = botoesSubir.find((b) => !(b as HTMLButtonElement).disabled)!
    await u.click(subirHabilitado)

    expect(paineisOcultos()).toBe('ENTREGAS,PRODUCAO')
  })
})
