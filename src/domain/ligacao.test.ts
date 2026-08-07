import { describe, it, expect } from 'vitest'
import {
  aplicarWebhook,
  duracaoPorExtenso,
  houveConversa,
  motivoDoFim,
  podeLigar,
  telefoneParaDiscagem,
  traduzirErroCentral,
} from './ligacao'

describe('telefone para discagem', () => {
  it('aceita o cadastro bagunçado — mesmo número em três formatos', () => {
    // O mesmo cliente aparece assim no banco da Toledo.
    for (const v of ['(19) 99909-0592', '19999090592', '+55 19 99909-0592', '5519999090592']) {
      expect(telefoneParaDiscagem(v)).toBe('+5519999090592')
    }
  })

  it('fixo com DDD passa', () => {
    expect(telefoneParaDiscagem('(19) 3843-1234')).toBe('+551938431234')
  })

  it('sem DDD NÃO disca — tocaria em alguém aleatório na cidade da fábrica', () => {
    expect(telefoneParaDiscagem('99909-0592')).toBeNull()
    expect(telefoneParaDiscagem('3843-1234')).toBeNull()
  })

  it('DDD impossível não passa', () => {
    expect(telefoneParaDiscagem('01999090592')).toBeNull()
    expect(telefoneParaDiscagem('00999090592')).toBeNull()
  })

  it('celular sem o 9 e fixo começando com 0/1 são recusados', () => {
    expect(telefoneParaDiscagem('19899090592')).toBeNull()
    expect(telefoneParaDiscagem('1901234567')).toBeNull()
  })

  it('vazio e lixo não viram discagem', () => {
    for (const v of [null, undefined, '', '   ', 'não tem', '123']) {
      expect(telefoneParaDiscagem(v)).toBeNull()
    }
  })

  it('sem RAMAL não liga — a central toca no ramal antes de discar', () => {
    expect(podeLigar('19999090592', '1000')).toBe(true)
    expect(podeLigar('19999090592', null)).toBe(false)
    expect(podeLigar('19999090592', '  ')).toBe(false)
    expect(podeLigar('123', '1000')).toBe(false)
  })
})

describe('motivo do fim, em português', () => {
  it('🔴 completou mas ninguém falou NÃO é conversa encerrada', () => {
    // Senão o histórico mostraria dez ligações "normais" para um cliente que
    // nunca atendeu.
    expect(motivoDoFim('NORMAL_CLEARING', 0)).toBe('Completou, mas ninguém falou')
    expect(motivoDoFim('NORMAL_CLEARING', 42)).toBe('Conversa encerrada')
  })

  it('traduz as causas que a vendedora precisa distinguir', () => {
    expect(motivoDoFim('USER_BUSY', 0)).toBe('Ocupado')
    expect(motivoDoFim('NO_ANSWER', 0)).toBe('Não atendeu')
    expect(motivoDoFim('CALL_REJECTED', 0)).toBe('Recusada')
    expect(motivoDoFim('UNALLOCATED_NUMBER', 0)).toBe('Número inexistente')
  })

  it('causa desconhecida aparece, não some', () => {
    expect(motivoDoFim('ALGO_NOVO', 0)).toContain('ALGO_NOVO')
    expect(motivoDoFim(null, 0)).toBe('Encerrada')
  })
})

describe('liguei x falei', () => {
  it('só conta conversa quando durou', () => {
    expect(houveConversa('ENCERRADA', 30)).toBe(true)
    expect(houveConversa('ENCERRADA', 0)).toBe(false)
    expect(houveConversa('FALHOU', 30)).toBe(false)
    expect(houveConversa('DISCANDO', null)).toBe(false)
  })

  it('duração legível', () => {
    expect(duracaoPorExtenso(45)).toBe('45 s')
    expect(duracaoPorExtenso(120)).toBe('2 min')
    expect(duracaoPorExtenso(125)).toBe('2 min 5 s')
    expect(duracaoPorExtenso(0)).toBe('—')
    expect(duracaoPorExtenso(null)).toBe('—')
  })
})

describe('webhook da central', () => {
  it('channel-answer marca a hora do atendimento', () => {
    const r = aplicarWebhook({ eventType: 'channel-answer', answeredAt: '2026-08-05 14:00:05' })!
    expect(r.status).toBe('ATENDIDA')
    expect(r.atendida_em).toBe('2026-08-05T14:00:05-03:00')
  })

  it('🔴 hora SEM fuso é de Brasília, não UTC', () => {
    // Interpretar como UTC jogaria a ligação 3h pra frente no histórico.
    const r = aplicarWebhook({ eventType: 'channel-hangup', endedAt: '2026-08-05 09:00:00', duration: 10, answeredAt: '2026-08-05 08:59:50' })!
    expect(r.encerrada_em).toBe('2026-08-05T09:00:00-03:00')
  })

  it('hora COM fuso é respeitada como veio', () => {
    const r = aplicarWebhook({ eventType: 'channel-hangup', endedAt: '2026-08-05T12:00:00Z', duration: 5, answeredAt: '2026-08-05T11:59:55Z' })!
    expect(r.encerrada_em).toBe('2026-08-05T12:00:00Z')
  })

  it('sem atendimento e sem duração = FALHOU', () => {
    const r = aplicarWebhook({ eventType: 'channel-hangup', duration: 0, hangupCause: 'NO_ANSWER' })!
    expect(r.status).toBe('FALHOU')
    expect(r.duracao_seg).toBe(0)
    expect(r.hangup_causa).toBe('NO_ANSWER')
  })

  it('guarda a gravação quando vier', () => {
    const r = aplicarWebhook({ eventType: 'channel-hangup', duration: 12, answeredAt: '2026-08-05 10:00:00', recordUrl: 'https://listener.api4com.com/x.mp3' })!
    expect(r.gravacao_url).toBe('https://listener.api4com.com/x.mp3')
    expect(r.status).toBe('ENCERRADA')
  })

  it('evento que não interessa é ignorado', () => {
    expect(aplicarWebhook({ eventType: 'channel-start' })).toBeNull()
    expect(aplicarWebhook({})).toBeNull()
  })
})

describe('erro da central traduzido para o que fazer', () => {
  // 🔴 Descoberto testando a API em 07/08/2026 (Rodrigo: "deu recusa de
  // Ligação"). O 422 vinha com texto curto em inglês, e a tela mostrava só
  // "HTTP 422" — mandando procurar defeito no sistema quando bastava abrir o
  // webphone.
  it('discador desconectado é o caso comum, e a mensagem diz o que fazer', () => {
    const r = traduzirErroCentral('user not registered', 422)
    expect(r).toMatch(/discador/i)
    expect(r).not.toMatch(/HTTP/)
  })

  it('ramal inexistente aponta para o cadastro', () => {
    expect(traduzirErroCentral('extension not found', 422)).toMatch(/ramal/i)
  })

  it('token recusado manda para Integrações', () => {
    expect(traduzirErroCentral(null, 401)).toMatch(/token/i)
  })

  it('erro desconhecido MOSTRA o texto original em vez de engolir', () => {
    // É o que permite descobrir o próximo caso sem precisar de log.
    expect(traduzirErroCentral('some new failure', 422)).toContain('some new failure')
  })

  it('sem mensagem nenhuma ainda diz alguma coisa', () => {
    expect(traduzirErroCentral(null, 500)).toMatch(/recusou/i)
  })
})
