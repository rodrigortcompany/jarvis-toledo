/**
 * A ROLETA DO WHATSAPP — quem atende o lead que chega no número central.
 *
 * 🔴 ORIGEM (Rodrigo, 14/09/2026): "Integração de WhatsApp para roleta ... Vamos
 * precisar ter a MESMA ROLETA, porém, o CRM será dentro do sistema deles".
 *
 * A roleta de hoje mora em dois fluxos do n8n de um terceiro ("[TOLEDOMETAIS] -
 * Wa -> PIpedrive" e "- NextSDR"), que criam pessoa e negócio no Pipedrive. Este
 * módulo reproduz AS DECISÕES daqueles fluxos, ramo a ramo, sem I/O — cada ramo
 * tem teste com o nome do nó do n8n de onde veio.
 *
 * O que o n8n decide, por mensagem do WhatsApp central:
 *
 *   1. Mensagem da própria Toledo (`fromMe`) ou de um dos números internos: ignora.
 *   2. LEAD DE ANÚNCIO (`conversionSource = FB_Ads` ou `entryPointConversionSource
 *      = click_to_chat_link`): com negócio aberto, ignora; sem negócio aberto — seja
 *      contato novo ou antigo —, vai para a ROLETA.
 *   3. ORGÂNICO, primeira mensagem do cliente:
 *      - conversa começada pela Toledo: ignora;
 *      - começada pelo cliente e contato novo: ROLETA;
 *      - começada pelo cliente e contato já existe: ignora.
 *   4. ORGÂNICO, conversa em andamento: contato existente sem negócio aberto ganha
 *      negócio novo com a MESMA vendedora (a carteira não se quebra); com negócio
 *      aberto, ignora.
 *
 * 🔴 A CARTEIRA MANDA (Rodrigo, 14/09/2026: "pra nunca uma vendedora conseguir
 * atender o mesmo cliente que a outra"). No n8n, contato antigo que voltava por
 * ANÚNCIO ia para a roleta — e caía com outra vendedora. Aqui, contato que já tem
 * dona no Toledo OS volta SEMPRE para ela, em qualquer ramo; a roleta só distribui
 * quem não tem dona. Com negócio aberto, a mensagem é ignorada (a dona já atende).
 *
 * ⚠️ OUTRO RAMO DIVERGE DE PROPÓSITO: conversa em andamento com contato que o CRM não
 * conhece. No n8n isso criava negócio para o usuário da integração — funcionava
 * porque o Pipedrive já tinha a base inteira. O Toledo OS começou em 01/09 quase
 * vazio: repetir a regra transformaria cada conversa antiga com cliente em "lead"
 * no dia da virada. Aqui ela vira `SEM_DONA`: registrada para o gestor, sem criar
 * negócio. Decisão a confirmar com o Rodrigo na virada.
 *
 * ⚠️ O ramo da ETIQUETA do WhatsApp (label `559185878164:1`) NÃO foi reproduzido:
 * no n8n ele consulta a instância de OUTRO cliente ("marquesealves") sem token, ou
 * seja, nunca funcionou.
 */

import { normalizarTelefone } from '@/domain/contato-obrigatorio'

export type ModoRoleta = 'DESLIGADA' | 'TESTE' | 'LIGADA'
export const MODOS_ROLETA: { valor: ModoRoleta; rotulo: string; explicacao: string }[] = [
  { valor: 'DESLIGADA', rotulo: 'Desligada', explicacao: 'Mensagens do WhatsApp são recebidas e descartadas. Nada é criado.' },
  {
    valor: 'TESTE',
    rotulo: 'Modo teste',
    explicacao: 'Anota quem receberia cada lead, sem criar negócio. Serve para comparar com a roleta de hoje antes da virada.',
  },
  { valor: 'LIGADA', rotulo: 'Ligada', explicacao: 'Cada lead novo vira negócio em "Novo lead", na carteira da vendedora da vez.' },
]

export type Decisao = 'IGNORADO' | 'ROLETA' | 'MESMA_VENDEDORA' | 'SEM_DONA'

/** A mensagem, como a uazapi manda — só o que a roleta usa. */
export interface MensagemRecebida {
  mensagemId: string
  /** `5519...@s.whatsapp.net` — é por ele que a uazapi devolve o histórico. */
  chatId: string
  /** DDD + número, sem 55 e sem máscara (a chave de dedupe do CRM). */
  telefone: string
  nome: string | null
  deMim: boolean
  grupo: boolean
  anuncio: boolean
  /** Número dono da instância (o WhatsApp central), só dígitos. */
  dono: string | null
}

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {})
const texto = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

/**
 * Lê o corpo do webhook da uazapi. Devolve `null` para o que não é mensagem
 * (evento de etiqueta, presença, status) — a rota responde 200 e segue.
 */
export function lerMensagemUazapi(corpo: unknown): MensagemRecebida | null {
  const b = obj(corpo)
  if (texto(b.EventType) !== 'messages') return null
  const m = obj(b.message)
  const chat = obj(b.chat)
  const chatId = texto(m.chatid) || texto(chat.wa_chatid)
  const mensagemId = texto(m.messageid) || texto(m.id)
  if (!chatId || !mensagemId) return null

  return {
    mensagemId,
    chatId,
    telefone: telefoneReal(m, chat),
    nome: texto(m.senderName) || texto(chat.name) || null,
    deMim: m.fromMe === true,
    grupo: m.isGroup === true || chatId.endsWith('@g.us'),
    anuncio: veioDeAnuncio(m),
    dono: texto(b.owner).replace(/\D/g, '') || null,
  }
}

/**
 * 🔴 O NÚMERO DE VERDADE, não o `@lid`. O WhatsApp esconde o número de alguns
 * contatos atrás de um identificador de privacidade (`21814877098113@lid`), e ele
 * pode vir no `chatid`. A uazapi resolve o número real em `sender_pn` — é o que a
 * RastreIA usa nesta mesma conta. Sem isso, o "telefone" do lead seria o LID: não
 * casaria com a carteira e o cliente antigo cairia na roleta como novo.
 */
function telefoneReal(m: Obj, chat: Obj): string {
  const jids = [texto(m.sender_pn), texto(m.chatid), texto(chat.wa_chatid), texto(m.sender)]
  const doWhatsapp = jids.find((j) => j.endsWith('@s.whatsapp.net') || j.endsWith('@c.us'))
  if (doWhatsapp) return normalizarTelefone(doWhatsapp.split('@')[0])
  // Só LID nos JIDs: o `chat.phone` ("+55 48 3197-0469") ainda traz o número.
  const telefoneDoChat = texto(chat.phone).replace(/\D/g, '')
  if (telefoneDoChat.length >= 10) return normalizarTelefone(telefoneDoChat)
  return ''
}

/**
 * Lead de anúncio. Os dois critérios do n8n (nó "If") e mais os formatos que a
 * uazapi passou a mandar depois (vistos pela RastreIA nesta conta): o referral do
 * anúncio em `externalAdReply` (com `sourceID`/`ctwaClid`) e `track_source`.
 */
function veioDeAnuncio(m: Obj): boolean {
  const conteudo = obj(m.content)
  const contextos = [obj(m.contextInfo), obj(conteudo.contextInfo), obj(obj(conteudo.extendedTextMessage).contextInfo)]
  for (const ctx of contextos) {
    if (texto(ctx.conversionSource) === 'FB_Ads' || texto(ctx.entryPointConversionSource) === 'click_to_chat_link') return true
    const ad = obj(ctx.externalAdReply)
    if (texto(ad.sourceID) || texto(ad.sourceId) || texto(ad.ctwaClid) || texto(ctx.ctwaClid)) return true
  }
  return texto(m.track_source) === 'meta_ads'
}

/**
 * O mesmo celular com e sem o nono dígito. Conta antiga de WhatsApp às vezes
 * chega como `19 9220-8392` (10 dígitos) e o cadastro tem `19 99220-8392`.
 */
export function variantesDoTelefone(telefone: string): string[] {
  const d = normalizarTelefone(telefone)
  if (d.length === 11 && d[2] === '9') return [d, d.slice(0, 2) + d.slice(3)]
  if (d.length === 10 && /[6-9]/.test(d[2])) return [d, `${d.slice(0, 2)}9${d.slice(2)}`]
  return d ? [d] : []
}

/** O histórico da conversa na uazapi (`/message/find`), só o que decide. */
export interface ResumoConversa {
  /** O cliente mandou exatamente UMA mensagem até agora (nó "Edit Fields": `isFirstContact`). */
  primeiroContato: boolean
  /** Quem mandou a primeira mensagem da conversa (nó "Edit Fields": `initiatedBy`). */
  iniciadaPor: 'cliente' | 'empresa' | null
}

export function resumirConversa(mensagens: unknown): ResumoConversa {
  const lista = (Array.isArray(mensagens) ? mensagens : []).map(obj)
  const doCliente = lista.filter((m) => m.fromMe === false)
  const ordenada = [...lista].sort((a, b) => Number(a.messageTimestamp ?? 0) - Number(b.messageTimestamp ?? 0))
  const primeira = ordenada[0]
  return {
    primeiroContato: doCliente.length === 1,
    iniciadaPor: primeira ? (primeira.fromMe === true ? 'empresa' : 'cliente') : null,
  }
}

/** O que o CRM sabe desse telefone. */
export interface ContatoNoCrm {
  existe: boolean
  /** Vendedora com negócio ABERTO para o contato (o mais recente), se houver. */
  negocioAberto: { vendedorId: string | null } | null
  /** Dona da carteira: vendedora do negócio mais recente ou a do cadastro do cliente. */
  vendedoraDona: string | null
}

export interface EntradaDecisao {
  mensagem: MensagemRecebida
  numerosIgnorados: string[]
  contato: ContatoNoCrm
  /** `null` quando o histórico não foi lido (só é preciso no orgânico). */
  conversa: ResumoConversa | null
}

export interface Resultado {
  decisao: Decisao
  motivo: string
  /** Em MESMA_VENDEDORA, quem recebe. */
  vendedoraId?: string | null
}

const ig = (motivo: string): Resultado => ({ decisao: 'IGNORADO', motivo })

export function decidirRoleta(e: EntradaDecisao): Resultado {
  const { mensagem: m, contato: c } = e
  // Nó "If5": só mensagem do CLIENTE.
  if (m.deMim) return ig('Mensagem enviada pela Toledo.')
  if (m.grupo) return ig('Mensagem de grupo.')
  if (!m.telefone) return ig('Mensagem sem telefone.')
  // Nó "If13": os números internos.
  const ignorados = new Set(e.numerosIgnorados.flatMap(variantesDoTelefone))
  if (variantesDoTelefone(m.telefone).some((t) => ignorados.has(t))) return ig('Número interno (lista de ignorados).')

  // Nós "If3"/"If10"/"If11": com negócio aberto ninguém mexe — a dona já atende.
  // Decidir antes poupa a consulta do histórico na uazapi a cada mensagem.
  if (c.negocioAberto) return ig('Contato com negócio aberto.')

  // 🔴 A carteira manda: contato com dona volta para ela, venha de onde vier.
  if (c.existe && c.vendedoraDona) {
    return { decisao: 'MESMA_VENDEDORA', motivo: 'Cliente da carteira — volta para a mesma vendedora, sem roleta.', vendedoraId: c.vendedoraDona }
  }

  if (m.anuncio) {
    // Nó "If": anúncio sem dona vai para a roleta, sem precisar do histórico.
    return { decisao: 'ROLETA', motivo: c.existe ? 'Anúncio · contato sem vendedora dona.' : 'Anúncio · contato novo.' }
  }

  if (!e.conversa) return { decisao: 'SEM_DONA', motivo: 'Orgânico sem histórico da conversa (a uazapi não respondeu).' }

  if (e.conversa.primeiroContato) {
    // Nó "If9": a Toledo puxou a conversa — não é lead que chegou.
    if (e.conversa.iniciadaPor === 'empresa') return ig('Conversa iniciada pela Toledo.')
    // Nó "If8": começou pelo cliente e ninguém é dona dele.
    return { decisao: 'ROLETA', motivo: c.existe ? 'Orgânico · primeira mensagem de contato sem dona.' : 'Orgânico · primeira mensagem de contato novo.' }
  }

  // Conversa em andamento sem dona — nós "Search a person4" → "If12".
  if (c.existe) return { decisao: 'SEM_DONA', motivo: 'Contato no CRM sem vendedora dona.' }
  return { decisao: 'SEM_DONA', motivo: 'Conversa em andamento com contato que o CRM não conhece.' }
}

/**
 * 🔴 TRAVA DE CARTEIRA NO LEAD MANUAL — a mesma regra da roleta, do outro lado.
 *
 * Criar lead para um telefone que já é de outra vendedora é o jeito mais simples
 * de duas atenderem o mesmo cliente. Devolve a mensagem para a tela, ou `null`
 * quando pode seguir.
 */
export function conflitoDeCarteira(
  contato: ContatoNoCrm,
  vendedoraId: string | null,
  nomeDe: (id: string) => string | null,
): string | null {
  const aberto = contato.negocioAberto?.vendedorId ?? null
  if (aberto && aberto !== vendedoraId) {
    return `Este telefone já tem negócio aberto com ${nomeDe(aberto) ?? 'outra vendedora'}. Uma vendedora não atende o cliente da outra.`
  }
  const dona = contato.vendedoraDona
  if (dona && dona !== vendedoraId) {
    return `Este cliente é da carteira de ${nomeDe(dona) ?? 'outra vendedora'}. Crie o lead na carteira dela.`
  }
  return null
}

/**
 * A vez de quem — nó "NextSDR": revezamento em ordem, voltando ao começo.
 *
 * Guarda a ÚLTIMA vendedora, não a posição: o n8n guardava o índice, e tirar uma
 * vendedora do meio da lista pulava a vez da seguinte. Pela última, quem sai não
 * embaralha a ordem de quem fica.
 */
export function proximaDaRoleta(participantes: string[], ultima: string | null): string | null {
  if (participantes.length === 0) return null
  const i = ultima ? participantes.indexOf(ultima) : -1
  return participantes[(i + 1) % participantes.length]
}

export type Reserva = 'nova' | 'repetida' | 'ocupado'

/**
 * 🔴 UMA MENSAGEM POR VEZ POR TELEFONE — o que o n8n fazia com a fila do RabbitMQ
 * (`parallelMessages: 1`). "Oi" e "quero orçamento" do mesmo lead chegam juntos;
 * sem esperar a vez, cada um veria o contato sem negócio e giraria a roleta.
 *
 * `ocupado` = outra mensagem do mesmo telefone está sendo decidida agora: espera e
 * tenta de novo. Esgotadas as tentativas, devolve `ocupado` e a rota responde erro
 * para a uazapi reenviar mais tarde.
 */
export async function esperarAVezDoTelefone(
  reservar: () => Promise<Reserva>,
  opcoes: { tentativas?: number; esperaMs?: number; dormir?: (ms: number) => Promise<void> } = {},
): Promise<Reserva> {
  const tentativas = opcoes.tentativas ?? 6
  const esperaMs = opcoes.esperaMs ?? 1500
  const dormir = opcoes.dormir ?? ((ms: number) => new Promise<void>((ok) => setTimeout(ok, ms)))
  for (let i = 0; i < tentativas; i++) {
    const r = await reservar()
    if (r !== 'ocupado') return r
    if (i < tentativas - 1) await dormir(esperaMs)
  }
  return 'ocupado'
}

/** Quando a rota precisa ler o histórico da conversa na uazapi. */
export function precisaDaConversa(m: Pick<MensagemRecebida, 'anuncio' | 'deMim' | 'grupo'>, c: ContatoNoCrm): boolean {
  return !m.anuncio && !m.deMim && !m.grupo && !c.negocioAberto && !(c.existe && c.vendedoraDona)
}

/** Origem gravada no negócio (o funil e os relatórios filtram por ela). */
export function origemDoLead(m: Pick<MensagemRecebida, 'anuncio'>): string {
  return m.anuncio ? 'WhatsApp · anúncio' : 'WhatsApp'
}
