import { describe, it, expect } from 'vitest'
import {
  aplicarWebhook,
  duracaoPorExtenso,
  duracaoRelogio,
  fraseDaLigacao,
  houveConversa,
  motivoDoFim,
  podeLigar,
  quandoFoi,
  semRamal,
  telefoneBonito,
  telefoneParaDiscagem,
  traduzirErroCentral,
  traduzirFalhaDeRede,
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
    expect(motivoDoFim('UNALLOCATED_NUMBER', 0)).toBe('Número inexistente ou mudou')
    // NUMBER_CHANGED apareceu em produção 07/08: a operadora devolve isso
    // quando o número não existe mais na base dela.
    expect(motivoDoFim('NUMBER_CHANGED', 0)).toBe('Número inexistente ou mudou')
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

describe('histórico no estilo que o Rodrigo pediu (print do Pipedrive, 07/08)', () => {
  const HOJE = '2026-08-07'

  it('a frase inteira, com atendimento e encerramento', () => {
    expect(
      fraseDaLigacao({
        telefone: '19998596412',
        status: 'ENCERRADA',
        atendida_em: '2026-08-07T09:40:59-03:00',
        encerrada_em: '2026-08-07T09:42:32-03:00',
        duracao_seg: 93,
      }),
    ).toBe('Ligação para (19) 99859-6412 atendida às 07/08/2026 09:40:59 e encerrada às 07/08/2026 09:42:32')
  })

  it('quem NÃO atendeu não ganha "encerrada" — seria descrever silêncio como ligação', () => {
    const f = fraseDaLigacao({ telefone: '19998596412', status: 'ENCERRADA', duracao_seg: 0, hangup_causa: 'NO_ANSWER' })
    expect(f).toContain('não foi atendida pelo seguinte motivo')
    expect(f).toContain('Não atendeu')
    expect(f).not.toContain('encerrada às')
  })

  it('em andamento e discando têm frase própria', () => {
    expect(fraseDaLigacao({ telefone: '1938431234', status: 'DISCANDO' })).toContain('chamando')
    expect(fraseDaLigacao({ telefone: '1938431234', status: 'ATENDIDA' })).toContain('andamento')
  })

  it('telefone formatado como se lê', () => {
    expect(telefoneBonito('19998596412')).toBe('(19) 99859-6412')
    expect(telefoneBonito('+5519998596412')).toBe('(19) 99859-6412')
    expect(telefoneBonito('1938431234')).toBe('(19) 3843-1234')
    expect(telefoneBonito('123')).toBe('123')
    expect(telefoneBonito(null)).toBe('—')
  })

  it('duração no relógio, igual ao print', () => {
    expect(duracaoRelogio(93)).toBe('00:01:33')
    expect(duracaoRelogio(0)).toBe('00:00:00')
    expect(duracaoRelogio(3661)).toBe('01:01:01')
    expect(duracaoRelogio(null)).toBe('00:00:00')
  })

  it('"Hoje às" / "Ontem às" / data', () => {
    expect(quandoFoi('2026-08-07T09:40:00-03:00', HOJE)).toBe('Hoje às 09:40')
    expect(quandoFoi('2026-08-06T17:22:00-03:00', HOJE)).toBe('Ontem às 17:22')
    expect(quandoFoi('2026-08-05T14:10:00-03:00', HOJE)).toBe('05/08 às 14:10')
  })

  it('22h em SP continua no MESMO dia — não vira "Ontem" pelo fuso', () => {
    // 08/08 01:30 UTC = 07/08 22:30 em São Paulo.
    expect(quandoFoi('2026-08-08T01:30:00Z', HOJE)).toBe('Hoje às 22:30')
  })
})

/**
 * 🔴 QUEM NÃO TEM RAMAL NÃO LIGA — E A TELA TEM QUE DIZER ISSO.
 *
 * 13/08/2026: dos 5 vendedores cadastrados, 2 estavam com o ramal em branco e
 * nada na tela indicava. Eles só descobriam ao clicar em "Ligar" e levar
 * "Seu ramal ainda não foi cadastrado" — no meio do atendimento, com o cliente
 * na linha. Campo vazio calado é a mesma família do aviso que não avisa.
 */
describe('quem está sem ramal', () => {
  it('lista só quem tem o campo em branco', () => {
    expect(
      semRamal([
        { user_id: 'a', ramal_api4com: '1000' },
        { user_id: 'b', ramal_api4com: null },
        { user_id: 'c', ramal_api4com: '   ' },
        { user_id: 'd', ramal_api4com: '1004' },
      ]),
    ).toEqual(['b', 'c'])
  })

  it('lista vazia não quebra', () => {
    expect(semRamal([])).toEqual([])
  })
})

/**
 * 🔴 TIMEOUT NÃO É MENSAGEM PARA VENDEDORA LER.
 *
 * 13/08/2026, print do Rodrigo: "Não consegui falar com a central (The
 * operation was aborted due to timeout)". A central toca no ramal ANTES de
 * discar; com o discador fechado ela fica pendurada e estoura o tempo em vez
 * de recusar. O texto em inglês manda procurar defeito no sistema quando o que
 * resolve é olhar a bolinha do discador.
 */
describe('falha de rede com a central', () => {
  it('timeout vira instrução, não jargão', () => {
    const m = traduzirFalhaDeRede('The operation was aborted due to timeout')
    expect(m).toContain('discador')
    expect(m).not.toContain('timeout')
    expect(m).not.toContain('aborted')
  })

  it('qualquer outra falha de rede diz que é a central, sem enfeitar', () => {
    expect(traduzirFalhaDeRede('fetch failed')).toContain('central')
  })
})
