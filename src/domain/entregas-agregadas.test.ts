import { describe, it, expect } from 'vitest'
import { agregarEntregas, type LinhaRomaneio, type LinhasEntregas } from '@/domain/entregas-agregadas'

const HOJE = '2026-09-13'

const carga = (id: string, status: string, extra: Partial<LinhaRomaneio> = {}): LinhaRomaneio => ({
  id,
  status,
  data_prevista: null,
  entregue_em: null,
  ...extra,
})

const vazio: LinhasEntregas = { romaneios: [], ops: [], vinculos: [], pedidos: [] }

describe('agregarEntregas — o painel de entregas da parede', () => {
  it('em rota é a foto de agora: toda carga com status EM_ROTA, de qualquer dia', () => {
    const r = agregarEntregas(
      {
        ...vazio,
        romaneios: [
          carga('a', 'EM_ROTA', { data_prevista: '2026-08-01' }),
          carga('b', 'EM_ROTA'),
          carga('c', 'CARREGANDO'),
          carga('d', 'ENTREGUE', { entregue_em: '2026-09-10T15:00:00+00:00' }),
        ],
      },
      HOJE,
    )
    expect(r.emRota).toBe(2)
  })

  it('🔴 entregue no mês conta pela DATA DA ENTREGA em São Paulo, não pelo dia em UTC', () => {
    // 23h30 de 31/08 em SP é 02h30 de 01/09 em UTC. Cortar a string ISO nos 10
    // primeiros caracteres poria essa entrega de AGOSTO em setembro — e a de
    // 30/09 à noite, que é de setembro, cairia em outubro.
    //
    // ⚠️ Uma chamada por borda: juntas, a que entra errado e a que sai errado se
    // cancelam no total e o teste passaria com o corte em UTC (pego rodando a
    // mutação, 13/09/2026).
    const noMes = (entregue_em: string) =>
      agregarEntregas({ ...vazio, romaneios: [carga('c', 'ENTREGUE', { entregue_em })] }, '2026-09-30').entreguesNoMes
    expect(noMes('2026-09-01T02:30:00+00:00')).toBe(0) // 31/08, 23h30 em SP
    expect(noMes('2026-10-01T02:30:00+00:00')).toBe(1) // 30/09, 23h30 em SP
    expect(noMes('2026-09-10T15:00:00+00:00')).toBe(1)
  })

  it('entregue no mês exige o status ENTREGUE e a data da entrega — nada de data de outra coisa', () => {
    const r = agregarEntregas(
      {
        ...vazio,
        romaneios: [
          carga('sem-data', 'ENTREGUE', { entregue_em: null }),
          // Cancelada depois de ter data de entrega gravada não é entrega.
          carga('cancelada', 'CANCELADO', { entregue_em: '2026-09-05T12:00:00+00:00' }),
          carga('data-torta', 'ENTREGUE', { entregue_em: 'ontem' }),
          carga('mes-passado', 'ENTREGUE', { entregue_em: '2026-08-20T12:00:00+00:00' }),
          carga('ok', 'ENTREGUE', { entregue_em: '2026-09-02T12:00:00+00:00' }),
        ],
      },
      HOJE,
    )
    expect(r.entreguesNoMes).toBe(1)
  })

  it('prevista para hoje é carga marcada para hoje que ainda não foi entregue nem cancelada', () => {
    const r = agregarEntregas(
      {
        ...vazio,
        romaneios: [
          carga('separando', 'MONTANDO', { data_prevista: HOJE }),
          carga('ja-saiu', 'EM_ROTA', { data_prevista: HOJE }),
          carga('entregue', 'ENTREGUE', { data_prevista: HOJE, entregue_em: '2026-09-13T13:00:00+00:00' }),
          carga('cancelada', 'CANCELADO', { data_prevista: HOJE }),
          carga('amanha', 'MONTANDO', { data_prevista: '2026-09-14' }),
          carga('sem-data', 'CARREGANDO'),
        ],
      },
      HOJE,
    )
    expect(r.previstasHoje).toBe(2)
  })

  it('🔴 prontos para carregar é a conta da tela de Carregamento — pedido liberado ainda na máquina NÃO conta', () => {
    // Era "aguardando carga": todo pedido liberado sem caminhão, inclusive o que
    // ainda estava em produção. A TV dizia 1 e o Carregamento, 0 prontos.
    const entrega = (id: string) => ({ id, cliente_retira: false, retirada_cliente: false })
    const r = agregarEntregas(
      {
        romaneios: [],
        pedidos: [
          entrega('pronto-sem-carga'),
          entrega('na-maquina'),
          entrega('na-separacao'),
          entrega('carga-cancelada'),
          // Os dois campos de retirada nascem dessincronizados (domain/carga.ehRetirada):
          // qualquer um dos dois tira o pedido da espera por caminhão.
          { id: 'retira-pela-venda', cliente_retira: true, retirada_cliente: false },
          { id: 'retira-pelo-pcp', cliente_retira: null, retirada_cliente: true },
        ],
        ops: [
          { pedido_id: 'pronto-sem-carga', status: 'FINALIZADO' },
          { pedido_id: 'na-maquina', status: 'FINALIZADO' },
          { pedido_id: 'na-maquina', status: 'EM_PRODUCAO' },
          { pedido_id: 'na-separacao', status: 'FINALIZADO' },
          { pedido_id: 'carga-cancelada', status: 'FINALIZADO' },
          { pedido_id: 'retira-pela-venda', status: 'FINALIZADO' },
          { pedido_id: 'retira-pelo-pcp', status: 'FINALIZADO' },
        ],
        vinculos: [
          { pedido_id: 'na-separacao', romaneio: { status: 'MONTANDO' } },
          // Cancelar a carga não apaga o vínculo: o pedido volta a esperar.
          { pedido_id: 'carga-cancelada', romaneio: { status: 'CANCELADO' } },
        ],
      },
      HOJE,
    )
    expect(r.prontosParaCarregar).toBe(2)
  })

  it('tudo vazio dá zero em tudo — quem diz "não li" é a parede, não esta conta', () => {
    expect(agregarEntregas(vazio, HOJE)).toEqual({ emRota: 0, entreguesNoMes: 0, prontosParaCarregar: 0, previstasHoje: 0 })
  })
})
