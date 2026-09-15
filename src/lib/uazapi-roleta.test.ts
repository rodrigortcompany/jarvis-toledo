// A VAGA DA UAZAPI DA RT — reaproveitar antes de criar, e o webhook se arrumar
// sozinho (Rodrigo, 14/09/2026: "Pega uma vaga do UAZAPI da RT Company. 1
// instância só pra isso"). Banco e uazapi são dublês; o que se prova é que nunca
// se paga uma segunda vaga à toa.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const linha: Record<string, unknown> = {}
vi.mock('@/lib/data', () => ({
  db: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { ...linha }, error: null }) }) }),
      update: (patch: Record<string, unknown>) => ({
        eq: async () => {
          Object.assign(linha, patch)
          return { error: null }
        },
      }),
    }),
  }),
}))

type Chamada = { url: string; metodo: string; corpo: unknown; headers: Record<string, string> }
let chamadas: Chamada[] = []
let responder: (c: Chamada) => { status: number; corpo: unknown }

beforeEach(() => {
  for (const k of Object.keys(linha)) delete linha[k]
  chamadas = []
  vi.stubEnv('UAZAPI_ADMIN_TOKEN', 'admin-teste')
  vi.stubEnv('UAZAPI_BASE_URL', 'https://rtcompany.uazapi.com')
  vi.resetModules()
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const c = { url, metodo: init.method ?? 'GET', corpo: init.body ? JSON.parse(String(init.body)) : undefined, headers: init.headers as Record<string, string> }
    chamadas.push(c)
    const r = responder(c)
    return new Response(JSON.stringify(r.corpo), { status: r.status })
  })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

const caminho = (c: Chamada) => new URL(c.url).pathname

describe('🔴 conectarWhatsapp — uma vaga só', () => {
  it('token salvo e instância viva: reaproveita, não lista nem cria', async () => {
    linha.uazapi_token = 'tok-salvo'
    linha.webhook_segredo = 'seg'
    responder = (c) =>
      caminho(c) === '/instance/connect' ? { status: 200, corpo: { instance: { status: 'connecting', qrcode: 'data:image/png;base64,QR' } } } : { status: 200, corpo: {} }
    const { conectarWhatsapp } = await import('./uazapi-roleta')
    const r = await conectarWhatsapp('https://toledo.rtcompany.com.br')
    expect(r).toEqual({ estado: 'conectando', numero: null, qr: 'data:image/png;base64,QR' })
    expect(chamadas.map(caminho)).toEqual(['/instance/status', '/webhook', '/instance/connect'])
    expect(chamadas.every((c) => c.headers.token === 'tok-salvo')).toBe(true)
  })

  it('🔴 instância apagada (nunca conectou em 1h): acha a mesma vaga pelo nome antes de criar outra', async () => {
    linha.uazapi_token = 'tok-velho'
    responder = (c) => {
      if (caminho(c) === '/instance/status') return { status: 401, corpo: {} }
      if (caminho(c) === '/instance/all') return { status: 200, corpo: [{ name: 'outra', token: 'x' }, { name: 'toledo-roleta', adminField01: 'toledo-roleta', token: 'tok-achado' }] }
      return { status: 200, corpo: { instance: { status: 'connecting', qrcode: 'QR' } } }
    }
    const { conectarWhatsapp } = await import('./uazapi-roleta')
    await conectarWhatsapp('https://toledo.rtcompany.com.br')
    expect(chamadas.map(caminho)).not.toContain('/instance/create')
    expect(linha.uazapi_token).toBe('tok-achado')
    expect(linha.uazapi_url).toBe('https://rtcompany.uazapi.com')
  })

  it('nenhuma vaga com o nome: cria UMA, com nome e adminField01 toledo-roleta', async () => {
    responder = (c) => {
      if (caminho(c) === '/instance/all') return { status: 200, corpo: [] }
      if (caminho(c) === '/instance/create') return { status: 200, corpo: { token: 'tok-novo', instance: { id: 'r1' } } }
      return { status: 200, corpo: { instance: { status: 'connecting', qrcode: 'QR' } } }
    }
    const { conectarWhatsapp } = await import('./uazapi-roleta')
    const r = await conectarWhatsapp('https://toledo.rtcompany.com.br')
    const criou = chamadas.filter((c) => caminho(c) === '/instance/create')
    expect(criou).toHaveLength(1)
    expect(criou[0].corpo).toEqual({ name: 'toledo-roleta', adminField01: 'toledo-roleta' })
    expect(criou[0].headers.admintoken).toBe('admin-teste')
    expect(linha.uazapi_token).toBe('tok-novo')
    // QR cru ganha o prefixo que a tag <img> precisa.
    expect(r.qr).toBe('data:image/png;base64,QR')
  })

  it('🔴 o webhook aponta para a roleta com segredo gerado na hora — e o aparelho se chama Toledo OS', async () => {
    linha.uazapi_token = 'tok'
    responder = () => ({ status: 200, corpo: { instance: { status: 'connecting' } } })
    const { conectarWhatsapp } = await import('./uazapi-roleta')
    await conectarWhatsapp('https://toledo.rtcompany.com.br/')
    const segredo = String(linha.webhook_segredo)
    expect(segredo.length).toBeGreaterThanOrEqual(40)
    const webhook = chamadas.find((c) => caminho(c) === '/webhook')!
    expect(webhook.corpo).toEqual({
      enabled: true,
      url: `https://toledo.rtcompany.com.br/api/whatsapp/webhook?k=${segredo}`,
      events: ['messages'],
      excludeMessages: ['wasSentByApi'],
    })
    expect(chamadas.find((c) => caminho(c) === '/instance/connect')!.corpo).toEqual({ systemName: 'Toledo OS', browser: 'auto' })
  })

  it('falha do servidor (500) com token salvo NÃO recria no escuro', async () => {
    linha.uazapi_token = 'tok'
    responder = () => ({ status: 500, corpo: {} })
    const { conectarWhatsapp } = await import('./uazapi-roleta')
    await expect(conectarWhatsapp('https://x')).rejects.toThrow('WhatsApp respondeu 500.')
    expect(chamadas.map(caminho)).toEqual(['/instance/status'])
  })

  it('sem a chave da conta da RT e sem instância: erro claro, nenhuma chamada', async () => {
    vi.stubEnv('UAZAPI_ADMIN_TOKEN', '')
    responder = () => ({ status: 200, corpo: {} })
    const { conectarWhatsapp, contaDaRtConfigurada } = await import('./uazapi-roleta')
    expect(contaDaRtConfigurada()).toBe(false)
    await expect(conectarWhatsapp('https://x')).rejects.toThrow('A conta da uazapi da RT não está configurada neste servidor.')
    expect(chamadas).toHaveLength(0)
  })
})

describe('situacaoWhatsapp', () => {
  it('🔴 conectado: grava o número pareado como central (é o que a rota confere)', async () => {
    linha.uazapi_token = 'tok'
    linha.numero_central = '551938432616'
    responder = () => ({ status: 200, corpo: { instance: { status: 'connected', owner: '5519999990000', qrcode: 'velho' } } })
    const { situacaoWhatsapp } = await import('./uazapi-roleta')
    expect(await situacaoWhatsapp()).toEqual({ estado: 'conectado', numero: '5519999990000', qr: null })
    expect(linha.numero_central).toBe('5519999990000')
  })

  it('sem token salvo: sem instância, sem chamada', async () => {
    responder = () => ({ status: 200, corpo: {} })
    const { situacaoWhatsapp } = await import('./uazapi-roleta')
    expect(await situacaoWhatsapp()).toEqual({ estado: 'sem_instancia', numero: null, qr: null })
    expect(chamadas).toHaveLength(0)
  })

  it('instância apagada (404): mostra sem instância em vez de erro', async () => {
    linha.uazapi_token = 'tok'
    responder = () => ({ status: 404, corpo: {} })
    const { situacaoWhatsapp } = await import('./uazapi-roleta')
    expect((await situacaoWhatsapp()).estado).toBe('sem_instancia')
  })
})
