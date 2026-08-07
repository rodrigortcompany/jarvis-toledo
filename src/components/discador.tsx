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

import { useCallback, useEffect, useRef, useState } from 'react'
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

export function Discador() {
  const [situacao, setSituacao] = useState<Situacao>('PARADO')
  const [detalhe, setDetalhe] = useState<string | null>(null)
  const [mudo, setMudo] = useState(false)
  const uaRef = useRef<unknown>(null)
  const sessaoRef = useRef<unknown>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)

  const desligar = useCallback(() => {
    const s = sessaoRef.current as { terminate?: () => void } | null
    try { s?.terminate?.() } catch { /* já encerrada */ }
    sessaoRef.current = null
  }, [])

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

  // Sem ramal não há discador — e o botão de ligar já explica isso na tela do
  // lead. Ocupar espaço fixo com "você não tem telefone" seria ruído diário.
  if (situacao === 'SEM_RAMAL') return null

  const emChamada = situacao === 'EM_CHAMADA' || situacao === 'TOCANDO'

  return (
    <>
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <audio ref={audioRef} autoPlay />
      <div
        className={`fixed bottom-4 left-4 z-50 flex items-center gap-2.5 rounded-xl border bg-white px-3 py-2 shadow-lg transition ${
          emChamada ? 'border-verde' : 'border-gray-200'
        }`}
      >
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${COR[situacao]}`} aria-hidden />
        <div className="min-w-0">
          <p className="text-xs font-bold text-grafite">{ROTULO[situacao]}</p>
          {detalhe && situacao === 'ERRO' && <p className="truncate text-[10px] text-gray-400">{detalhe}</p>}
          {situacao === 'PRONTO' && <p className="text-[10px] text-gray-400">discador no navegador</p>}
        </div>

        {emChamada && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={alternarMudo}
              className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                mudo ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {mudo ? 'Mudo' : 'Mutar'}
            </button>
            <button
              type="button"
              onClick={desligar}
              className="rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-red-700"
            >
              Desligar
            </button>
          </div>
        )}
      </div>
    </>
  )
}
