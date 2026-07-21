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
}: {
  children: React.ReactNode
  pendingText?: string
  variante?: 'primario' | 'secundario' | 'perigo' | 'fantasma'
  className?: string
}) {
  const { pending } = useFormStatus()
  return (
    <Btn type="submit" variante={variante} disabled={pending} className={className}>
      {pending ? pendingText : children}
    </Btn>
  )
}
