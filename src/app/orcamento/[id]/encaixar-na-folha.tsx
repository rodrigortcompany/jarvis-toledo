'use client'

// A FOLHA DO ORÇAMENTO CABE NUM A4 — a rede de segurança.
//
// 🔴 ORIGEM (Rodrigo, 14/09/2026, print do diálogo "3 páginas"): "precisava ficar
// em 2 páginas". O orçamento completo é capa + UMA folha de orçamento; quando os
// itens, os perfis ou as observações passam um pouco do A4, o rodapé sozinho ia
// para uma terceira folha.
//
// O desenho da folha já é compacto para o caso comum. Isto cobre o resto: mede o
// conteúdo e, se passar do A4, reduz o zoom — até 85%, o menor tamanho em que o
// texto de 8,5 pt continua legível. Passou disso, o orçamento é grande de verdade
// e segue para a folha seguinte, sem virar letra miúda.
//
// Roda quando as imagens (o desenho do perfil) e as fontes terminam de carregar —
// a altura depende delas — e de novo no `beforeprint`, que o Chrome aplica ao
// layout de impressão.

import { useEffect } from 'react'

const PX_POR_MM = 96 / 25.4
const A4_MM = 297
/** Folga contra arredondamento do motor de impressão. */
const FOLGA_MM = 3
export const ZOOM_MINIMO = 0.85

/** O zoom que faz `alturaConteudo` caber em `disponivel` — 1 quando já cabe. */
export function zoomParaCaber(alturaConteudo: number, disponivel: number): number {
  if (!(alturaConteudo > 0) || !(disponivel > 0) || alturaConteudo <= disponivel) return 1
  return Math.max(ZOOM_MINIMO, Math.floor((disponivel / alturaConteudo) * 1000) / 1000)
}

function encaixar() {
  document.querySelectorAll<HTMLElement>('[data-encaixe]').forEach((conteudo) => {
    const folha = conteudo.parentElement
    if (!folha) return
    conteudo.style.zoom = ''
    const estilo = getComputedStyle(folha)
    const disponivel =
      (A4_MM - FOLGA_MM) * PX_POR_MM - (parseFloat(estilo.paddingTop) || 0) - (parseFloat(estilo.paddingBottom) || 0)
    const zoom = zoomParaCaber(conteudo.getBoundingClientRect().height, disponivel)
    if (zoom < 1) conteudo.style.zoom = String(zoom)
    conteudo.dataset.zoom = String(zoom)
  })
}

export function EncaixarNaFolha() {
  useEffect(() => {
    let vivo = true
    // `decode` não existe em navegador antigo (nem no jsdom): sem ele, segue sem esperar a imagem.
    const imagens = Array.from(document.images).map((img) =>
      img.complete || typeof img.decode !== 'function' ? Promise.resolve() : img.decode().catch(() => undefined),
    )
    void Promise.all([...imagens, document.fonts?.ready]).then(() => {
      if (vivo) encaixar()
    })
    window.addEventListener('beforeprint', encaixar)
    return () => {
      vivo = false
      window.removeEventListener('beforeprint', encaixar)
    }
  }, [])
  return null
}
