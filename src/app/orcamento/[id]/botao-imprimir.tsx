'use client'

// Imprimir o orçamento. Diferente da folha de produção, imprimir aqui NÃO move
// nada de status — é só o documento que vai para o cliente.

import { Btn } from '@/components/ui'

export function BotaoImprimirSimples() {
  return (
    <Btn type="button" variante="primario" onClick={() => window.print()}>
      Imprimir / salvar PDF
    </Btn>
  )
}
