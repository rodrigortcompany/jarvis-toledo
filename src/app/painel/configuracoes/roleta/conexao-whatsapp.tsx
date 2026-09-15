'use client'

// O WHATSAPP DA ROLETA — conectar o número central pelo QR code, na própria tela
// (Rodrigo, 14/09/2026: "Precisa ficar no sistema, pra conectar o número etc").
//
// O QR vence em segundos: enquanto ele está na tela, a situação é consultada a
// cada 3s — traz o QR novo e percebe sozinha quando o celular conectou.

import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Btn, Card } from '@/components/ui'
import type { SituacaoWhatsapp } from '@/lib/uazapi-roleta'
import { conectarWhatsappRoleta, desconectarWhatsappRoleta, situacaoWhatsappRoleta } from './actions'

const INTERVALO_MS = 3000
/** Três minutos de QR na tela sem conectar: para de consultar e oferece outro. */
const DESISTE_EM_MS = 180_000

function numeroBonito(n: string | null): string {
  if (!n) return ''
  const d = n.startsWith('55') ? n.slice(2) : n
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return n
}

export function ConexaoWhatsapp({
  inicial,
  erroInicial,
  contaConfigurada,
}: {
  inicial: SituacaoWhatsapp | null
  erroInicial: string | null
  /** O servidor tem a chave da conta uazapi da RT (sem ela não cria a instância). */
  contaConfigurada: boolean
}) {
  const router = useRouter()
  const [situacao, setSituacao] = useState<SituacaoWhatsapp | null>(inicial)
  const [erro, setErro] = useState<string | null>(erroInicial)
  const [aguardando, setAguardando] = useState(false)
  const [expirou, setExpirou] = useState(false)
  const [pendente, iniciar] = useTransition()
  const inicioRef = useRef(0)

  const conectado = situacao?.estado === 'conectado'
  const podeCriar = contaConfigurada || (situacao && situacao.estado !== 'sem_instancia')

  useEffect(() => {
    if (!aguardando) return
    const t = setInterval(async () => {
      if (Date.now() - inicioRef.current > DESISTE_EM_MS) {
        setAguardando(false)
        setExpirou(true)
        return
      }
      const r = await situacaoWhatsappRoleta()
      if (!r.ok) return
      setSituacao((antes) => ({ ...r, qr: r.qr ?? antes?.qr ?? null }))
      if (r.estado === 'conectado') {
        setAguardando(false)
        router.refresh()
      }
    }, INTERVALO_MS)
    return () => clearInterval(t)
  }, [aguardando, router])

  function conectar() {
    setErro(null)
    setExpirou(false)
    iniciar(async () => {
      const r = await conectarWhatsappRoleta()
      if (!r.ok) {
        setErro(r.erro)
        return
      }
      setSituacao(r)
      if (r.estado !== 'conectado') {
        inicioRef.current = Date.now()
        setAguardando(true)
      } else router.refresh()
    })
  }

  function desconectar() {
    if (!window.confirm('Desconectar o WhatsApp da roleta? Os leads param de chegar até conectar de novo.')) return
    setErro(null)
    iniciar(async () => {
      const r = await desconectarWhatsappRoleta()
      if (!r.ok) setErro(r.erro)
      else {
        setSituacao(r)
        router.refresh()
      }
    })
  }

  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-grafite">WhatsApp da roleta</h2>
          <p className="mt-1 flex items-center gap-2 text-sm" aria-live="polite">
            <span
              aria-hidden
              className={`inline-block h-2.5 w-2.5 rounded-full ${conectado ? 'bg-verde' : aguardando ? 'bg-amber-500' : 'bg-gray-300'}`}
            />
            {conectado ? (
              <span className="text-grafite">
                Conectado · <strong className="tabular-nums">{numeroBonito(situacao?.numero ?? null)}</strong>
              </span>
            ) : aguardando ? (
              <span className="text-amber-800">Esperando o celular ler o código…</span>
            ) : (
              <span className="text-gray-500">Desconectado</span>
            )}
          </p>
        </div>
      </div>

      {!conectado && !aguardando && (
        <div className="mt-4 space-y-3">
          <p className="text-sm text-gray-600">
            Conecte o WhatsApp do número central da Toledo. Cada mensagem que chegar nele passa pela roleta.
          </p>
          {!podeCriar ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-[11px] leading-relaxed text-amber-900">
              A conexão ainda não foi liberada pela RT Company neste servidor. Avise o suporte da RT.
            </p>
          ) : (
            <Btn type="button" onClick={conectar} disabled={pendente} className="w-full justify-center">
              {pendente ? 'Gerando o código…' : expirou ? 'Gerar outro código' : 'Conectar WhatsApp'}
            </Btn>
          )}
          {expirou && <p className="text-[11px] text-gray-500">O código expirou sem conectar. Gere outro quando estiver com o celular na mão.</p>}
        </div>
      )}

      {aguardando && (
        <div className="mt-4 grid gap-4 sm:grid-cols-[auto_1fr] sm:items-center">
          <div className="mx-auto flex h-[216px] w-[216px] items-center justify-center rounded-xl border border-gray-200 bg-white p-2">
            {situacao?.qr ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={situacao.qr} alt="Código para conectar o WhatsApp" className="h-full w-full" />
            ) : (
              <span className="text-[11px] text-gray-500">Gerando…</span>
            )}
          </div>
          <ol className="list-inside list-decimal space-y-1.5 text-sm text-gray-700">
            <li>Abra o WhatsApp no celular do número central.</li>
            <li>
              Toque em <strong>Aparelhos conectados</strong> › <strong>Conectar um aparelho</strong>.
            </li>
            <li>Aponte a câmera para o código. Ele se renova sozinho.</li>
          </ol>
        </div>
      )}

      {conectado && (
        <div className="mt-4 space-y-2">
          <p className="text-[11px] leading-relaxed text-gray-500">
            Aparece como <strong>Toledo OS</strong> em Aparelhos conectados. O celular precisa entrar na internet de tempos em tempos
            para a conexão não cair.
          </p>
          <Btn type="button" variante="perigo" onClick={desconectar} disabled={pendente}>
            {pendente ? 'Desconectando…' : 'Desconectar'}
          </Btn>
        </div>
      )}

      {erro && (
        <p role="alert" className="mt-3 text-[11px] font-semibold text-red-700">
          {erro}
        </p>
      )}
    </Card>
  )
}
