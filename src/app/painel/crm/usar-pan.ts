'use client'

// PAN HORIZONTAL POR ARRASTE — "clico no fundo e puxo pro lado".
//
// Rodrigo, 14/08/2026: "quero poder navegar, quando CLICO e arrasto pro lado
// (entre etapas)". O board já rolava na roda do mouse e na barra; faltava o
// gesto de pegar e puxar, que é como se navega num Pipedrive.
//
// 🔴 O RISCO AQUI É ROUBAR O ARRASTE DO CARD. O board move negócio de coluna com
// drag-and-drop nativo; se o pan capturasse qualquer pointerdown, arrastar um
// card passaria a rolar a tela em vez de mudar a etapa — trocaria uma função
// que existe por uma que é conveniência. Por isso o gesto só começa quando o
// alvo NÃO é um elemento arrastável nem um controle.

import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'

/** Elementos que têm gesto próprio e nunca podem virar alça de arraste. */
const INTERATIVOS = 'a, button, input, select, textarea, label, [draggable="true"], [role="button"]'

/** Distância antes de assumir que é arraste, e não um clique trêmulo. */
const LIMIAR_PX = 4

export function usarPanHorizontal() {
  const ref = useRef<HTMLDivElement | null>(null)
  const [arrastando, setArrastando] = useState(false)

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    // Só botão principal do mouse (ou toque/caneta). O botão do meio já cola no
    // navegador e o direito abre o menu de contexto.
    if (e.pointerType === 'mouse' && e.button !== 0) return

    const alvo = e.target as HTMLElement
    if (alvo.closest(INTERATIVOS)) return

    const el = ref.current
    if (!el || el.scrollWidth <= el.clientWidth) return

    const xInicial = e.clientX
    const scrollInicial = el.scrollLeft
    let virouArraste = false

    const mover = (ev: PointerEvent) => {
      const dx = ev.clientX - xInicial
      // Só assume o gesto depois do limiar: sem isso, um clique com 1px de
      // tremida viraria "arraste" e a página engoliria o clique.
      if (!virouArraste && Math.abs(dx) < LIMIAR_PX) return
      if (!virouArraste) {
        virouArraste = true
        setArrastando(true)
        // Captura só AQUI, não no pointerdown: capturar antes do limiar faria o
        // elemento engolir o clique mesmo quando o dedo não andou.
        el.setPointerCapture(ev.pointerId)
      }
      el.scrollLeft = scrollInicial - dx
      ev.preventDefault()
    }

    const soltar = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', mover)
      window.removeEventListener('pointerup', soltar)
      window.removeEventListener('pointercancel', soltar)
      if (el.hasPointerCapture?.(ev.pointerId)) el.releasePointerCapture(ev.pointerId)
      if (virouArraste) {
        setArrastando(false)
        // Puxar o board e ver um orçamento abrir no fim do gesto é a pior forma
        // de descobrir que o clique contou. `capture` + `once` mata só ESTE
        // clique, o que a navegação gerou, sem afetar o próximo.
        const engolir = (c: MouseEvent) => {
          c.stopPropagation()
          c.preventDefault()
        }
        window.addEventListener('click', engolir, { capture: true, once: true })
        // Se o gesto terminar sem clique nenhum (toque, por exemplo), o
        // ouvinte acima ficaria armado esperando o PRÓXIMO clique e comeria um
        // clique legítimo. Some sozinho no fim do quadro.
        setTimeout(() => window.removeEventListener('click', engolir, { capture: true }), 0)
      }
    }

    window.addEventListener('pointermove', mover)
    window.addEventListener('pointerup', soltar)
    window.addEventListener('pointercancel', soltar)
  }

  return { ref, arrastando, onPointerDown }
}
