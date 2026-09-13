// A FALHA DE LEITURA DA PRODUÇÃO NÃO PODE VIRAR NÚMERO NA PAREDE.
//
// 🔴 POR QUE EXISTE (revisão da Task 3, 13/09/2026): o PostgREST devolve falha
// como `{ data: null, error }`, sem lançar. Lida com `?? []`, a parede desenhava
// "0 ordens rodando", "0 m²" e — pior — "Nenhuma máquina parada" em verde, a
// afirmação de segurança, por 3 minutos numa tela que ninguém recarrega.
//
// Fica na suíte de TELA porque `payload.ts` é server-only (o alias do stub mora
// no vitest.tela.config.ts) e porque a prova só fecha quando a parede desenha.
// A consulta é INJETADA como função — nada de mock do Supabase.

import { describe, it, expect, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import { montarDadosTv, type LeitoresTv } from '@/app/api/tv/[codigo]/payload'
import { lerLinhasProducao, type LeiturasProducao } from '@/app/painel/dashboards/metricas'
import { Parede } from '@/app/tv/[codigo]/parede'

afterEach(cleanup)

const CONFIG = { paineis: ['PRODUCAO' as const], segundosPorTela: 45 }

const VAZIO = { data: [], error: null }

/** Leitores da parede com a consulta de produção trocada. Vendas não é lida (painel desligado). */
function leitores(consultar: () => Promise<LeiturasProducao>): LeitoresTv {
  return {
    vendasMes: async () => {
      throw new Error('vendas não devia ser lida com o painel desligado')
    },
    linhasProducao: () => lerLinhasProducao(consultar),
  }
}

describe('produção na parede quando o banco falha', () => {
  it('🔴 uma consulta que volta com erro some do pacote e a parede diz que não leu', async () => {
    // Só as máquinas falham: é o pior caso, porque as outras duas listas vêm
    // "boas" e a lista de máquinas vazia leria como "nenhuma parada".
    const dados = await montarDadosTv(
      CONFIG,
      leitores(async () => [VAZIO, { data: null, error: { message: 'canceling statement due to statement timeout' } }, VAZIO]),
    )

    expect(dados.telas).toEqual(['PRODUCAO'])
    expect(dados).not.toHaveProperty('producao')

    render(<Parede inicial={dados} codigo="ABC234" />)
    expect(document.body.textContent).toMatch(/não consegui ler/i)
    expect(document.body.textContent).not.toMatch(/nenhuma máquina parada/i)
    expect(document.body.textContent).not.toMatch(/ordens rodando/i)
  })

  it('leitura boa monta o painel com as contas da produção', async () => {
    const dados = await montarDadosTv(
      CONFIG,
      leitores(async () => [
        { data: [{ status: 'EM_PRODUCAO' }, { status: 'PENDENTE' }, { status: 'PENDENTE' }], error: null },
        { data: [{ nome: 'TM40/980', status_operacional: 'PARADA', status_motivo: null }], error: null },
        VAZIO,
      ]),
    )

    expect(dados.producao).toEqual({
      emProducao: 1,
      naFila: 2,
      produzidoM2: 0,
      maquinasFora: 1,
      maquinas: [{ nome: 'TM40/980', operando: false }],
    })
  })
})
