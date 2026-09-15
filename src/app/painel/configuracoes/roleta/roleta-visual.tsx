'use client'

// A ROLETA, DO JEITO QUE O KAIQUE MEXE (Rodrigo, 14/09/2026: "deixa visual a
// configuração da roleta, pro Kaique poder alterar").
//
// A fila é lida de cima para baixo: a de cima recebe primeiro e, depois da
// última, volta para a primeira. Um clique por mudança — ligar o modo, tirar
// alguém de férias, trocar a ordem, passar a vez — e a tela se atualiza sozinha.

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Badge, Card } from '@/components/ui'
import { MODOS_ROLETA, type ModoRoleta } from '@/domain/roleta-whatsapp'
import { alternarNaRoleta, definirModoRoleta, moverNaRoleta, passarAVez, type RespostaRoleta } from './actions'

export interface VendedoraNaTela {
  id: string
  nome: string
  hoje: number
  semana: number
}

export function RoletaVisual({
  modo,
  fila,
  fora,
  proximaId,
  whatsappConectado,
}: {
  modo: ModoRoleta
  /** Na ordem da roleta. */
  fila: VendedoraNaTela[]
  fora: VendedoraNaTela[]
  proximaId: string | null
  whatsappConectado: boolean
}) {
  const router = useRouter()
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()

  function rodar(acao: () => Promise<RespostaRoleta>) {
    setErro(null)
    iniciar(async () => {
      const r = await acao()
      if (!r.ok) setErro(r.erro)
      else router.refresh()
    })
  }

  function trocarModo(novo: ModoRoleta) {
    if (novo === modo) return
    if (novo === 'LIGADA' && !window.confirm('Ligar a roleta? A partir de agora cada lead novo vira negócio na carteira da vendedora da vez.')) return
    rodar(() => definirModoRoleta(novo))
  }

  const contagemRotulo = modo === 'TESTE' ? 'no teste' : 'recebidos'

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-grafite">A roleta</h2>
          <p className="mt-0.5 text-sm text-gray-500">De cima para baixo; depois da última, volta para a primeira.</p>
        </div>
        {pendente && <span className="text-[11px] text-gray-500">Salvando…</span>}
      </div>

      {/* ── MODO ───────────────────────────────────────────────────────── */}
      <div className="mt-4 grid grid-cols-3 gap-1 rounded-lg border border-gray-200 bg-gray-50 p-1" role="radiogroup" aria-label="Modo da roleta">
        {MODOS_ROLETA.map((m) => {
          const ativo = m.valor === modo
          const bloqueado = m.valor !== 'DESLIGADA' && !whatsappConectado && !ativo
          return (
            <button
              key={m.valor}
              type="button"
              role="radio"
              aria-checked={ativo}
              disabled={pendente || bloqueado}
              onClick={() => trocarModo(m.valor)}
              title={bloqueado ? 'Conecte o WhatsApp primeiro' : undefined}
              className={`rounded-md px-2 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                ativo
                  ? m.valor === 'LIGADA'
                    ? 'bg-verde text-white'
                    : m.valor === 'TESTE'
                      ? 'bg-amber-100 text-amber-900'
                      : 'bg-white text-grafite ring-1 ring-gray-300'
                  : 'text-gray-600 hover:bg-white'
              }`}
            >
              {m.rotulo}
            </button>
          )
        })}
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-gray-500">{MODOS_ROLETA.find((m) => m.valor === modo)?.explicacao}</p>

      {/* ── FILA ───────────────────────────────────────────────────────── */}
      {fila.length === 0 ? (
        <p className="mt-4 rounded-lg border border-dashed border-gray-300 p-5 text-center text-sm text-gray-500">
          Ninguém na roleta. Coloque as vendedoras abaixo.
        </p>
      ) : (
        <ol className="mt-4 space-y-2" aria-label="Ordem da roleta">
          {fila.map((v, i) => {
            const proxima = v.id === proximaId
            return (
              <li
                key={v.id}
                data-proxima={proxima ? 'sim' : undefined}
                className={`flex flex-wrap items-center gap-3 rounded-xl border p-3 ${proxima ? 'border-grafite bg-white' : 'border-gray-200 bg-white'}`}
              >
                <span
                  aria-hidden
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold tabular-nums ${
                    proxima ? 'bg-grafite text-white' : 'bg-gray-100 text-grafite'
                  }`}
                >
                  {i + 1}
                </span>
                {/* min-w de 10rem: no celular os botões descem para a linha de baixo em vez de espremer o nome. */}
                <div className="min-w-[10rem] flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-grafite">{v.nome}</span>
                    {/* A Regra do Ouro Raro: o único ouro da tela é quem recebe o próximo
                    lead. E a linha dela é grafite, não verde — verde é o que se clica. */}
                    {proxima && <Badge v="ouro">Próxima da vez</Badge>}
                  </div>
                  <p className="mt-0.5 text-[11px] tabular-nums text-gray-500">
                    Hoje: <strong className="text-grafite">{v.hoje}</strong> · 7 dias: <strong className="text-grafite">{v.semana}</strong>{' '}
                    {contagemRotulo}
                  </p>
                </div>
                <div className="ml-auto flex flex-wrap items-center gap-1">
                  <BotaoIcone rotulo={`Subir ${v.nome}`} disabled={pendente || i === 0} onClick={() => rodar(() => moverNaRoleta(v.id, -1))}>
                    ↑
                  </BotaoIcone>
                  <BotaoIcone
                    rotulo={`Descer ${v.nome}`}
                    disabled={pendente || i === fila.length - 1}
                    onClick={() => rodar(() => moverNaRoleta(v.id, 1))}
                  >
                    ↓
                  </BotaoIcone>
                  {!proxima && (
                    <button
                      type="button"
                      disabled={pendente}
                      onClick={() => rodar(() => passarAVez(v.id))}
                      className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                    >
                      É a próxima
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={pendente}
                    onClick={() => rodar(() => alternarNaRoleta(v.id, false))}
                    className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                  >
                    Tirar
                  </button>
                </div>
              </li>
            )
          })}
        </ol>
      )}

      {fora.length > 0 && (
        <div className="mt-4 border-t border-gray-100 pt-3">
          <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500">Fora da roleta</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {fora.map((v) => (
              <li key={v.id}>
                <button
                  type="button"
                  disabled={pendente}
                  onClick={() => rodar(() => alternarNaRoleta(v.id, true))}
                  className="rounded-lg border border-dashed border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 hover:border-verde hover:text-verde-escuro disabled:opacity-50"
                >
                  + {v.nome}
                </button>
              </li>
            ))}
          </ul>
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

function BotaoIcone({ children, rotulo, ...rest }: { children: React.ReactNode; rotulo: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-label={rotulo}
      title={rotulo}
      {...rest}
      className="flex h-8 w-8 items-center justify-center rounded-lg border border-gray-300 bg-white text-sm font-bold text-grafite hover:bg-gray-50 disabled:opacity-30"
    >
      {children}
    </button>
  )
}
