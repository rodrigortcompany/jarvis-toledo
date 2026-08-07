'use client'

// DISCADOR DENTRO DO TOLEDO OS — sem extensão, sem app.
//
// Rodrigo (07/08/2026): "quero dentro da própria tela do Toledo OS."
//
// COMO FUNCIONA: o navegador registra o ramal SIP em `wss://<domínio>:6443` via
// JsSIP — exatamente o que a extensão do Chrome da API4COM faz por dentro. Com
// o ramal registrado AQUI, a central tem para onde tocar, e a conversa acontece
// na aba aberta.
//
// ⚠️ O `POST /dialer` CONTINUA SENDO QUEM INICIA. Seria mais curto discar direto
// pelo SIP, mas aí a ligação nasceria fora do fluxo da central e perderia o
// `metadata` — sem ele o webhook não sabe a qual lead pertence, e o histórico
// (quem ligou, duração, gravação) deixa de existir. O discador é o APARELHO; a
// central continua sendo a operadora.
//
// ⚠️ Fica no layout do painel, não na página do lead: navegar entre telas
// desmontaria o componente e derrubaria o registro no meio da conversa.

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { minhasCredenciaisSip, type CredenciaisSip } from '@/app/painel/crm/credenciais-sip'

type Situacao = 'PARADO' | 'CONECTANDO' | 'PRONTO' | 'TOCANDO' | 'EM_CHAMADA' | 'SEM_RAMAL' | 'ERRO'

const ROTULO: Record<Situacao, string> = {
  PARADO: 'Discador desligado',
  CONECTANDO: 'Conectando…',
  PRONTO: 'Pronto para ligar',
  TOCANDO: 'Chamando…',
  EM_CHAMADA: 'Em ligação',
  SEM_RAMAL: 'Sem ramal cadastrado',
  ERRO: 'Discador fora do ar',
}

const COR: Record<Situacao, string> = {
  PARADO: 'bg-gray-300',
  CONECTANDO: 'bg-amber-400 animate-pulse',
  PRONTO: 'bg-green-500',
  TOCANDO: 'bg-blue-500 animate-pulse',
  EM_CHAMADA: 'bg-green-600 animate-pulse',
  SEM_RAMAL: 'bg-gray-300',
  ERRO: 'bg-red-500',
}

/** Com quem se está falando — para a barra saber o que mostrar em qualquer tela. */
export interface DestinoLigacao {
  nome: string | null
  telefone: string | null
  /** Para o link "voltar ao lead" enquanto a conversa acontece. */
  negocioId: string | null
}

export interface EstadoDiscador {
  situacao: Situacao
  detalhe: string | null
  emChamada: boolean
  mudo: boolean
  desligar: () => void
  alternarMudo: () => void
  /** O botão Ligar avisa quem está chamando — a barra vive fora da página. */
  definirDestino: (d: DestinoLigacao) => void
}

const Ctx = createContext<EstadoDiscador | null>(null)

/**
 * Estado do discador para quem precisar — hoje, o botão Ligar.
 *
 * ⚠️ CONTEXTO, e não uma caixinha própria na tela. Rodrigo (07/08/2026): "esse
 * pronto pra ligar aqui tá zuado, precisa ficar junto com botão de cima". Dois
 * lugares dizendo a mesma coisa é ruído: o estado do telefone só importa no
 * instante em que se vai usar o telefone, e é ali que ele deve estar.
 */
export function useDiscador(): EstadoDiscador | null {
  return useContext(Ctx)
}

export function DiscadorProvider({ children }: { children: React.ReactNode }) {
  const [situacao, setSituacao] = useState<Situacao>('PARADO')
  const [detalhe, setDetalhe] = useState<string | null>(null)
  const [mudo, setMudo] = useState(false)
  const [destino, setDestino] = useState<DestinoLigacao | null>(null)
  // Segundos desde que a conversa começou. Zera ao desligar.
  const [segundos, setSegundos] = useState(0)
  const uaRef = useRef<unknown>(null)
  const sessaoRef = useRef<unknown>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)

  const desligar = useCallback(() => {
    const s = sessaoRef.current as { terminate?: () => void } | null
    try { s?.terminate?.() } catch { /* já encerrada */ }
    sessaoRef.current = null
  }, [])

  // ⚠️ O cronômetro conta a partir de EM_CHAMADA, não do clique: o tempo que a
  // central leva tocando não é conversa, e cobrar/contar aquilo como ligação
  // faria toda chamada parecer mais longa do que foi.
  useEffect(() => {
    if (situacao !== 'EM_CHAMADA') {
      setSegundos(0)
      return
    }
    const t = setInterval(() => setSegundos((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [situacao])

  useEffect(() => {
    let vivo = true
    type AgenteSip = { start: () => void; stop: () => void; on: (e: string, f: (x: unknown) => void) => void }
    let ua: AgenteSip | null = null

    ;(async () => {
      const cred: CredenciaisSip | null = await minhasCredenciaisSip()
      if (!vivo) return
      if (!cred) { setSituacao('SEM_RAMAL'); return }

      setSituacao('CONECTANDO')
      try {
        // Import dinâmico: a lib só entra no bundle de quem tem ramal, e só
        // quando a página já está de pé — não atrasa o primeiro desenho.
        const JsSIP = (await import('jssip')).default
        if (!vivo) return

        const socket = new JsSIP.WebSocketInterface(cred.socket)
        const agente = new JsSIP.UA({
          sockets: [socket],
          uri: `sip:${cred.ramal}@${cred.dominio}`,
          password: cred.senha,
          display_name: cred.nome,
          register: true,
          session_timers: false,
        }) as unknown as AgenteSip
        ua = agente
        uaRef.current = agente

        const on = (evento: string, f: (x: unknown) => void) => agente.on(evento, f)

        on('registered', () => vivo && setSituacao('PRONTO'))
        on('unregistered', () => vivo && setSituacao('PARADO'))
        on('disconnected', () => vivo && setSituacao('ERRO'))
        on('registrationFailed', (e) => {
          if (!vivo) return
          setSituacao('ERRO')
          setDetalhe((e as { cause?: string })?.cause ?? null)
        })

        // ⚠️ A CHAMADA CHEGA COMO ENTRANTE. A central liga para o ramal e só
        // depois disca para o cliente — do ponto de vista do navegador, quem
        // está ligando é a própria central.
        on('newRTCSession', (ev) => {
          const sessao = (ev as { session: Record<string, unknown> }).session
          sessaoRef.current = sessao
          const s = sessao as unknown as {
            direction: string
            answer: (o: unknown) => void
            on: (e: string, f: () => void) => void
            connection: RTCPeerConnection
          }

          s.on('ended', () => { if (vivo) { setSituacao('PRONTO'); setMudo(false) } })
          s.on('failed', () => { if (vivo) { setSituacao('PRONTO'); setMudo(false) } })
          s.on('confirmed', () => {
            if (vivo) setSituacao('EM_CHAMADA')
            // Liga o áudio remoto no <audio> — sem isto a chamada conecta em
            // silêncio, que é o bug mais confuso possível: "ligou e não fala".
            try {
              const receivers = s.connection.getReceivers()
              const faixa = receivers.map((r) => r.track).find((t) => t && t.kind === 'audio')
              if (faixa && audioRef.current) {
                audioRef.current.srcObject = new MediaStream([faixa])
                void audioRef.current.play()
              }
            } catch { /* navegador sem permissão de áudio */ }
          })

          if (s.direction === 'incoming') {
            setSituacao('TOCANDO')
            // Atende sozinho: quem clicou em Ligar no CRM já disse que quer
            // falar — pedir "atender" de novo é um passo a mais para a mesma
            // decisão, e é onde a ligação se perde.
            s.answer({ mediaConstraints: { audio: true, video: false } })
          }
        })

        agente.start()
      } catch (e) {
        if (vivo) { setSituacao('ERRO'); setDetalhe(e instanceof Error ? e.message : null) }
      }
    })()

    return () => {
      vivo = false
      try { (uaRef.current as { stop?: () => void } | null)?.stop?.() } catch { /* nada */ }
    }
  }, [])

  function alternarMudo() {
    const s = sessaoRef.current as { mute?: (o: unknown) => void; unmute?: (o: unknown) => void } | null
    if (!s) return
    if (mudo) s.unmute?.({ audio: true })
    else s.mute?.({ audio: true })
    setMudo(!mudo)
  }

  const emChamada = situacao === 'EM_CHAMADA' || situacao === 'TOCANDO'

  return (
    <Ctx.Provider value={{ situacao, detalhe, emChamada, mudo, desligar, alternarMudo, definirDestino: setDestino }}>
      {/* O áudio remoto vive aqui, no provider: preso a um botão, sumiria da
          árvore quando a pessoa navegasse e a chamada emudeceria no meio. */}
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <audio ref={audioRef} autoPlay />
      {children}

      {/* BARRA DA LIGAÇÃO EM CURSO — segue a pessoa por todas as telas.
          Rodrigo (07/08/2026): "quando vou para outra TELA, a ligação continua
          (deve ficar assim), mas o atendente não vê que está na ligação".

          ⚠️ Só existe DURANTE a chamada. Uma barra permanente vira moldura que
          o olho aprende a ignorar; esta aparece justamente quando há algo
          acontecendo, e some sozinha ao desligar. */}
      {emChamada && <BarraEmLigacao destino={destino} segundos={segundos} tocando={situacao === 'TOCANDO'} mudo={mudo} onMudo={alternarMudo} onDesligar={desligar} />}
    </Ctx.Provider>
  )
}

/** `93` → `1:33`. Relógio curto: na barra cada caractere disputa espaço. */
function relogio(seg: number): string {
  const m = Math.floor(seg / 60)
  const s = seg % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

function BarraEmLigacao({
  destino,
  segundos,
  tocando,
  mudo,
  onMudo,
  onDesligar,
}: {
  destino: DestinoLigacao | null
  segundos: number
  tocando: boolean
  mudo: boolean
  onMudo: () => void
  onDesligar: () => void
}) {
  return (
    <div className="fixed inset-x-0 top-0 z-[60] flex justify-center px-3 pt-3">
      <div className="flex w-full max-w-2xl items-center gap-3 rounded-xl border border-verde/40 bg-verde-escuro px-4 py-2.5 text-white shadow-xl">
        <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden>
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white/70" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-white" />
        </span>

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold leading-tight">
            {tocando ? 'Chamando' : 'Em ligação'}
            {destino?.nome ? ` · ${destino.nome}` : ''}
          </p>
          <p className="truncate text-[11px] text-white/70">
            {destino?.telefone ?? ''}
            {!tocando && ` · ${relogio(segundos)}`}
          </p>
        </div>

        {/* Voltar ao lead: quem atendeu e navegou precisa registrar o que
            combinou, e caçar o card no meio da conversa custa a conversa. */}
        {destino?.negocioId && (
          <a
            href={`/painel/crm/${destino.negocioId}`}
            className="hidden shrink-0 rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-bold transition hover:bg-white/25 sm:inline-block"
          >
            Abrir o lead
          </a>
        )}

        <button
          type="button"
          onClick={onMudo}
          className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
            mudo ? 'bg-amber-400 text-amber-950' : 'bg-white/15 hover:bg-white/25'
          }`}
        >
          {mudo ? 'Mudo' : 'Mutar'}
        </button>
        <button
          type="button"
          onClick={onDesligar}
          className="shrink-0 rounded-lg bg-red-600 px-3 py-1 text-[11px] font-bold transition hover:bg-red-700"
        >
          Desligar
        </button>
      </div>
    </div>
  )
}
