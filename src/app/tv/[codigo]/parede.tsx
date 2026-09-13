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

import { useEffect, useState } from 'react'
import type { DadosTv } from '@/app/api/tv/[codigo]/payload'
import type { ChavePainelTv } from '@/domain/painel-tv'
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

const LEITURA_MS = MINUTOS_ENTRE_LEITURAS * 60_000
/** O relógio mostra minutos; 30s é o bastante para ele nunca ficar um minuto inteiro atrasado. */
const RELOGIO_MS = 30_000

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
    typeof o.lidoEm === 'string' &&
    typeof o.segundosPorTela === 'number' &&
    Array.isArray(o.telas)
  )
}

export function Parede({ inicial, codigo }: { inicial: DadosTv; codigo: string }) {
  // 🔴 A primeira pintura vem do servidor (`inicial`): TV que liga na tomada
  // não pode ficar em tela vazia esperando o primeiro fetch.
  const [dados, setDados] = useState<DadosTv>(inicial)
  const [indice, setIndice] = useState(0)
  const [decorrido, setDecorrido] = useState(0)
  const [lidoEm, setLidoEm] = useState(inicial.lidoEm)
  // `null` até montar: a hora do servidor e a do navegador nunca batem, e
  // renderizar a hora no servidor dá erro de hidratação.
  const [agora, setAgora] = useState<Date | null>(null)

  const telas = dados.telas
  const total = telas.length
  const segundos = dados.segundosPorTela
  // A configuração pode encolher entre uma leitura e outra (o Kaique desligou
  // um painel): o índice antigo não pode apontar para fora da lista.
  const posicao = total > 0 ? indice % total : 0

  // Lê de novo SEM PISCAR: o estado só troca quando a resposta chega inteira e
  // válida. Falha de rede, 404 (parede desligada) ou 429 mantêm o que está na
  // tela — quem avisa que o dado envelheceu é o "lido às" do cabeçalho.
  useEffect(() => {
    let montado = true
    const ler = async () => {
      try {
        const resposta = await fetch(`/api/tv/${codigo}`, { cache: 'no-store' })
        if (!resposta.ok) return
        const corpo: unknown = await resposta.json()
        if (!montado || !pareceDadosTv(corpo)) return
        setDados(corpo)
        setLidoEm(corpo.lidoEm)
      } catch {
        // Rede caiu: a parede segue com a última leitura boa.
      }
    }
    const intervalo = setInterval(() => void ler(), LEITURA_MS)
    return () => {
      montado = false
      clearInterval(intervalo)
    }
  }, [codigo])

  useEffect(() => {
    const tique = () => setAgora(new Date())
    tique()
    const intervalo = setInterval(tique, RELOGIO_MS)
    return () => clearInterval(intervalo)
  }, [])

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
            style={{ fontSize: MEDIDA.rotulo, color: 'var(--tv-suave)', gap: '0.7em' }}
          >
            {/* Parada de propósito: animação infinita é proibida no Toledo
                (DESIGN.md). A bolinha só diz "esta tela lê sozinha". */}
            <span
              aria-hidden
              className="inline-block shrink-0 rounded-full"
              style={{ width: '0.6em', height: '0.6em', background: 'var(--tv-verde)' }}
            />
            Lido às {horaSP(new Date(lidoEm))}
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
