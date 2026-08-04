'use client'

// Botão de submit com estado de PENDING (useFormStatus). Usado dentro de <form
// action={serverAction}> — trava o botão e mostra "Enviando…" enquanto processa,
// evitando duplo-submit e a sensação de clique morto. Server-safe para o pai.

import { useFormStatus } from 'react-dom'
import { Btn } from '@/components/ui'

export function BtnSubmit({
  children,
  pendingText = 'Enviando…',
  variante = 'primario',
  className,
  name,
  value,
}: {
  children: React.ReactNode
  pendingText?: string
  variante?: 'primario' | 'secundario' | 'perigo' | 'fantasma'
  className?: string
  /**
   * `name`/`value` para dois botões no MESMO form decidirem coisas diferentes
   * (Aprovar × Recusar) compartilhando os campos preenchidos — o valor do botão
   * clicado chega no FormData. Sem isso seriam dois forms, e a observação
   * digitada num não acompanharia o clique no outro.
   */
  name?: string
  value?: string
}) {
  const { pending } = useFormStatus()
  return (
    <Btn type="submit" variante={variante} disabled={pending} className={className} name={name} value={value}>
      {pending ? pendingText : children}
    </Btn>
  )
}
