'use client'

/**
 * ENTER PULA PARA O PRÓXIMO CAMPO — em vez de salvar o formulário.
 *
 * Rodrigo, 15/09/2026: "No sistema todo, quando apertar ENTER ele salva. Tem como
 * deixar o SALVAR somente clicando no botão — QUANDO CLICAR NO ENTER, fazer mesmo
 * função do TAB (pula pro próximo campo)?"
 *
 * Um ouvinte só, no documento, montado no layout raiz: 137 formulários não
 * precisam saber disto, e o próximo que nascer já vem com a regra.
 *
 * ─── O QUE PULA E O QUE NÃO ─────────────────────────────────────────────────
 *
 * PULA: campo de texto, número, data, e-mail, checkbox, radio, select.
 *
 * NÃO PULA (fica o comportamento normal):
 *  - textarea: Enter é quebra de linha;
 *  - botão: Enter num botão É clicar nele, e salvar clicando no botão foi o pedido;
 *  - busca e filtro (`<form method="get">`): Enter busca, não grava nada;
 *  - `data-enter-envia` num elemento ou formulário: quando Enter enviar é o certo
 *    (o login é o caso);
 *  - quem já tratou o Enter (`defaultPrevented`) e Enter com Shift/Ctrl/Cmd/Alt.
 *
 * ⚠️ PULA SÓ ENTRE CAMPOS, NUNCA PARA BOTÃO. O TAB iria para "Voltar" depois do
 * último campo, e um segundo Enter fecharia a janela com tudo digitado. No último
 * campo, Enter não faz nada — o botão continua lá para ser clicado.
 */

import { useEffect } from 'react'

const TIPOS_QUE_NAO_PULAM = new Set(['submit', 'button', 'reset', 'image', 'file', 'hidden'])

/** Este Enter vira "próximo campo"? */
export function enterViraTab(ev: KeyboardEvent): boolean {
  if (ev.key !== 'Enter' || ev.defaultPrevented || ev.isComposing) return false
  if (ev.shiftKey || ev.ctrlKey || ev.metaKey || ev.altKey) return false
  const alvo = ev.target
  const ehCampo = alvo instanceof HTMLInputElement ? !TIPOS_QUE_NAO_PULAM.has(alvo.type) : alvo instanceof HTMLSelectElement
  if (!ehCampo) return false
  const campo = alvo as HTMLInputElement | HTMLSelectElement
  if (campo.closest('[data-enter-envia]')) return false
  // `form.method` devolve "get" até em formulário SEM o atributo (é o padrão do
  // HTML) — e quase todo formulário do sistema não tem. Só o atributo escrito diz busca.
  if (campo.form?.getAttribute('method')?.toLowerCase() === 'get') return false
  return true
}

function visivel(el: HTMLElement): boolean {
  if (el.closest('[hidden]')) return false
  // `checkVisibility` existe nos navegadores de hoje; sem ele (teste), conta como visível.
  const comChecagem = el as HTMLElement & { checkVisibility?: (o?: { visibilityProperty?: boolean }) => boolean }
  return typeof comChecagem.checkVisibility === 'function' ? comChecagem.checkVisibility({ visibilityProperty: true }) : true
}

/** O próximo campo preenchível, no mesmo formulário (ou janela, ou página). */
export function proximoCampo(atual: HTMLInputElement | HTMLSelectElement): HTMLElement | null {
  const escopo: ParentNode = atual.form ?? atual.closest('[role="dialog"]') ?? document
  const campos = [...escopo.querySelectorAll<HTMLElement>('input, select, textarea')].filter((el) => {
    if (el instanceof HTMLInputElement && TIPOS_QUE_NAO_PULAM.has(el.type)) return false
    if ((el as HTMLInputElement).disabled || (el as HTMLInputElement).readOnly) return false
    if (el.getAttribute('tabindex') === '-1') return false
    return el === atual || visivel(el)
  })
  const i = campos.indexOf(atual)
  return i >= 0 ? (campos[i + 1] ?? null) : null
}

export function EnterComoTab() {
  useEffect(() => {
    function aoTeclar(ev: KeyboardEvent) {
      if (!enterViraTab(ev)) return
      // Sempre segura o envio — mesmo no último campo, onde não há para onde ir.
      ev.preventDefault()
      const proximo = proximoCampo(ev.target as HTMLInputElement | HTMLSelectElement)
      if (!proximo) return
      proximo.focus()
      // Texto já digitado fica selecionado, como no TAB.
      if (proximo instanceof HTMLInputElement && typeof proximo.select === 'function' && !['checkbox', 'radio', 'date'].includes(proximo.type)) {
        try {
          proximo.select()
        } catch {
          // alguns tipos (number em alguns navegadores) não aceitam seleção
        }
      }
    }
    // Fase de BOLHA, de propósito: o React já rodou os `onKeyDown` dos
    // componentes, e quem tratou o Enter marcou `defaultPrevented`.
    document.addEventListener('keydown', aoTeclar)
    return () => document.removeEventListener('keydown', aoTeclar)
  }, [])
  return null
}
