'use client'

// "Bonequinho Luís" (ADENDO A5) — chat interno flutuante do Toledo OS.
// Client Component (precisa de estado/interação). Fala com /api/luis.
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { cls } from '@/components/ui'

/**
 * Leva o rascunho para a tela sem gravar nada no banco: guarda no sessionStorage
 * e navega. O CRM lê, preenche o formulário e a PESSOA confirma — que é a regra
 * do Rodrigo ("ir preenchendo na TELA após a pessoa confirmar").
 */
const CHAVE_RASCUNHO = 'toledo:rascunho-orcamento'

type Papel = 'user' | 'luis'
type Msg = { de: Papel; texto: string; ferramentas?: string[]; rascunho?: unknown }

const SUGESTOES = [
  'Resumo de hoje',
  'Pedidos sem pagamento',
  'Máquinas paradas',
  'O que está em produção',
  'Estoque de bobina baixo',
]

/** Mascote do Luís — operário de capacete. Usa currentColor (branco no botão verde). */
function LuisAvatar({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M7 19a13 12 0 0 1 26 0" fill="currentColor" fillOpacity="0.16" />
      <line x1="5" y1="19" x2="35" y2="19" />
      <line x1="20" y1="6.6" x2="20" y2="10.2" />
      <circle cx="20" cy="26" r="9.4" fill="currentColor" fillOpacity="0.12" />
      <circle cx="16.6" cy="25" r="1.25" fill="currentColor" stroke="none" />
      <circle cx="23.4" cy="25" r="1.25" fill="currentColor" stroke="none" />
      <path d="M16.2 29q3.8 2.8 7.6 0" />
    </svg>
  )
}

export default function LuisWidget({ nome }: { nome?: string }) {
  const [aberto, setAberto] = useState(false)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [texto, setTexto] = useState('')
  const [carregando, setCarregando] = useState(false)
  const fimRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // ── Áudio (Rodrigo, 28/07): a pessoa fala, o Whisper transcreve e o texto cai
  // no campo para ela CONFERIR E EDITAR antes de enviar. A confirmação humana
  // fica no meio de propósito — áudio mal entendido viraria pedido errado.
  const [gravando, setGravando] = useState(false)
  const [transcrevendo, setTranscrevendo] = useState(false)
  const [avisoAudio, setAvisoAudio] = useState<string | null>(null)
  const router = useRouter()
  const gravadorRef = useRef<MediaRecorder | null>(null)
  const pedacosRef = useRef<Blob[]>([])

  async function alternarGravacao() {
    setAvisoAudio(null)
    if (gravando) {
      gravadorRef.current?.stop()
      return
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setAvisoAudio('Este navegador não permite gravar áudio.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const rec = new MediaRecorder(stream)
      pedacosRef.current = []
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) pedacosRef.current.push(e.data)
      }
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop())
        setGravando(false)
        const blob = new Blob(pedacosRef.current, { type: rec.mimeType || 'audio/webm' })
        if (blob.size < 1200) {
          setAvisoAudio('Áudio muito curto. Segura o botão e fala de novo.')
          return
        }
        setTranscrevendo(true)
        try {
          const fd = new FormData()
          fd.append('audio', blob, 'audio.webm')
          const r = await fetch('/api/luis/transcrever', { method: 'POST', body: fd })
          const data = (await r.json()) as { texto?: string; erro?: string }
          if (!r.ok || !data.texto) {
            setAvisoAudio(data.erro ?? 'Não consegui transcrever.')
          } else {
            // NÃO envia sozinho: joga no campo para ela conferir e corrigir.
            setTexto(data.texto)
            setAvisoAudio('Confira o que eu entendi e ajuste se precisar antes de enviar.')
            inputRef.current?.focus()
          }
        } catch {
          setAvisoAudio('Falha ao enviar o áudio.')
        } finally {
          setTranscrevendo(false)
        }
      }
      rec.start()
      gravadorRef.current = rec
      setGravando(true)
    } catch {
      setAvisoAudio('Preciso da permissão do microfone para gravar.')
    }
  }

  useEffect(() => {
    if (aberto) fimRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [msgs, carregando, aberto])

  useEffect(() => {
    if (aberto) inputRef.current?.focus()
  }, [aberto])

  async function enviar(pergunta: string) {
    const q = pergunta.trim()
    if (!q || carregando) return
    const novo: Msg[] = [...msgs, { de: 'user', texto: q }]
    setMsgs(novo)
    setTexto('')
    setCarregando(true)
    try {
      const payload = novo.slice(-12).map((m) => ({ role: m.de === 'user' ? 'user' : 'assistant', content: m.texto }))
      const r = await fetch('/api/luis', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mensagens: payload }),
      })
      const data = await r.json().catch(() => ({ resposta: 'Tive um problema para responder agora.' }))
      setMsgs((m) => [...m, { de: 'luis', texto: data.resposta ?? '—', ferramentas: data.ferramentas, rascunho: data.rascunho }])
    } catch {
      setMsgs((m) => [...m, { de: 'luis', texto: 'Sem conexão com o serviço agora. Tenta de novo.' }])
    } finally {
      setCarregando(false)
    }
  }

  return (
    <>
      {/* Botão flutuante */}
      {!aberto && (
        <button
          onClick={() => setAberto(true)}
          aria-label="Abrir o Luís (assistente)"
          className="luis-fab group fixed bottom-5 right-5 z-50 flex h-14 w-14 items-center justify-center rounded-full text-white shadow-xl ring-1 ring-black/10 transition hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-verde/40 print:hidden"
        >
          <LuisAvatar className="h-8 w-8" />
          <span className="absolute -top-1 -right-1 h-3.5 w-3.5 rounded-full bg-ouro ring-2 ring-white" />
        </button>
      )}

      {/* Painel de chat */}
      {aberto && (
        <div className="luis-pop fixed bottom-5 right-5 z-50 flex h-[min(560px,80vh)] w-[min(380px,92vw)] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-black/10 print:hidden">
          {/* Cabeçalho */}
          <header className="luis-head flex items-center gap-3 px-4 py-3 text-white">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 ring-1 ring-white/25">
              <LuisAvatar className="h-7 w-7" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-bold leading-tight">Luís</p>
              <p className="text-[11px] text-white/70 leading-tight">Assistente do Toledo OS · só leitura</p>
            </div>
            <button onClick={() => setAberto(false)} aria-label="Fechar" className="rounded-md p-1.5 text-white/80 transition hover:bg-white/15 hover:text-white">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </header>

          {/* Mensagens */}
          <div className="flex-1 space-y-3 overflow-y-auto bg-[#f5f7f6] px-3.5 py-4">
            {msgs.length === 0 && (
              <div className="space-y-3">
                <div className="flex gap-2">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-verde text-white">
                    <LuisAvatar className="h-5 w-5" />
                  </span>
                  <div className="rounded-2xl rounded-tl-sm bg-white px-3.5 py-2.5 text-sm text-gray-700 shadow-sm">
                    Oi{nome ? `, ${nome}` : ''}! Sou o <b>Luís</b>. Pergunta sobre pedidos, produção, máquinas, estoque ou funil que eu busco os dados do sistema pra você.
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 pl-10">
                  {SUGESTOES.map((sug) => (
                    <button
                      key={sug}
                      onClick={() => enviar(sug)}
                      className="rounded-full border border-verde/30 bg-verde-claro px-2.5 py-1 text-xs font-medium text-verde-escuro transition hover:bg-verde hover:text-white"
                    >
                      {sug}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {msgs.map((m, idx) =>
              m.de === 'user' ? (
                <div key={idx} className="flex justify-end">
                  <div className="max-w-[82%] whitespace-pre-wrap break-words rounded-2xl rounded-br-sm bg-verde px-3.5 py-2 text-sm text-white shadow-sm">{m.texto}</div>
                </div>
              ) : (
                <div key={idx} className="flex gap-2">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-verde text-white">
                    <LuisAvatar className="h-5 w-5" />
                  </span>
                  <div className="max-w-[82%]">
                    <div className="whitespace-pre-wrap break-words rounded-2xl rounded-tl-sm bg-white px-3.5 py-2.5 text-sm text-gray-700 shadow-sm">{m.texto}</div>
                    {m.rascunho != null && (
                      <button
                        type="button"
                        onClick={() => {
                          try {
                            window.sessionStorage.setItem(CHAVE_RASCUNHO, JSON.stringify(m.rascunho))
                          } catch {
                            // sem sessionStorage a tela abre vazia — melhor que travar aqui
                          }
                          setAberto(false)
                          router.push('/painel/crm?rascunho=1')
                        }}
                        className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-verde px-3 py-2 text-sm font-bold text-white transition hover:bg-verde-escuro"
                      >
                        Abrir preenchido no orçamento →
                      </button>
                    )}
                    {m.ferramentas && m.ferramentas.length > 0 && (
                      <p className="mt-1 pl-1 text-[10px] text-gray-400">consultou: {Array.from(new Set(m.ferramentas)).join(', ')}</p>
                    )}
                  </div>
                </div>
              ),
            )}

            {carregando && (
              <div className="flex gap-2">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-verde text-white">
                  <LuisAvatar className="h-5 w-5" />
                </span>
                <div className="flex items-center gap-1 rounded-2xl rounded-tl-sm bg-white px-4 py-3 shadow-sm">
                  <span className="luis-dot" />
                  <span className="luis-dot" />
                  <span className="luis-dot" />
                </div>
              </div>
            )}
            <div ref={fimRef} />
          </div>

          {/* Entrada */}
          <div className="border-t border-gray-200 bg-white">
          {avisoAudio && (
            <p className="px-3 pt-2 text-xs text-gray-500">{avisoAudio}</p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              enviar(texto)
              setAvisoAudio(null)
            }}
            className="flex items-center gap-2 px-3 py-2.5"
          >
            <button
              type="button"
              onClick={alternarGravacao}
              disabled={carregando || transcrevendo}
              aria-label={gravando ? 'Parar gravação' : 'Falar com o Luís'}
              title={gravando ? 'Parar e transcrever' : 'Falar em vez de digitar'}
              className={cls(
                'flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition disabled:opacity-40',
                gravando
                  ? 'animate-pulse border-red-400 bg-red-500 text-white'
                  : 'border-gray-300 bg-white text-gray-600 hover:bg-gray-50',
              )}
            >
              {transcrevendo ? (
                <span className="text-[10px] font-bold">...</span>
              ) : (
                <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" />
                  <path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3" />
                </svg>
              )}
            </button>
            <input
              ref={inputRef}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder={gravando ? 'Gravando… toque no microfone pra parar' : transcrevendo ? 'Transcrevendo…' : 'Pergunte ao Luís…'}
              disabled={carregando}
              className="flex-1 rounded-full border border-gray-300 bg-gray-50 px-3.5 py-2 text-sm focus:border-verde focus:bg-white focus:outline-none focus:ring-2 focus:ring-verde/30 disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={carregando || !texto.trim()}
              aria-label="Enviar"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-verde text-white transition hover:bg-verde-escuro disabled:opacity-40"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 12l16-8-6 16-3-6-7-2z" />
              </svg>
            </button>
          </form>
          </div>
        </div>
      )}
    </>
  )
}
