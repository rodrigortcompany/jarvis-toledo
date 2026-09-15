// A ROLETA DO WHATSAPP — cada ramo dos fluxos do n8n "[TOLEDOMETAIS] - Wa ->
// PIpedrive" e "- NextSDR", com o nome do nó de onde veio (Rodrigo, 14/09/2026:
// "Vamos precisar ter a MESMA ROLETA").

import { describe, it, expect } from 'vitest'
import {
  decidirRoleta,
  lerMensagemUazapi,
  conflitoDeCarteira,
  esperarAVezDoTelefone,
  origemDoLead,
  precisaDaConversa,
  proximaDaRoleta,
  resumirConversa,
  variantesDoTelefone,
  type ContatoNoCrm,
  type EntradaDecisao,
  type MensagemRecebida,
} from './roleta-whatsapp'

/** O corpo real que a uazapi mandou ao n8n (pinData do fluxo), sem o token. */
type CorpoUazapi = { chat: Record<string, unknown>; message: Record<string, unknown>; [k: string]: unknown }
function corpoUazapi(sobre: { message?: Record<string, unknown>; EventType?: string } = {}): CorpoUazapi {
  return {
    BaseUrl: 'https://toledometais.uazapi.com',
    EventType: sobre.EventType ?? 'messages',
    chat: { name: 'Wagner Suporte', phone: '+55 48 3197-0469', wa_chatid: '554831970469@s.whatsapp.net' },
    instanceName: 'toledo',
    message: {
      chatid: '554831970469@s.whatsapp.net',
      content: 'teste',
      fromMe: false,
      id: '551938432616:3EB0323A5A981D98DC552F',
      isGroup: false,
      messageid: '3EB0323A5A981D98DC552F',
      senderName: 'Wagner Suporte',
      text: 'teste',
      ...sobre.message,
    },
    owner: '551938432616',
  }
}

const NOVO: ContatoNoCrm = { existe: false, negocioAberto: null, vendedoraDona: null }
const ANTIGO_SEM_ABERTO: ContatoNoCrm = { existe: true, negocioAberto: null, vendedoraDona: 'ana' }
const COM_ABERTO: ContatoNoCrm = { existe: true, negocioAberto: { vendedorId: 'bia' }, vendedoraDona: 'bia' }

function msg(p: Partial<MensagemRecebida> = {}): MensagemRecebida {
  return { mensagemId: 'm1', chatId: '5519992208392@s.whatsapp.net', telefone: '19992208392', nome: 'Cliente', deMim: false, grupo: false, anuncio: false, dono: '551938432616', ...p }
}
function entrada(p: Partial<EntradaDecisao> & { m?: Partial<MensagemRecebida> } = {}): EntradaDecisao {
  return {
    mensagem: msg(p.m),
    numerosIgnorados: p.numerosIgnorados ?? [],
    contato: p.contato ?? NOVO,
    conversa: 'conversa' in p ? (p.conversa ?? null) : { primeiroContato: true, iniciadaPor: 'cliente' },
  }
}

describe('lerMensagemUazapi — o corpo real do webhook', () => {
  it('extrai telefone sem 55, nome, id da mensagem e o número central', () => {
    expect(lerMensagemUazapi(corpoUazapi())).toEqual({
      mensagemId: '3EB0323A5A981D98DC552F',
      chatId: '554831970469@s.whatsapp.net',
      telefone: '4831970469',
      nome: 'Wagner Suporte',
      deMim: false,
      grupo: false,
      anuncio: false,
      dono: '551938432616',
    })
  })

  it('🔴 anúncio: FB_Ads OU clique no link — os dois critérios do nó "If"', () => {
    const fb = lerMensagemUazapi(corpoUazapi({ message: { content: { contextInfo: { conversionSource: 'FB_Ads' } } } }))
    const link = lerMensagemUazapi(corpoUazapi({ message: { content: { contextInfo: { entryPointConversionSource: 'click_to_chat_link' } } } }))
    const outro = lerMensagemUazapi(corpoUazapi({ message: { content: { contextInfo: { conversionSource: 'OUTRO' } } } }))
    expect(fb?.anuncio).toBe(true)
    expect(link?.anuncio).toBe(true)
    expect(outro?.anuncio).toBe(false)
  })

  it('evento que não é mensagem (etiqueta, presença) não vira lead', () => {
    expect(lerMensagemUazapi(corpoUazapi({ EventType: 'chat_labels' }))).toBeNull()
    expect(lerMensagemUazapi({})).toBeNull()
    expect(lerMensagemUazapi(null)).toBeNull()
    expect(lerMensagemUazapi(corpoUazapi({ message: { messageid: '', id: '' } }))).toBeNull()
  })

  it('🔴 chatid em @lid: o telefone vem do sender_pn (o número real), não do identificador de privacidade', () => {
    const r = lerMensagemUazapi(
      corpoUazapi({ message: { chatid: '21814877098113@lid', sender: '21814877098113@lid', sender_pn: '5519992208392@s.whatsapp.net' } }),
    )
    expect(r?.telefone).toBe('19992208392')
    // O histórico continua sendo pedido pelo chat como a uazapi o conhece.
    expect(r?.chatId).toBe('21814877098113@lid')
  })

  it('só @lid nos identificadores: usa o chat.phone', () => {
    const corpo = corpoUazapi({ message: { chatid: '21814877098113@lid', sender: '21814877098113@lid', sender_pn: '' } })
    corpo.chat = { ...corpo.chat, wa_chatid: '21814877098113@lid', phone: '+55 19 99220-8392' }
    expect(lerMensagemUazapi(corpo)?.telefone).toBe('19992208392')
  })

  it('sem número nenhum: telefone vazio (a decisão ignora), nunca o LID', () => {
    const corpo = corpoUazapi({ message: { chatid: '21814877098113@lid', sender: '21814877098113@lid' } })
    corpo.chat = { name: 'x', phone: '', wa_chatid: '21814877098113@lid' }
    expect(lerMensagemUazapi(corpo)?.telefone).toBe('')
  })

  it('🔴 anúncio no formato novo da uazapi: externalAdReply com sourceID, ou track_source meta_ads', () => {
    const ref = lerMensagemUazapi(corpoUazapi({ message: { content: { contextInfo: { externalAdReply: { sourceID: '120212345678', title: 'Telha' } } } } }))
    const ext = lerMensagemUazapi(
      corpoUazapi({ message: { content: { extendedTextMessage: { contextInfo: { externalAdReply: { ctwaClid: 'AfX'.padEnd(140, 'x') } } } } } }),
    )
    const track = lerMensagemUazapi(corpoUazapi({ message: { track_source: 'meta_ads', track_id: 'abc' } }))
    expect([ref?.anuncio, ext?.anuncio, track?.anuncio]).toEqual([true, true, true])
    expect(lerMensagemUazapi(corpoUazapi({ message: { content: 'oi' } }))?.anuncio).toBe(false)
  })

  it('mensagem da Toledo e de grupo são reconhecidas', () => {
    expect(lerMensagemUazapi(corpoUazapi({ message: { fromMe: true } }))?.deMim).toBe(true)
    expect(lerMensagemUazapi(corpoUazapi({ message: { chatid: '120363@g.us' } }))?.grupo).toBe(true)
  })
})

describe('variantesDoTelefone — o nono dígito', () => {
  it('celular com 9 casa com a conta antiga sem 9, e vice-versa', () => {
    expect(variantesDoTelefone('5519992208392')).toEqual(['19992208392', '1992208392'])
    expect(variantesDoTelefone('1992208392')).toEqual(['1992208392', '19992208392'])
  })
  it('fixo não ganha 9', () => {
    expect(variantesDoTelefone('1938432616')).toEqual(['1938432616'])
  })
})

describe('resumirConversa — nó "Edit Fields" (isFirstContact / initiatedBy)', () => {
  it('uma mensagem só, do cliente: primeiro contato iniciado pelo cliente', () => {
    expect(resumirConversa([{ fromMe: false, messageTimestamp: 2 }])).toEqual({ primeiroContato: true, iniciadaPor: 'cliente' })
  })
  it('a Toledo mandou antes: primeiro contato iniciado pela empresa', () => {
    expect(resumirConversa([{ fromMe: false, messageTimestamp: 5 }, { fromMe: true, messageTimestamp: 1 }])).toEqual({
      primeiroContato: true,
      iniciadaPor: 'empresa',
    })
  })
  it('duas do cliente: não é primeiro contato', () => {
    expect(resumirConversa([{ fromMe: false, messageTimestamp: 1 }, { fromMe: false, messageTimestamp: 2 }]).primeiroContato).toBe(false)
  })
  it('sem histórico legível não inventa', () => {
    expect(resumirConversa(undefined)).toEqual({ primeiroContato: false, iniciadaPor: null })
  })
})

describe('🔴 decidirRoleta — os ramos do n8n', () => {
  it('nó "If5": mensagem da própria Toledo é ignorada', () => {
    expect(decidirRoleta(entrada({ m: { deMim: true } })).decisao).toBe('IGNORADO')
  })

  it('nó "If13": número interno é ignorado — inclusive sem o nono dígito', () => {
    const r = decidirRoleta(entrada({ m: { telefone: '1974152899', anuncio: true }, numerosIgnorados: ['19974152899'] }))
    expect(r).toEqual({ decisao: 'IGNORADO', motivo: 'Número interno (lista de ignorados).' })
  })

  describe('lead de anúncio', () => {
    it('contato novo → roleta', () => {
      expect(decidirRoleta(entrada({ m: { anuncio: true }, contato: NOVO, conversa: null })).decisao).toBe('ROLETA')
    })
    it('🔴 cliente da carteira que volta por anúncio → a MESMA vendedora, não a roleta (diverge do n8n de propósito)', () => {
      // Rodrigo, 14/09/2026: "pra nunca uma vendedora conseguir atender o mesmo
      // cliente que a outra". No n8n ("If10" → NextSDR) ele caía com outra.
      const r = decidirRoleta(entrada({ m: { anuncio: true }, contato: ANTIGO_SEM_ABERTO, conversa: null }))
      expect(r).toEqual({ decisao: 'MESMA_VENDEDORA', motivo: 'Cliente da carteira — volta para a mesma vendedora, sem roleta.', vendedoraId: 'ana' })
    })
    it('contato no CRM SEM dona que chega por anúncio → roleta', () => {
      const r = decidirRoleta(entrada({ m: { anuncio: true }, contato: { existe: true, negocioAberto: null, vendedoraDona: null }, conversa: null }))
      expect(r.decisao).toBe('ROLETA')
    })
    it('com negócio aberto → ignora (não duplica lead)', () => {
      expect(decidirRoleta(entrada({ m: { anuncio: true }, contato: COM_ABERTO, conversa: null })).decisao).toBe('IGNORADO')
    })
    it('anúncio não precisa do histórico da conversa', () => {
      expect(decidirRoleta(entrada({ m: { anuncio: true }, conversa: null })).decisao).toBe('ROLETA')
    })
  })

  describe('orgânico, primeira mensagem', () => {
    it('nó "If9": conversa iniciada pela Toledo → ignora', () => {
      expect(decidirRoleta(entrada({ conversa: { primeiroContato: true, iniciadaPor: 'empresa' } })).decisao).toBe('IGNORADO')
    })
    it('nó "If8" → "If3": iniciada pelo cliente, contato novo → roleta', () => {
      expect(decidirRoleta(entrada({ conversa: { primeiroContato: true, iniciadaPor: 'cliente' }, contato: NOVO })).decisao).toBe('ROLETA')
    })
    it('🔴 iniciada pelo cliente, contato da carteira → a mesma vendedora', () => {
      const r = decidirRoleta(entrada({ conversa: { primeiroContato: true, iniciadaPor: 'cliente' }, contato: ANTIGO_SEM_ABERTO }))
      expect(r.decisao).toBe('MESMA_VENDEDORA')
      expect(r.vendedoraId).toBe('ana')
    })
  })

  describe('orgânico, conversa em andamento', () => {
    const andamento = { primeiroContato: false, iniciadaPor: 'cliente' as const }
    it('🔴 nó "If11": cliente da carteira sem negócio aberto → MESMA vendedora, sem roleta', () => {
      expect(decidirRoleta(entrada({ conversa: andamento, contato: ANTIGO_SEM_ABERTO }))).toEqual({
        decisao: 'MESMA_VENDEDORA',
        motivo: 'Cliente da carteira — volta para a mesma vendedora, sem roleta.',
        vendedoraId: 'ana',
      })
    })
    it('com negócio aberto → ignora', () => {
      expect(decidirRoleta(entrada({ conversa: andamento, contato: COM_ABERTO })).decisao).toBe('IGNORADO')
    })
    it('🔴 contato que o CRM não conhece → SEM_DONA (não vira lead no dia da virada)', () => {
      expect(decidirRoleta(entrada({ conversa: andamento, contato: NOVO })).decisao).toBe('SEM_DONA')
    })
  })

  it('orgânico sem histórico (uazapi fora) não chuta: SEM_DONA', () => {
    expect(decidirRoleta(entrada({ conversa: null })).decisao).toBe('SEM_DONA')
  })

  it('🔴 orgânico com negócio aberto é ignorado sem precisar do histórico — em todo ramo', () => {
    for (const conversa of [null, { primeiroContato: true, iniciadaPor: 'cliente' as const }, { primeiroContato: false, iniciadaPor: 'cliente' as const }]) {
      expect(decidirRoleta(entrada({ conversa, contato: COM_ABERTO })).decisao).toBe('IGNORADO')
    }
    expect(precisaDaConversa(msg(), COM_ABERTO)).toBe(false)
    // Cliente com dona também não precisa: volta para ela em qualquer ramo.
    expect(precisaDaConversa(msg(), ANTIGO_SEM_ABERTO)).toBe(false)
    expect(precisaDaConversa(msg(), NOVO)).toBe(true)
    expect(precisaDaConversa(msg({ anuncio: true }), NOVO)).toBe(false)
  })
})

describe('proximaDaRoleta — nó "NextSDR"', () => {
  const vendedoras = ['ana', 'bia', 'cris', 'dani', 'eva']
  it('revezamento em ordem, voltando ao começo', () => {
    let ultima: string | null = null
    const vezes: string[] = []
    for (let i = 0; i < 7; i++) {
      ultima = proximaDaRoleta(vendedoras, ultima)
      vezes.push(ultima!)
    }
    expect(vezes).toEqual(['ana', 'bia', 'cris', 'dani', 'eva', 'ana', 'bia'])
  })
  it('🔴 tirar uma vendedora não pula a vez de quem vem depois dela', () => {
    // A última foi a Bia; a Cris saiu de férias. A vez é da Dani — não da Eva.
    expect(proximaDaRoleta(['ana', 'bia', 'dani', 'eva'], 'bia')).toBe('dani')
  })
  it('última que saiu da roleta: recomeça do começo', () => {
    expect(proximaDaRoleta(['ana', 'bia'], 'cris')).toBe('ana')
  })
  it('ninguém na roleta: ninguém recebe', () => {
    expect(proximaDaRoleta([], 'ana')).toBeNull()
  })
})

it('a origem do negócio diz de onde o lead veio', () => {
  expect(origemDoLead({ anuncio: true })).toBe('WhatsApp · anúncio')
  expect(origemDoLead({ anuncio: false })).toBe('WhatsApp')
})

describe('🔴 conflitoDeCarteira — o lead manual não entra na carteira da outra', () => {
  const nomes: Record<string, string> = { ana: 'Ana', bia: 'Bia' }
  const nomeDe = (id: string) => nomes[id] ?? null
  it('telefone com negócio aberto de outra vendedora: bloqueia e diz com quem', () => {
    expect(conflitoDeCarteira(COM_ABERTO, 'ana', nomeDe)).toBe(
      'Este telefone já tem negócio aberto com Bia. Uma vendedora não atende o cliente da outra.',
    )
  })
  it('cliente da carteira de outra vendedora: bloqueia', () => {
    expect(conflitoDeCarteira(ANTIGO_SEM_ABERTO, 'bia', nomeDe)).toBe('Este cliente é da carteira de Ana. Crie o lead na carteira dela.')
  })
  it('a própria dona pode criar; contato novo passa', () => {
    expect(conflitoDeCarteira(ANTIGO_SEM_ABERTO, 'ana', nomeDe)).toBeNull()
    expect(conflitoDeCarteira(COM_ABERTO, 'bia', nomeDe)).toBeNull()
    expect(conflitoDeCarteira(NOVO, 'ana', nomeDe)).toBeNull()
  })
})

describe('🔴 esperarAVezDoTelefone — uma mensagem por vez por telefone (a fila do n8n)', () => {
  const semDormir = async () => {}
  it('ocupado e depois livre: espera e segue com a reserva nova', async () => {
    const respostas: ('ocupado' | 'nova')[] = ['ocupado', 'ocupado', 'nova']
    const esperas: number[] = []
    const r = await esperarAVezDoTelefone(async () => respostas.shift()!, { esperaMs: 1500, dormir: async (ms) => void esperas.push(ms) })
    expect(r).toBe('nova')
    expect(esperas).toEqual([1500, 1500])
  })
  it('mensagem repetida não espera', async () => {
    let chamadas = 0
    expect(await esperarAVezDoTelefone(async () => (chamadas++, 'repetida'), { dormir: semDormir })).toBe('repetida')
    expect(chamadas).toBe(1)
  })
  it('esgotou as tentativas: devolve ocupado sem dormir depois da última', async () => {
    let dormidas = 0
    let chamadas = 0
    const r = await esperarAVezDoTelefone(async () => (chamadas++, 'ocupado'), { tentativas: 4, dormir: async () => void dormidas++ })
    expect(r).toBe('ocupado')
    expect(chamadas).toBe(4)
    expect(dormidas).toBe(3)
  })
})
