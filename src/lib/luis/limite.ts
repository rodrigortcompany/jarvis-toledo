import 'server-only'

/**
 * TETO DE USO DO LUÍS, por pessoa.
 *
 * Por que existe: cada mensagem no chat pode virar até 6 chamadas ao modelo
 * (MAX_ITER no agente), e cada áudio pode ter até 24 MB — que no Whisper é
 * cobrado por minuto de áudio. Sem teto, um `setInterval` no console do
 * navegador (ou uma tela que trava em loop de retry) vira fatura, e o primeiro
 * sinal seria o extrato da OpenAI.
 *
 * ⚠️ LIMITAÇÃO HONESTA: a contagem vive na MEMÓRIA da instância. Na Vercel cada
 * instância serverless tem a sua, então quem espalhar requisições por muitas
 * instâncias em paralelo escapa parcialmente. Isso segura o caso real (uma aba
 * repetindo contra a instância quente) e não segura um ataque distribuído
 * deliberado. O teto durável de verdade é contador no banco ou no Upstash —
 * fica pra quando houver volume que justifique a dependência.
 *
 * Os números são generosos de propósito: ninguém trabalhando deve esbarrar.
 */

interface Teto {
  porMinuto: number
  porHora: number
}

export const TETO_CHAT: Teto = { porMinuto: 15, porHora: 200 }
export const TETO_AUDIO: Teto = { porMinuto: 8, porHora: 60 }

const MINUTO = 60_000
const HORA = 60 * MINUTO

// chave = `${balde}:${user_id}` → instantes das chamadas recentes
const registros = new Map<string, number[]>()

export interface Veredito {
  liberado: boolean
  /** Segundos até poder tentar de novo (vira o header Retry-After). */
  esperarSegundos: number
}

/**
 * Registra uma chamada e diz se ela pode seguir.
 *
 * `agora` é injetável só pra teste — em produção usa o relógio.
 */
export function consumir(balde: string, userId: string, teto: Teto, agora: number = Date.now()): Veredito {
  const chave = `${balde}:${userId}`
  // Só o que aconteceu na última hora importa; o resto é descartado aqui
  // mesmo, o que também evita o Map crescer sem fim.
  const recentes = (registros.get(chave) ?? []).filter((t) => agora - t < HORA)

  const noMinuto = recentes.filter((t) => agora - t < MINUTO).length
  if (noMinuto >= teto.porMinuto) {
    const maisAntigoDoMinuto = recentes.filter((t) => agora - t < MINUTO)[0]
    registros.set(chave, recentes)
    return { liberado: false, esperarSegundos: Math.max(1, Math.ceil((MINUTO - (agora - maisAntigoDoMinuto)) / 1000)) }
  }
  if (recentes.length >= teto.porHora) {
    registros.set(chave, recentes)
    return { liberado: false, esperarSegundos: Math.max(1, Math.ceil((HORA - (agora - recentes[0])) / 1000)) }
  }

  recentes.push(agora)
  registros.set(chave, recentes)
  return { liberado: true, esperarSegundos: 0 }
}

/** Só pra teste: zera a contagem. */
export function limparLimites(): void {
  registros.clear()
}
