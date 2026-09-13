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
// poder substituí-la, e é o caminho preferido — mexer em `window.location` no
// jsdom exige trocar o objeto inteiro (`reload` não é uma propriedade
// configurável para `vi.spyOn` direto).

import { useEffect } from 'react'
import { MEDIDA } from '@/app/tv/[codigo]/paineis'
import { recarregarSeHouverRede } from '@/app/tv/[codigo]/recarga'

/** O rate limit da parede (`podePassarTv`) é 10 tentativas/min por IP — um reload por minuto cabe folgado. */
export const INTERVALO_RECARGA_MS = 60_000

/**
 * A sonda de rede antes de recarregar (ver `recarga.ts`). Esta tela não sabe o
 * código (é a mesma para código errado, desligado e banco fora), então sonda a
 * rota de saúde — pública, sem credencial, e fora do rate limit da parede.
 */
const SONDA = '/api/health'

/**
 * 🔴 Fix round 1 (revisão da Task 6): PRECISA ser uma constante de módulo, não
 * uma arrow function inline no parâmetro padrão. Valor padrão de parâmetro é
 * reavaliado a cada CHAMADA da função — uma função literal ali cria uma
 * referência NOVA a cada render de `NaoEncontradoTv` sem a prop `recarregar`
 * (o uso real, via `not-found.tsx`). Como o efeito abaixo depende de
 * `[recarregar]`, cada render trocava a identidade, cancelava o `setTimeout`
 * já armado e recomeçava os 60s do zero — na prática resetando o relógio de
 * auto-recuperação a cada re-render (Fast Refresh, um pai que ganhe estado no
 * futuro) sem que nada disparasse. Não exportada: `vi.spyOn` num `import *`
 * não intercepta esta chamada interna (o efeito lê a referência local do
 * módulo, não o objeto de exports) — testado, ver `nao-encontrado-tv.tela.test.tsx`.
 */
const recarregarPadrao = () => location.reload()

export function NaoEncontradoTv({ recarregar = recarregarPadrao }: { recarregar?: () => void } = {}) {
  // A cada minuto, sonda e recarrega. Intervalo, não um `setTimeout` só: sem
  // rede a sonda falha, NÃO recarrega (a página de erro do navegador não tem
  // timer e prenderia a TV) e a próxima volta do intervalo tenta de novo.
  useEffect(() => {
    let vivo = true
    const id = setInterval(() => {
      void recarregarSeHouverRede(SONDA, () => {
        if (vivo) recarregar()
      })
    }, INTERVALO_RECARGA_MS)
    return () => {
      vivo = false
      clearInterval(id)
    }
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
