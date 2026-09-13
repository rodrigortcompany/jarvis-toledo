'use client'

// NÃO CONSEGUIU ABRIR A PAREDE — banco fora do ar, ou o que for.
//
// 🔴 POR QUE EXISTE (Task 6, achado da Task 3): sem isto, `page.tsx` chama
// `notFound()` e a TV fica presa na tela de "não encontrado" do Next até
// alguém subir na escada e apertar F5 na mão. Esta tela tenta de novo sozinha.
//
// 🔴 A MENSAGEM NÃO PODE DIZER "código inválido" nem "parede desligada":
// `resolverCodigoTv` (painel-tv/shared.ts) devolve o MESMO `null` para código
// torto, código inexistente e parede desligada, DE PROPÓSITO — para a rota
// pública não virar um oráculo de código (bater ao acaso até um responder
// diferente já revelaria que aquele código é real). Esta tela mantém esse
// silêncio, e ainda cobre um QUARTO caso que `shared.ts` não previu: o banco
// em si fora do ar.
//
// Este arquivo NÃO é `not-found.tsx` — é o componente de verdade. Fica fora
// dele porque `not-found.tsx` só pode exportar o que o Next aceita (ver o
// comentário lá): a função de recarga injetável abaixo existe para o teste
// poder substituí-la sem precisar mexer em `window.location`, que o jsdom não
// deixa mockar sem gambiarra.

import { useEffect } from 'react'
import { MEDIDA } from '@/app/tv/[codigo]/paineis'

/** O rate limit da parede (`podePassarTv`) é 10 tentativas/min por IP — um reload por minuto cabe folgado. */
export const INTERVALO_RECARGA_MS = 60_000

export function NaoEncontradoTv({ recarregar = () => location.reload() }: { recarregar?: () => void } = {}) {
  useEffect(() => {
    const id = setTimeout(recarregar, INTERVALO_RECARGA_MS)
    return () => clearTimeout(id)
  }, [recarregar])

  return (
    <div className="flex h-full items-center justify-center text-center" style={{ padding: MEDIDA.respiro }}>
      {/* Mesmo tamanho e cor do aviso de "não consegui ler" de um painel
          (`SemLeitura`, em paineis/base.tsx) — é a mesma família de aviso, um
          nível acima: a parede inteira, não só uma tela dela. */}
      <p className="font-extrabold leading-tight" style={{ fontSize: MEDIDA.destaque, color: 'var(--tv-texto)' }}>
        Não foi possível abrir este painel agora. Tentando de novo…
      </p>
    </div>
  )
}
