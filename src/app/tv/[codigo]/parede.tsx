'use client'

// A PAREDE DA FÁBRICA — cabeçalho (status, logo, nome da tela, relógio), um
// painel por tela, a faixa de alarme e o rodapé com a rotação.
//
// Roda numa TV que ninguém opera: sem login, sem clique, sem scroll. Tudo que
// numa tela comum seria interação aqui vira TEMPO — a tela troca sozinha, lê de
// novo sozinha e volta ao começo em laço.
//
// Linguagem visual: a pele da parede do RastreIA em VERDE NEON, pedida pelo
// Rodrigo (14/09/2026) — ver o topo de `layout.tsx`. Números em Bebas com
// brilho, rótulos em mono caixa-alta, cartão reto, "ao vivo" pulsando e a barra
// da rotação brilhando no rodapé.

import { useEffect, useRef, useState } from 'react'
import type { DadosTv } from '@/app/api/tv/[codigo]/payload'
import { SEGUNDOS_MIN, estadoDaLeitura, type ChavePainelTv, type EstadoDaLeitura } from '@/domain/painel-tv'
import {
  ESCALA,
  MEDIDA,
  MINUTOS_ENTRE_LEITURAS,
  PainelEntregas,
  PainelEstoque,
  PainelFinanceiro,
  PainelFunil,
  PainelProducao,
  PainelVendasMes,
  PainelVisaoGeral,
  SemLeitura,
  horaSP,
  nomeDoPainel,
  tamanhoQueCabe,
} from '@/app/tv/[codigo]/paineis'
import { recarregarSeHouverRede } from '@/app/tv/[codigo]/recarga'
import { alarmeDaParede } from '@/app/tv/[codigo]/alarmes'
import { CabecalhoTv, EtiquetaDoDado, PontoDeStatus, RELOGIO_MS, RodapeTv } from '@/app/tv/[codigo]/cabecalho'

const LEITURA_MS = MINUTOS_ENTRE_LEITURAS * 60_000
/** A TV pega deploy novo pelo reload, não porque alguém sobe na escada. */
const RECARGA_PROGRAMADA_MS = 6 * 60 * 60_000

/** Respiro vertical dentro da faixa de alarme. */
const PADDING_FAIXA = 'clamp(6px, 1vh, 16px)'
/**
 * Altura RESERVADA da faixa de baixo (uma linha de 44px com borda). 🔴 Sempre
 * reservada, com ou sem alarme: a faixa que aparece e some não pode empurrar o
 * painel — o número mudaria de lugar a cada leitura, e a 6 m isso lê como tela
 * piscando.
 */
const ALTURA_FAIXA = `calc(${MEDIDA.alarme} * 1.15 + 2 * ${PADDING_FAIXA} + 4px)`
/** Até quantos caracteres a frase da faixa fica em 44px; passou, encolhe em vez de cortar (o selo "● ALARME" come uns 8). */
const FOLGA_FAIXA = 56
/**
 * Opacidade da área do painel com o dado PARADO (mais de 30 min sem leitura boa).
 *
 * 🔴 ABAIXO DOS 7:1 DE PROPÓSITO (pedido da crítica de 13/09, B5): com o dado
 * parado, o número velho não pode continuar falando com a autoridade de um
 * número de agora. Medido sobre o fundo #121416, com o cartão também a .45:
 * texto 4,34:1 · ouro 3,47:1 · suave 2,78:1 · perigo 2,47:1. A leitura que
 * PRECISA ser feita — "Dado parado desde…" — fica na faixa, sem opacidade,
 * a 7,38:1.
 */
const OPACIDADE_PARADO = 0.45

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

  // O relógio e o estado da leitura. 30s é também o tique que reavalia
  // `estadoDaLeitura` — não existe um terceiro timer só pra isso.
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

  const chave: ChavePainelTv | undefined = telas[posicao]
  // `agora` e `lidoLocalMs` só existem depois de montar (ver os `useState`
  // acima); antes disso assume FRESCO — é o instante em que o servidor acabou de ler.
  const estado: EstadoDaLeitura = agora && lidoLocalMs != null ? estadoDaLeitura(lidoLocalMs, agora.getTime()) : 'FRESCO'
  const horaDoDado = horaSP(new Date(lidoEm))
  const alarme = alarmeDaParede(dados, chave)

  return (
    // min-h-0 em CADA nível: item de flex nasce com min-height:auto e não
    // encolhe abaixo do conteúdo — o número grande empurraria a faixa para fora.
    <div
      className="flex h-full min-h-0 flex-col"
      style={{ gap: MEDIDA.espaco, padding: `${MEDIDA.margemVertical} clamp(16px, 2.6vw, 72px)` }}
    >
      <CabecalhoTv
        empresa={dados.empresa}
        agora={agora}
        titulo={chave ? nomeDoPainel(chave) : undefined}
        // A linha de cima da parede do RastreIA. O estado do dado ABRE a linha:
        // "AO VIVO" pulsando quando está fresco; dourado com a hora quando atrasou
        // (6 a 30 min); "SEM SINAL" vermelho quando parou (a faixa de baixo diz o
        // resto).
        status={[
          estado === 'FRESCO' ? (
            <PontoDeStatus tom="vivo">Ao vivo</PontoDeStatus>
          ) : estado === 'ATRASADO' ? (
            <EtiquetaDoDado>Dado das {horaDoDado}</EtiquetaDoDado>
          ) : (
            <PontoDeStatus tom="fora">Sem sinal</PontoDeStatus>
          ),
          total > 1 ? `Tela ${posicao + 1} de ${total}` : null,
          estado === 'FRESCO' ? `Lido ${horaDoDado}` : null,
        ]}
      />

      <main className="min-h-0 flex-1" style={{ opacity: estado === 'PARADO' ? OPACIDADE_PARADO : 1 }}>
        {chave ? <Tela chave={chave} dados={dados} /> : <SemPainel />}
      </main>

      <div className="shrink-0" style={{ height: ALTURA_FAIXA }}>
        {estado === 'PARADO' ? (
          // 🔴 Sem isto a fábrica decide em cima de número de ontem sem ninguém
          // perceber — é o buraco que a parede do RastreIA tem. Caixa normal, não
          // caixa alta: frase longa em maiúsculas é lida letra a letra (achado
          // `all-caps-body` do detector).
          //
          // ⚠️ O DADO PARADO TOMA A VEZ DO ALARME. Com mais de 30 min sem leitura,
          // os próprios alarmes são velhos (a máquina parada pode ter voltado): a
          // notícia que vale é "não confie nesta tela". O painel apagado continua
          // desenhando os alarmes dele.
          <Faixa role="alert">Dado parado desde {horaDoDado} — confira a internet da TV</Faixa>
        ) : alarme ? (
          <Faixa role="status" rotulo="Alarmes">
            {alarme}
          </Faixa>
        ) : null}
      </div>

      {total > 1 && <RodapeTv fracao={decorrido / segundos} animar={decorrido > 0} posicao={posicao} total={total} />}
    </div>
  )
}

/**
 * A faixa de alarme, no desenho da esteira "últimas 24h" da parede do RastreIA:
 * um selo mono à esquerda ("● ALARME", ponto pulsando) e a frase em
 * `--tv-perigo` com halo. Canto reto, fio vermelho de 1px, fundo escuro com um
 * lampejo vermelho saindo do selo — nada de fundo vermelho sólido, que comeria
 * o contraste da frase (8,21:1 sobre o cartão).
 */
function Faixa({ children, role, rotulo }: { children: string | string[]; role: 'alert' | 'status'; rotulo?: string }) {
  const texto = Array.isArray(children) ? children.join('') : children
  return (
    <div
      role={role}
      aria-label={rotulo}
      className="flex h-full items-stretch overflow-hidden border"
      style={{ borderColor: 'var(--tv-perigo)', background: 'var(--tv-card)' }}
    >
      <div
        aria-hidden
        className="tv-mono flex shrink-0 items-center border-r uppercase tracking-[0.25em]"
        style={{
          borderColor: 'var(--tv-perigo)',
          background: 'linear-gradient(90deg, var(--tv-perigo-lampejo), transparent)',
          fontSize: MEDIDA.cromo,
          gap: '0.6em',
          paddingInline: 'clamp(10px, 1.6vh, 26px)',
          color: 'var(--tv-perigo)',
        }}
      >
        <span className="tv-pulso inline-block rounded-full" style={{ width: '0.6em', height: '0.6em', background: 'var(--tv-perigo)', boxShadow: '0 0 10px var(--tv-perigo)' }} />
        Alarme
      </div>
      <p
        className="flex min-w-0 flex-1 items-center justify-center whitespace-nowrap text-center font-extrabold leading-[1.15]"
        style={{
          color: 'var(--tv-perigo)',
          textShadow: '0 0 0.4em var(--tv-perigo-brilho)',
          fontSize: tamanhoQueCabe(ESCALA.alarme, texto, FOLGA_FAIXA),
          padding: `${PADDING_FAIXA} 0.6em`,
        }}
      >
        {texto}
      </p>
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
    case 'VISAO_GERAL':
      return dados.visaoGeral ? <PainelVisaoGeral d={dados.visaoGeral} /> : <SemLeitura chave={chave} />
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
      <p className="tv-mono uppercase tracking-[0.3em]" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-suave)' }}>
        Nenhum painel ligado
      </p>
    </div>
  )
}
