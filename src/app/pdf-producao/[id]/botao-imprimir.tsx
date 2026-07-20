'use client'

// Botão de imprimir do print-view — único pedaço client da rota (CONVENTIONS #11).

import { Btn } from '@/components/ui'

export function BotaoImprimir() {
  return (
    <Btn type="button" variante="primario" onClick={() => window.print()}>
      Imprimir
    </Btn>
  )
}
