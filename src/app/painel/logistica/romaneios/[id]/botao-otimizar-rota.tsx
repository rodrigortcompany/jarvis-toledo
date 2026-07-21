'use client'

// Botão que dispara a otimização de rota da carga (OSRM) e recarrega a tela pra
// mostrar a nova ordem + km/min. Mostra a mensagem de retorno inline.

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Btn } from '@/components/ui'
import { otimizarRotaRomaneio } from '@/app/painel/logistica/rota-actions'

export default function BotaoOtimizarRota({ romaneioId, label }: { romaneioId: string; label: string }) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null)

  function otimizar() {
    iniciar(async () => {
      const r = await otimizarRotaRomaneio(romaneioId)
      setMsg({ ok: r.ok, texto: r.msg })
      if (r.ok) router.refresh()
    })
  }

  return (
    <div>
      <Btn type="button" variante="secundario" disabled={pendente} onClick={otimizar}>
        {pendente ? 'Otimizando…' : label}
      </Btn>
      {msg && <p className={`mt-2 text-xs ${msg.ok ? 'text-verde-escuro' : 'text-red-700'}`}>{msg.texto}</p>}
    </div>
  )
}
