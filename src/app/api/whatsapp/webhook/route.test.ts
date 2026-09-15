// O WEBHOOK DA ROLETA — a porta, o modo e o que acontece quando algo falha.
// As regras de decisão têm teste próprio (domain/roleta-whatsapp.test.ts); aqui o
// banco e a uazapi são dublês, e o que se prova é a orquestração.

import { describe, it, expect, vi, beforeEach } from 'vitest'

const lib = vi.hoisted(() => ({
  lerConfigRoleta: vi.fn(),
  reservarMensagem: vi.fn(),
  liberarMensagem: vi.fn(),
  concluirEvento: vi.fn(),
  contatoNoCrm: vi.fn(),
  aberturaSimuladaNoTeste: vi.fn(),
  lerConversaUazapi: vi.fn(),
  girarRoleta: vi.fn(),
  criarLeadDaRoleta: vi.fn(),
}))
vi.mock('@/lib/roleta-whatsapp', () => lib)
// Mesma regra de espera, sem os 1,5s reais entre tentativas.
vi.mock('@/domain/roleta-whatsapp', async (original) => {
  const real = await original<typeof import('@/domain/roleta-whatsapp')>()
  return { ...real, esperarAVezDoTelefone: (reservar: () => Promise<'nova' | 'repetida' | 'ocupado'>) => real.esperarAVezDoTelefone(reservar, { dormir: async () => {} }) }
})

import { POST } from './route'

const SEGREDO = 'segredo-de-teste-123'

function config(p: Record<string, unknown> = {}) {
  return {
    modo: 'LIGADA',
    participantes: ['ana', 'bia'],
    ultimaVendedoraId: null,
    numerosIgnorados: ['19974152899'],
    webhookSegredo: SEGREDO,
    uazapiUrl: 'https://toledometais.uazapi.com',
    uazapiToken: 'tok',
    numeroCentral: '551938432616',
    ...p,
  }
}

function mensagem(p: Record<string, unknown> = {}) {
  return {
    EventType: 'messages',
    owner: '551938432616',
    message: {
      chatid: '5519992208392@s.whatsapp.net',
      messageid: 'MSG1',
      fromMe: false,
      isGroup: false,
      senderName: 'Cliente Novo',
      content: { contextInfo: { conversionSource: 'FB_Ads' } },
      ...p,
    },
  }
}

function req(corpo: unknown, k: string | null = SEGREDO) {
  const url = `https://toledo.rtcompany.com.br/api/whatsapp/webhook${k === null ? '' : `?k=${k}`}`
  return new Request(url, { method: 'POST', body: JSON.stringify(corpo), headers: { 'Content-Type': 'application/json' } })
}

const NOVO = { existe: false, negocioAberto: null, vendedoraDona: null, clienteId: null, jaComprou: false }

beforeEach(() => {
  for (const f of Object.values(lib)) f.mockReset()
  lib.lerConfigRoleta.mockResolvedValue(config())
  lib.reservarMensagem.mockResolvedValue('nova')
  lib.contatoNoCrm.mockResolvedValue({ ...NOVO })
  lib.aberturaSimuladaNoTeste.mockResolvedValue(null)
  lib.lerConversaUazapi.mockResolvedValue({ primeiroContato: true, iniciadaPor: 'cliente' })
  lib.girarRoleta.mockResolvedValue('ana')
  lib.criarLeadDaRoleta.mockResolvedValue('neg-1')
  lib.concluirEvento.mockResolvedValue(undefined)
  lib.liberarMensagem.mockResolvedValue(undefined)
})

describe('🔴 a porta — rota pública que se autoprotege', () => {
  it('sem segredo configurado, recusa tudo (fail-closed)', async () => {
    lib.lerConfigRoleta.mockResolvedValue(config({ webhookSegredo: null }))
    expect((await POST(req(mensagem()))).status).toBe(503)
    expect(lib.reservarMensagem).not.toHaveBeenCalled()
  })

  it('segredo errado ou ausente: 401, nada é lido', async () => {
    expect((await POST(req(mensagem(), 'errado')))).toHaveProperty('status', 401)
    expect((await POST(req(mensagem(), null)))).toHaveProperty('status', 401)
    expect(lib.contatoNoCrm).not.toHaveBeenCalled()
  })

  it('aceita o segredo também por Authorization: Bearer', async () => {
    const r = new Request('https://x/api/whatsapp/webhook', {
      method: 'POST',
      body: JSON.stringify(mensagem()),
      headers: { Authorization: `Bearer ${SEGREDO}` },
    })
    expect((await POST(r)).status).toBe(200)
  })
})

describe('os modos', () => {
  it('DESLIGADA: responde 200 e não registra nada', async () => {
    lib.lerConfigRoleta.mockResolvedValue(config({ modo: 'DESLIGADA' }))
    const r = await POST(req(mensagem()))
    expect(r.status).toBe(200)
    expect(await r.json()).toMatchObject({ ignorado: 'roleta desligada' })
    expect(lib.reservarMensagem).not.toHaveBeenCalled()
  })

  it('🔴 TESTE: gira a vez e registra quem receberia — mas NÃO cria negócio', async () => {
    lib.lerConfigRoleta.mockResolvedValue(config({ modo: 'TESTE' }))
    const r = await POST(req(mensagem()))
    expect(await r.json()).toMatchObject({ decisao: 'ROLETA', modo: 'TESTE', negocio: null })
    expect(lib.girarRoleta).toHaveBeenCalledOnce()
    expect(lib.criarLeadDaRoleta).not.toHaveBeenCalled()
    expect(lib.concluirEvento).toHaveBeenCalledWith('MSG1', expect.objectContaining({ decisao: 'ROLETA', vendedorId: 'ana', negocioId: null }))
  })

  it('🔴 TESTE: segunda mensagem do mesmo lead não gira a roleta de novo', async () => {
    lib.lerConfigRoleta.mockResolvedValue(config({ modo: 'TESTE' }))
    lib.aberturaSimuladaNoTeste.mockResolvedValue({ vendedorId: 'ana' })
    const r = await POST(req(mensagem({ messageid: 'MSG2' })))
    expect(await r.json()).toMatchObject({ decisao: 'IGNORADO' })
    expect(lib.girarRoleta).not.toHaveBeenCalled()
  })

  it('🔴 LIGADA: lead de anúncio novo vira negócio da vendedora da vez', async () => {
    const r = await POST(req(mensagem()))
    expect(await r.json()).toMatchObject({ decisao: 'ROLETA', modo: 'LIGADA', negocio: 'neg-1' })
    expect(lib.criarLeadDaRoleta).toHaveBeenCalledWith(expect.objectContaining({ vendedoraId: 'ana', decisao: 'ROLETA' }))
    expect(lib.concluirEvento).toHaveBeenCalledWith('MSG1', expect.objectContaining({ negocioId: 'neg-1' }))
  })

  it('LIGADA: cliente da carteira volta para a mesma vendedora, sem girar a roleta', async () => {
    lib.contatoNoCrm.mockResolvedValue({ ...NOVO, existe: true, vendedoraDona: 'bia' })
    lib.lerConversaUazapi.mockResolvedValue({ primeiroContato: false, iniciadaPor: 'cliente' })
    const r = await POST(req(mensagem({ content: 'oi de novo' })))
    expect(await r.json()).toMatchObject({ decisao: 'MESMA_VENDEDORA' })
    expect(lib.girarRoleta).not.toHaveBeenCalled()
    expect(lib.criarLeadDaRoleta).toHaveBeenCalledWith(expect.objectContaining({ vendedoraId: 'bia', decisao: 'MESMA_VENDEDORA' }))
  })

  it('roleta sem vendedora ativa: registra SEM_DONA e não cria negócio sem dona', async () => {
    lib.girarRoleta.mockResolvedValue(null)
    const r = await POST(req(mensagem()))
    expect(await r.json()).toMatchObject({ decisao: 'SEM_DONA' })
    expect(lib.criarLeadDaRoleta).not.toHaveBeenCalled()
  })
})

describe('o que não é lead nem entra no registro', () => {
  it('mensagem da Toledo, grupo, evento que não é mensagem e outro número central', async () => {
    for (const corpo of [
      mensagem({ fromMe: true }),
      mensagem({ chatid: '1203@g.us' }),
      { EventType: 'chat_labels' },
      { ...mensagem(), owner: '5511999990000' },
    ]) {
      expect((await POST(req(corpo))).status).toBe(200)
    }
    expect(lib.reservarMensagem).not.toHaveBeenCalled()
  })

  it('🔴 mensagem repetida (reenvio da uazapi): não decide de novo', async () => {
    lib.reservarMensagem.mockResolvedValue('repetida')
    const r = await POST(req(mensagem()))
    expect(await r.json()).toMatchObject({ ignorado: 'mensagem repetida' })
    expect(lib.contatoNoCrm).not.toHaveBeenCalled()
    expect(lib.girarRoleta).not.toHaveBeenCalled()
  })

  it('orgânico de contato com negócio aberto não consulta a uazapi', async () => {
    lib.contatoNoCrm.mockResolvedValue({ ...NOVO, existe: true, negocioAberto: { vendedorId: 'bia' }, vendedoraDona: 'bia' })
    await POST(req(mensagem({ content: 'oi' })))
    expect(lib.lerConversaUazapi).not.toHaveBeenCalled()
  })
})

describe('🔴 uma mensagem por vez por telefone', () => {
  it('outra mensagem do mesmo contato em andamento: espera a vez e decide uma vez só', async () => {
    lib.reservarMensagem.mockResolvedValueOnce('ocupado').mockResolvedValueOnce('ocupado').mockResolvedValue('nova')
    const r = await POST(req(mensagem()))
    expect(await r.json()).toMatchObject({ decisao: 'ROLETA' })
    expect(lib.reservarMensagem).toHaveBeenCalledTimes(3)
    expect(lib.girarRoleta).toHaveBeenCalledOnce()
  })

  it('a vez não chega: 503 sem decidir nada — a uazapi reenvia mais tarde', async () => {
    lib.reservarMensagem.mockResolvedValue('ocupado')
    const r = await POST(req(mensagem()))
    expect(r.status).toBe(503)
    expect(lib.contatoNoCrm).not.toHaveBeenCalled()
    expect(lib.liberarMensagem).not.toHaveBeenCalled()
  })
})

describe('🔴 quando algo falha', () => {
  it('falha ANTES de criar: desfaz a reserva e responde 500 — o reenvio da uazapi tenta de novo', async () => {
    lib.contatoNoCrm.mockRejectedValue(new Error('banco fora'))
    const r = await POST(req(mensagem()))
    expect(r.status).toBe(500)
    expect(lib.liberarMensagem).toHaveBeenCalledWith('MSG1')
    expect(lib.criarLeadDaRoleta).not.toHaveBeenCalled()
  })

  it('falha DEPOIS de criar o lead: responde 200 e registra o erro — reenvio criaria lead em dobro', async () => {
    lib.concluirEvento.mockRejectedValueOnce(new Error('update caiu')).mockResolvedValue(undefined)
    const r = await POST(req(mensagem()))
    expect(r.status).toBe(200)
    expect(lib.liberarMensagem).not.toHaveBeenCalled()
    expect(lib.concluirEvento).toHaveBeenLastCalledWith('MSG1', expect.objectContaining({ decisao: 'ERRO', negocioId: 'neg-1' }))
  })
})
