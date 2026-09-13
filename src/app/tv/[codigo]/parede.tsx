'use client'

// A PAREDE DA FÁBRICA — cabeçalho com relógio, um painel por tela, rodapé com a
// rotação.
//
// Roda numa TV que ninguém opera: sem login, sem clique, sem scroll. Tudo que
// numa tela comum seria interação aqui vira TEMPO — a tela troca sozinha, lê de
// novo sozinha e volta ao começo em laço.
//
// Linguagem visual herdada da parede do RastreIA (malha de 48px, rótulo em
// caixa alta com tracking largo, fio de luz no topo do cartão, barra de
// progresso no rodapé), com as regras do Toledo: Archivo e só Archivo, paleta
// grafite/verde/ouro, e nenhuma animação infinita além da barra da rotação.

import { useEffect, useRef, useState } from 'react'
import type { DadosTv } from '@/app/api/tv/[codigo]/payload'
import { SEGUNDOS_MIN, estadoDaLeitura, type ChavePainelTv, type EstadoDaLeitura } from '@/domain/painel-tv'
import {
  MEDIDA,
  MINUTOS_ENTRE_LEITURAS,
  PainelEntregas,
  PainelEstoque,
  PainelFinanceiro,
  PainelFunil,
  PainelProducao,
  PainelVendasMes,
  SemLeitura,
  dataPorExtensoSP,
  horaSP,
} from '@/app/tv/[codigo]/paineis'
import { recarregarSeHouverRede } from '@/app/tv/[codigo]/recarga'

const LEITURA_MS = MINUTOS_ENTRE_LEITURAS * 60_000
/** O relógio mostra minutos; 30s é o bastante para ele nunca ficar um minuto inteiro atrasado.
 *  É também o tique que reavalia `estadoDaLeitura` — não existe um terceiro timer só pra isso. */
const RELOGIO_MS = 30_000
/** A TV pega deploy novo pelo reload, não porque alguém sobe na escada. */
const RECARGA_PROGRAMADA_MS = 6 * 60 * 60_000

/**
 * O que volta da rota passa por aqui antes de trocar a tela. A rota é nossa,
 * mas uma resposta torta (proxy da rede da fábrica, página de login de Wi-Fi
 * devolvendo 200) não pode apagar a parede que está no ar.
 */
function pareceDadosTv(x: unknown): x is DadosTv {
  if (typeof x !== 'object' || x === null) return false
  const o = x as Record<string, unknown>
  return (
    typeof o.empresa === 'string' &&
    // 🔴 Data de verdade: `NaN < lidoEmRef` é falso, então um `lidoEm` torto
    // passava pela guarda de ordem e gravava "Invalid Date" no cabeçalho.
    typeof o.lidoEm === 'string' &&
    !Number.isNaN(Date.parse(o.lidoEm)) &&
    // 🔴 Na régua do domínio: `0` virava `setTimeout(virar, 0)` em laço — a
    // parede girando sem parar, sem ninguém para apertar nada.
    typeof o.segundosPorTela === 'number' &&
    Number.isFinite(o.segundosPorTela) &&
    o.segundosPorTela >= SEGUNDOS_MIN &&
    Array.isArray(o.telas)
  )
}

/**
 * 🔴 Constante de módulo, não arrow inline no parâmetro padrão: um valor padrão
 * de parâmetro é recriado a cada render, e o efeito de polling depende dele —
 * cada render cancelaria o intervalo (mesmo defeito corrigido no fix round 1 da
 * Task 6 em `nao-encontrado-tv.tsx`).
 */
const recarregarPadrao = () => location.reload()

export function Parede({
  inicial,
  codigo,
  recarregar = recarregarPadrao,
}: {
  inicial: DadosTv
  codigo: string
  /** Injetável só para teste — o jsdom não deixa espiar `location.reload`. */
  recarregar?: () => void
}) {
  // 🔴 A primeira pintura vem do servidor (`inicial`): TV que liga na tomada
  // não pode ficar em tela vazia esperando o primeiro fetch.
  const [dados, setDados] = useState<DadosTv>(inicial)
  const [indice, setIndice] = useState(0)
  const [decorrido, setDecorrido] = useState(0)
  const [lidoEm, setLidoEm] = useState(inicial.lidoEm)
  // `null` até montar: a hora do servidor e a do navegador nunca batem, e
  // renderizar a hora no servidor dá erro de hidratação.
  const [agora, setAgora] = useState<Date | null>(null)
  // 🔴 Espelha `lidoEm` fora do estado React: o efeito de polling só depende de
  // `codigo` (não recria o `setInterval` a cada leitura), então o `lidoEm` que
  // ele enxergaria via closure ficaria congelado na primeira leitura. O ref
  // sempre tem o valor atual — é o que permite descartar resposta atrasada
  // (ver o `ler` abaixo).
  const lidoEmRef = useRef(Date.parse(inicial.lidoEm))
  // 🔴 QUANDO A ÚLTIMA LEITURA BOA CHEGOU, NO RELÓGIO DA TV. `lidoEm` é do
  // relógio do SERVIDOR e não pode ser comparado com o `Date.now()` da TV: TV
  // adiantada 1h mostrava "dado parado" com a leitura acabando de chegar, e TV
  // atrasada nunca avisava nada. `lidoEm` fica só para exibir a hora e para a
  // guarda de ordem. `null` até montar, pelo mesmo motivo de `agora`.
  const [lidoLocalMs, setLidoLocalMs] = useState<number | null>(null)

  const telas = dados.telas
  const total = telas.length
  const segundos = dados.segundosPorTela
  // A configuração pode encolher entre uma leitura e outra (o Kaique desligou
  // um painel): o índice antigo não pode apontar para fora da lista.
  const posicao = total > 0 ? indice % total : 0

  // Lê de novo SEM PISCAR: o estado só troca quando a resposta chega inteira e
  // válida. Falha de rede, 429 e 5xx mantêm o que está na tela — quem avisa que
  // o dado envelheceu é o cabeçalho.
  useEffect(() => {
    let montado = true
    const ler = async () => {
      try {
        const resposta = await fetch(`/api/tv/${codigo}`, { cache: 'no-store' })
        // 🔴 404 É REVOGAÇÃO: o Kaique desligou a parede ou trocou o código. Sem
        // isto a TV seguia mostrando os números por até 6h enquanto a tela de
        // admin prometia "o link não abre". Recarregar leva ao not-found, que
        // não revela nada (mesma tela de código errado). 429 e 5xx NÃO entram
        // aqui: falha passageira não pode apagar a parede — a rota devolve 503
        // justamente quando é o banco que caiu (ver `route.ts`).
        if (resposta.status === 404) {
          if (montado) recarregar()
          return
        }
        if (!resposta.ok) return
        const corpo: unknown = await resposta.json()
        if (!montado || !pareceDadosTv(corpo)) return
        // 🔴 Achado da revisão da Task 3: o polling pode ter uma resposta
        // atrasada chegando DEPOIS de uma mais nova (a rede da fábrica não
        // garante ordem) e fazer o dado regredir. Só aceita se não for mais
        // velha que a última leitura já aceita.
        const novoLidoEmMs = Date.parse(corpo.lidoEm)
        if (novoLidoEmMs < lidoEmRef.current) return
        lidoEmRef.current = novoLidoEmMs
        setDados(corpo)
        setLidoEm(corpo.lidoEm)
        setLidoLocalMs(Date.now())
      } catch {
        // Rede caiu: a parede segue com a última leitura boa.
      }
    }
    const intervalo = setInterval(() => void ler(), LEITURA_MS)
    return () => {
      montado = false
      clearInterval(intervalo)
    }
  }, [codigo, recarregar])

  useEffect(() => {
    // A primeira pintura veio do servidor agora há pouco: é a leitura boa inicial.
    setLidoLocalMs(Date.now())
    const tique = () => setAgora(new Date())
    tique()
    const intervalo = setInterval(tique, RELOGIO_MS)
    return () => clearInterval(intervalo)
  }, [])

  // Mantém a tela acesa. 🔴 Sem isto a TV apaga sozinha (economia de energia
  // do navegador de sinalização) e a fábrica lê uma tela preta achando que
  // travou. O navegador solta o lock ao esconder a aba — `visibilitychange`
  // readquire quando ela volta a ficar visível.
  useEffect(() => {
    let avisou = false
    let sentinela: WakeLockSentinel | null = null
    const pedirLock = async () => {
      try {
        // 🔴 Nem todo navegador de TV tem a API (ou nega por política) — isso
        // não pode derrubar a parede.
        sentinela = (await navigator.wakeLock?.request('screen')) ?? null
      } catch {
        // 🔴 Um aviso só, não um por tentativa: `visibilitychange` dispara de
        // novo a cada vez que a TV liga a tela, e logar toda vez viraria ruído
        // que esconde o resto do console.
        if (!avisou) {
          console.warn('[painel-tv] wake lock indisponível — a TV pode apagar a tela sozinha.')
          avisou = true
        }
      }
    }
    void pedirLock()
    const aoMudarVisibilidade = () => {
      if (document.visibilityState === 'visible') void pedirLock()
    }
    document.addEventListener('visibilitychange', aoMudarVisibilidade)
    return () => {
      document.removeEventListener('visibilitychange', aoMudarVisibilidade)
      void sentinela?.release().catch(() => {})
    }
  }, [])

  // A TV pega deploy novo pelo reload — ninguém sobe na escada pra isso.
  // 🔴 Só recarrega com rede (ver `recarga.ts`): sem internet, o reload trocaria
  // a parede pela página de erro do navegador, que não se recupera sozinha.
  // Sem rede na hora marcada, tenta de novo a cada leitura até conseguir.
  useEffect(() => {
    let vivo = true
    let id: ReturnType<typeof setTimeout>
    const tentar = async () => {
      const recarregou = await recarregarSeHouverRede(`/api/tv/${codigo}`, () => {
        if (vivo) recarregar()
      })
      if (!recarregou && vivo) id = setTimeout(() => void tentar(), LEITURA_MS)
    }
    id = setTimeout(() => void tentar(), RECARGA_PROGRAMADA_MS)
    return () => {
      vivo = false
      clearTimeout(id)
    }
  }, [codigo, recarregar])

  // Rotação: um passo por segundo para a barra, um `setTimeout` para virar.
  // 🔴 Uma tela só não gira — senão ela "vira" para ela mesma e a barra zera
  // em laço, parecendo travada.
  useEffect(() => {
    if (total <= 1) return
    setDecorrido(0)
    const passo = setInterval(() => setDecorrido((d) => d + 1), 1000)
    const virar = setTimeout(() => setIndice((i) => (i + 1) % total), segundos * 1000)
    return () => {
      clearInterval(passo)
      clearTimeout(virar)
    }
  }, [indice, total, segundos])

  const chave = telas[posicao]
  const progresso = Math.min(100, (decorrido / segundos) * 100)
  // `agora` e `lidoLocalMs` só existem depois de montar (ver os `useState`
  // acima); antes disso assume FRESCO — é o instante em que o servidor acabou de ler.
  const estado: EstadoDaLeitura = agora && lidoLocalMs != null ? estadoDaLeitura(lidoLocalMs, agora.getTime()) : 'FRESCO'

  return (
    // min-h-0 em CADA nível: item de flex nasce com min-height:auto e não
    // encolhe abaixo do conteúdo — o número grande empurraria o rodapé para fora.
    <div
      className="flex h-full min-h-0 flex-col"
      style={{ gap: MEDIDA.espaco, padding: 'clamp(14px, 2.6vh, 48px) clamp(16px, 2.6vw, 72px)' }}
    >
      <header
        className="tv-cabecalho flex shrink-0 items-center justify-between border-b"
        style={{ borderColor: 'var(--tv-fio)', paddingBottom: 'clamp(8px, 1.6vh, 26px)', gap: MEDIDA.respiro }}
      >
        <div className="flex min-w-0 items-center" style={{ gap: MEDIDA.respiro }}>
          {/* A logo branca é a mesma que a sidebar escura usa: a do login é
              verde-escura e some sobre o grafite. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/toledo-logo-branca.png"
            alt={dados.empresa}
            className="block shrink-0"
            style={{ height: 'clamp(28px, 5.4vh, 96px)', width: 'auto' }}
          />
          <p
            className="flex min-w-0 items-center font-bold uppercase leading-none tracking-[0.25em]"
            style={{ fontSize: MEDIDA.rotulo, color: estado === 'ATRASADO' ? 'var(--tv-ouro)' : 'var(--tv-suave)', gap: '0.7em' }}
          >
            {/* Parada de propósito: animação infinita é proibida no Toledo
                (DESIGN.md). A bolinha só diz "esta tela lê sozinha" (ou, em
                ouro, "essa leitura está atrasada"). */}
            <span
              aria-hidden
              className="inline-block shrink-0 rounded-full"
              style={{ width: '0.6em', height: '0.6em', background: estado === 'ATRASADO' ? 'var(--tv-ouro)' : 'var(--tv-verde)' }}
            />
            {estado === 'ATRASADO' ? `Dado atrasado · lido às ${horaSP(new Date(lidoEm))}` : `Lido às ${horaSP(new Date(lidoEm))}`}
          </p>
        </div>
        <div className="shrink-0 text-right">
          {/* `min-height` segura a altura antes de o relógio montar — sem ele o
              cabeçalho pula quando a data aparece. */}
          <p
            className="font-bold uppercase leading-none tracking-[0.25em]"
            style={{ fontSize: MEDIDA.rotulo, color: 'var(--tv-suave)', minHeight: '1em' }}
          >
            {agora ? dataPorExtensoSP(agora) : ''}
          </p>
          <p
            className="font-extrabold leading-none"
            style={{ fontSize: MEDIDA.relogio, color: 'var(--tv-texto)', marginTop: 'clamp(4px, 0.7vh, 12px)' }}
          >
            {agora ? horaSP(agora) : '--:--'}
          </p>
        </div>
      </header>

      {estado === 'PARADO' && (
        // 🔴 Sem isto a fábrica decide em cima de número de ontem sem
        // ninguém perceber — é o buraco que a parede do RastreIA tem.
        // `--tv-perigo` sobre `--tv-card` é o par já medido (7,38:1) no
        // comentário de `layout.tsx`; nada de fundo vermelho sólido, que não
        // teria contraste calculado. Sem animação (regra da casa).
        <div
          role="alert"
          className="shrink-0 rounded-lg border-2 text-center font-extrabold uppercase tracking-[0.15em]"
          style={{
            borderColor: 'var(--tv-perigo)',
            background: 'var(--tv-card)',
            color: 'var(--tv-perigo)',
            fontSize: MEDIDA.apoio,
            padding: 'clamp(10px, 1.6vh, 24px)',
          }}
        >
          DADO PARADO — última leitura às {horaSP(new Date(lidoEm))}. Confira a internet da TV.
        </div>
      )}

      <main className="min-h-0 flex-1">{chave ? <Tela chave={chave} dados={dados} /> : <SemPainel />}</main>

      <footer className="flex shrink-0 items-center" style={{ gap: MEDIDA.espaco }}>
        {total > 1 ? (
          <>
            <div className="flex-1 overflow-hidden rounded-full" style={{ height: 'clamp(4px, 0.55vh, 10px)', background: 'var(--tv-fio)' }}>
              {/* A ÚNICA animação contínua da parede — é funcional: diz quanto
                  falta para virar. Sem transição na volta ao zero (senão a barra
                  "rebobina" de ré a cada virada), e parada para quem pede menos
                  movimento. */}
              <div
                className={`h-full rounded-full ${decorrido > 0 ? 'transition-[width] duration-1000 ease-linear motion-reduce:transition-none' : ''}`}
                style={{ width: `${progresso}%`, background: 'var(--tv-verde)' }}
              />
            </div>
            {/* Trilha em vez de só "1/6": mostra onde a parede está no ciclo
                sem esperar a virada. */}
            <ol aria-hidden className="flex shrink-0 items-center" style={{ gap: 'clamp(4px, 0.6vh, 10px)' }}>
              {telas.map((t, i) => (
                <li
                  key={`${t}-${i}`}
                  className="rounded-full"
                  style={{
                    width: i === posicao ? 'clamp(14px, 2.2vh, 36px)' : 'clamp(5px, 0.8vh, 12px)',
                    height: 'clamp(5px, 0.8vh, 12px)',
                    background: i === posicao ? 'var(--tv-verde)' : 'var(--tv-fraco)',
                  }}
                />
              ))}
            </ol>
          </>
        ) : (
          <div className="flex-1" />
        )}
        {total > 0 && (
          <p className="shrink-0 font-bold leading-none tracking-[0.2em]" style={{ fontSize: MEDIDA.rotulo, color: 'var(--tv-suave)' }}>
            {posicao + 1}/{total}
          </p>
        )}
      </footer>
    </div>
  )
}

/**
 * Painel ligado sem pacote = leitura falhou (ver o topo de `payload.ts`).
 *
 * ⚠️ O `default` só pega chave que o catálogo não conhece (resposta de uma
 * versão mais nova do servidor, por exemplo). Painel novo precisa de um `case`
 * aqui — sem ele, o pacote chega certo e a parede diz "não consegui ler".
 */
function Tela({ chave, dados }: { chave: ChavePainelTv; dados: DadosTv }) {
  switch (chave) {
    case 'VENDAS_MES':
      return dados.vendasMes ? <PainelVendasMes d={dados.vendasMes} /> : <SemLeitura chave={chave} />
    case 'PRODUCAO':
      return dados.producao ? <PainelProducao d={dados.producao} /> : <SemLeitura chave={chave} />
    case 'ENTREGAS':
      return dados.entregas ? <PainelEntregas d={dados.entregas} /> : <SemLeitura chave={chave} />
    case 'FUNIL':
      return dados.funil ? <PainelFunil d={dados.funil} /> : <SemLeitura chave={chave} />
    case 'FINANCEIRO':
      return dados.financeiro ? <PainelFinanceiro d={dados.financeiro} /> : <SemLeitura chave={chave} />
    case 'ESTOQUE':
      return dados.estoque ? <PainelEstoque d={dados.estoque} /> : <SemLeitura chave={chave} />
    default:
      return <SemLeitura chave={chave} />
  }
}

/** `validarConfigTv` nunca devolve lista vazia; isto só existe para a parede não quebrar se um dia devolver. */
function SemPainel() {
  return (
    <div className="flex h-full items-center justify-center">
      <p className="font-extrabold uppercase tracking-[0.2em]" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-suave)' }}>
        Nenhum painel ligado
      </p>
    </div>
  )
}
