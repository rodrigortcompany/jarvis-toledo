'use client'

/**
 * AVISO EM POP-UP LEVE — erro e confirmação sem empurrar a tela.
 *
 * PEDIDO (Rodrigo, 04/08/2026): "esses erros tem que vir em pop-up leve."
 *
 * ⚠️ O QUE ESTAVA ERRADO NÃO ERA SÓ A COR. A faixa vermelha aparecia DENTRO do
 * fluxo do formulário: ao surgir, empurrava tudo abaixo dela para baixo — e o
 * botão que a pessoa acabou de clicar saía do lugar. Em tela cheia de campos,
 * o aviso nascia fora da área visível e ela ficava olhando para um formulário
 * que "não fez nada". O pop-up flutua: não muda o layout de lugar nenhum.
 *
 * COMPORTAMENTO POR TIPO — a diferença é de propósito:
 *   sucesso → some sozinho em 4s. Já se sabe que deu certo; ficar na tela é lixo.
 *   erro    → NÃO some sozinho. É informação que muda o que a pessoa vai fazer;
 *             sumir enquanto ela lê é como não ter avisado.
 *
 * EMPILHAMENTO: todos os avisos da página vão para o MESMO container no body,
 * então dois avisos simultâneos (um da ação, um do formulário) ficam um abaixo
 * do outro em vez de um sobre o outro.
 */

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

export interface MensagemAviso {
  ok: boolean
  texto: string
}

const ID_CONTAINER = 'toledo-avisos'
/** Sucesso some sozinho; erro fica. Ver nota de comportamento acima. */
const MS_SUCESSO = 4000

/**
 * Container único no `body`, criado sob demanda.
 *
 * Fica no body, e não dentro da página, porque um ancestral com `overflow`,
 * `transform` ou `filter` vira o bloco de contenção de `position: fixed` — e o
 * aviso ancoraria no meio do card em vez do canto da janela. É o tipo de bug
 * que só aparece na tela que tem o modal aberto.
 */
function pegarContainer(): HTMLElement {
  let el = document.getElementById(ID_CONTAINER)
  if (!el) {
    el = document.createElement('div')
    el.id = ID_CONTAINER
    el.className = 'pointer-events-none fixed inset-x-0 bottom-4 z-[100] flex flex-col items-center gap-2 px-4 sm:items-end sm:px-6'
    document.body.appendChild(el)
  }
  return el
}

/**
 * Aviso que veio pela URL (`?ok=` / `?erro=`), depois de um redirect de server
 * action. Mesmo pop-up, sem exigir que a página vire client component.
 *
 * ⚠️ A chave é `erro ?? ok`: sem ela, dois avisos seguidos com textos diferentes
 * reaproveitariam o mesmo estado e o segundo nasceria já fechado se o primeiro
 * tivesse sido dispensado.
 */
export function AvisoDeRota({ erro, ok }: { erro?: string; ok?: string }) {
  const inicial: MensagemAviso | null = erro ? { ok: false, texto: erro } : ok ? { ok: true, texto: ok } : null
  const [msg, setMsg] = useState(inicial)
  const chave = erro ?? ok ?? ''
  const chaveAnterior = useRef(chave)
  if (chaveAnterior.current !== chave) {
    chaveAnterior.current = chave
    setMsg(inicial)
  }
  return <Aviso msg={msg} aoFechar={() => setMsg(null)} />
}

export function Aviso({ msg, aoFechar }: { msg: MensagemAviso | null; aoFechar: () => void }) {
  const [container, setContainer] = useState<HTMLElement | null>(null)
  // `aoFechar` numa ref: sem isso, um pai que recria a função a cada render
  // reinicia o timer todo render e o aviso de sucesso nunca sumiria.
  const fecharRef = useRef(aoFechar)
  fecharRef.current = aoFechar

  // Portal só existe no client — no servidor não há `document`.
  useEffect(() => setContainer(pegarContainer()), [])

  useEffect(() => {
    if (!msg || !msg.ok) return
    const t = setTimeout(() => fecharRef.current(), MS_SUCESSO)
    return () => clearTimeout(t)
    // `msg.texto` na dependência: duas confirmações seguidas reiniciam o relógio
    // em vez de a segunda herdar o que sobrou do tempo da primeira.
  }, [msg, msg?.ok, msg?.texto])

  if (!msg || !container) return null

  return createPortal(
    <div
      // `alert` interrompe o leitor de tela na hora (erro); `status` espera a
      // pausa (confirmação). A urgência do anúncio segue a do conteúdo.
      role={msg.ok ? 'status' : 'alert'}
      aria-live={msg.ok ? 'polite' : 'assertive'}
      className={[
        'pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-lg ring-1 ring-black/5',
        'animate-[toledo-aviso_.18s_ease-out]',
        msg.ok ? 'border-green-200 bg-white text-green-900' : 'border-red-200 bg-white text-red-900',
      ].join(' ')}
    >
      <span
        aria-hidden
        className={['mt-0.5 h-2 w-2 shrink-0 rounded-full', msg.ok ? 'bg-green-500' : 'bg-red-500'].join(' ')}
      />
      <span className="flex-1 leading-snug">{msg.texto}</span>
      <button
        type="button"
        onClick={aoFechar}
        aria-label="Fechar aviso"
        className="-m-1 shrink-0 rounded p-1 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" className="h-3.5 w-3.5">
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      </button>
    </div>,
    container,
  )
}
