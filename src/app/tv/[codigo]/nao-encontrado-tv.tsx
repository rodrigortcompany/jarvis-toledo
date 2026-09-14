'use client'

// NÃO CONSEGUIU ABRIR A PAREDE — código errado, parede desligada, banco fora do
// ar, ou o que for.
//
// 🔴 POR QUE EXISTE (Task 6, achado da Task 3): sem isto, `page.tsx` chama
// `notFound()` e a TV fica presa na tela de "não encontrado" do Next até
// alguém subir na escada e apertar F5 na mão. Esta tela tenta de novo sozinha.
//
// 🔴 A MENSAGEM NÃO PODE DIFERENCIAR OS CASOS — nem "código inválido", nem
// "parede desligada", nem "sem conexão". `resolverCodigoTv`
// (painel-tv/shared.ts) devolve o MESMO `null` para código torto, código
// inexistente e parede desligada, DE PROPÓSITO — para a rota pública não virar
// um oráculo de código (bater ao acaso até um responder diferente já revelaria
// que aquele código é real). Esta tela mantém esse silêncio para os três, e
// para o quarto caso (erro de servidor, via `error.tsx`): uma frase que só
// aparecesse no quarto caso contaria que o código dos outros três é o problema.
//
// Este arquivo NÃO é `not-found.tsx` — é o componente de verdade. Fica fora
// dele porque `not-found.tsx` só pode exportar o que o Next aceita (ver o
// comentário lá): a função de recarga injetável abaixo existe para o teste
// poder substituí-la, e é o caminho preferido — mexer em `window.location` no
// jsdom exige trocar o objeto inteiro (`reload` não é uma propriedade
// configurável para `vi.spyOn` direto).

import { useEffect, useState } from 'react'
import { MEDIDA, horaSP } from '@/app/tv/[codigo]/paineis'
import { recarregarSeHouverRede } from '@/app/tv/[codigo]/recarga'
import { CabecalhoTv, PontoDeStatus, useAgora } from '@/app/tv/[codigo]/cabecalho'

/** O rate limit da parede (`podePassarTv`) é 10 tentativas/min por IP — um reload por minuto cabe folgado. */
export const INTERVALO_RECARGA_MS = 60_000

/**
 * A sonda de rede antes de recarregar (ver `recarga.ts`). Esta tela não sabe o
 * código (é a mesma para código errado, desligado e banco fora), então sonda a
 * rota de saúde — pública, sem credencial, e fora do rate limit da parede.
 */
const SONDA = '/api/health'

/**
 * O nome no `alt` da logo. Constante, e não o `empresa` do pacote: esta tela
 * não tem pacote, e o nome da empresa já está no domínio do sistema — não conta
 * nada sobre o código batido.
 */
const EMPRESA = 'Toledo Metais'

/**
 * 🔴 Fix round 1 (revisão da Task 6): PRECISA ser uma constante de módulo, não
 * uma arrow function inline no parâmetro padrão. Valor padrão de parâmetro é
 * reavaliado a cada CHAMADA da função — uma função literal ali cria uma
 * referência NOVA a cada render de `NaoEncontradoTv` sem a prop `recarregar`
 * (o uso real, via `not-found.tsx`). Como o efeito abaixo depende de
 * `[recarregar]`, cada render trocava a identidade, cancelava o timer
 * já armado e recomeçava os 60s do zero — na prática resetando o relógio de
 * auto-recuperação a cada re-render (Fast Refresh, um pai que ganhe estado no
 * futuro) sem que nada disparasse. Não exportada: `vi.spyOn` num `import *`
 * não intercepta esta chamada interna (o efeito lê a referência local do
 * módulo, não o objeto de exports) — testado, ver `nao-encontrado-tv.tela.test.tsx`.
 */
const recarregarPadrao = () => location.reload()

export function NaoEncontradoTv({ recarregar = recarregarPadrao }: { recarregar?: () => void } = {}) {
  const agora = useAgora()
  // `null` até montar (hidratação): a hora do servidor não é a da TV.
  const [proxima, setProxima] = useState<Date | null>(null)

  // A cada minuto, sonda e recarrega. Intervalo, não um `setTimeout` só: sem
  // rede a sonda falha, NÃO recarrega (a página de erro do navegador não tem
  // timer e prenderia a TV) e a próxima volta do intervalo tenta de novo.
  useEffect(() => {
    let vivo = true
    setProxima(new Date(Date.now() + INTERVALO_RECARGA_MS))
    const id = setInterval(() => {
      if (vivo) setProxima(new Date(Date.now() + INTERVALO_RECARGA_MS))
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
    <div className="flex h-full min-h-0 flex-col" style={{ gap: MEDIDA.espaco, padding: `${MEDIDA.margemVertical} clamp(16px, 2.6vw, 72px)` }}>
      {/* O MESMO cabeçalho da parede: com logo e relógio andando, quem olha a TV
          sabe que ela está viva e de quem é — antes era uma frase solta no
          fundo preto, que lia como TV travada. */}
      {/* "SEM SINAL" serve igual para os quatro casos (código errado, desligada,
          inexistente, banco fora) — não conta qual é, e a TV continua dizendo
          que está viva. */}
      <CabecalhoTv empresa={EMPRESA} agora={agora} titulo="Painel TV" status={[<PontoDeStatus key="sinal" tom="fora">Sem sinal</PontoDeStatus>]} />

      <main className="flex min-h-0 flex-1 flex-col justify-center" style={{ gap: MEDIDA.respiro }}>
        {/* Mesmo tamanho e cor do aviso de "não consegui ler" de um painel
            (`SemLeitura`, em paineis/base.tsx) — é a mesma família de aviso, um
            nível acima: a parede inteira, não só uma tela dela. */}
        <p className="font-extrabold leading-tight" style={{ fontSize: MEDIDA.destaque, color: 'var(--tv-texto)' }}>
          Não foi possível abrir este painel agora.
        </p>
        {/* A HORA da próxima tentativa, não "tentando de novo…": reticências
            paradas por um minuto leem como tela congelada; um horário diz quando
            olhar de novo. */}
        <p className="font-extrabold leading-tight" style={{ fontSize: MEDIDA.linha, color: 'var(--tv-texto)' }}>
          {proxima ? `Nova tentativa às ${horaSP(proxima)}.` : 'Nova tentativa em 1 minuto.'}
        </p>
        <p className="font-medium leading-snug" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-suave)' }}>
          Se continuar, avise o responsável pelo Toledo OS.
        </p>
      </main>
    </div>
  )
}
