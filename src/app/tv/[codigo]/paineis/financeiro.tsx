'use client'

import type { ReactNode } from 'react'
import type { DadosTv } from '@/app/api/tv/[codigo]/payload'
import { Cartao, ESCALA, MEDIDA, MolduraPainel, Rotulo, brilho, corDoResultado, moeda, tamanhoQueCabe } from '@/app/tv/[codigo]/paineis/base'

/** Até quantos caracteres o valor fica no tamanho cheio ("R$ 12.345.678" tem 13). Passou, encolhe. */
const FOLGA_VALOR = 14

/**
 * Financeiro em três faixas deitadas, uma por número.
 *
 * Faixa e não três cartões lado a lado: dinheiro é o número mais comprido da
 * parede. "R$ 1.234.567" no tamanho de cartão ocupa ~700px em 1080p, e um terço
 * da tela tem ~530px úteis — o valor cortaria justo nos milhares.
 *
 * Os três nomes são os do cockpit do financeiro ("A receber", "vencido",
 * "Recebido no mês"), porque os números também são os dele.
 */
export function PainelFinanceiro({ d }: { d: NonNullable<DadosTv['financeiro']> }) {
  return (
    <MolduraPainel chave="FINANCEIRO">
      <div className="grid h-full min-h-0 grid-rows-[repeat(3,minmax(0,1fr))]" style={{ gap: MEDIDA.espaco }}>
        <Faixa rotulo="A receber agora" apoio="saldo em aberto dos pedidos liberados">
          <Valor cor={corDoResultado(d.aReceber)}>{moeda(d.aReceber)}</Valor>
        </Faixa>

        <Faixa rotulo="Vencido" apoio="do a receber, já passou do vencimento">
          {d.vencido > 0 ? (
            <Valor cor="var(--tv-perigo)">{moeda(d.vencido)}</Valor>
          ) : (
            // 🔴 COM PALAVRAS: "R$ 0" isolado parece valor que não carregou.
            // No tamanho de linha (56px), não do valor: a frase de estado vazio
            // não pode gritar mais que os dois valores de verdade da tela.
            <p className="font-extrabold leading-tight" style={{ fontSize: MEDIDA.linha, color: 'var(--tv-verde)' }}>
              Nada vencido
            </p>
          )}
        </Faixa>

        {/* "entrou no caixa" saiu: repetia "Recebido". */}
        <Faixa rotulo="Recebido no mês">
          <Valor cor={corDoResultado(d.recebidoNoMes)}>{moeda(d.recebidoNoMes)}</Valor>
        </Faixa>
      </div>
    </MolduraPainel>
  )
}

/**
 * 🔴 RÓTULO COLADO AO VALOR. Com `justify-between`, o nome ficava na borda
 * esquerda e o valor na direita — 1.300px de distância em 1080p, e a 6 metros o
 * olho não liga um ao outro. Agora são duas colunas fixas: o valor começa logo
 * depois do rótulo, e os três valores continuam alinhados entre si.
 */
function Faixa({ rotulo, apoio, children }: { rotulo: string; apoio?: string; children: ReactNode }) {
  return (
    <Cartao>
      <div
        className="grid min-h-0 min-w-0 flex-1 items-center"
        style={{ gridTemplateColumns: 'minmax(0, 0.8fr) minmax(0, 1.2fr)', gap: MEDIDA.respiro }}
      >
        <div className="flex min-w-0 flex-col" style={{ gap: 'clamp(4px, 0.8vh, 12px)' }}>
          <Rotulo>{rotulo}</Rotulo>
          {apoio && (
            <p className="font-medium leading-snug" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-suave)' }}>
              {apoio}
            </p>
          )}
        </div>
        <div className="min-w-0">{children}</div>
      </div>
    </Cartao>
  )
}

/**
 * 🔴 O valor NUNCA é cortado: o cartão é `overflow-hidden`, e um valor que não
 * coubesse perdia os últimos dígitos sem aviso. Encolhe pelo comprimento
 * (`tamanhoQueCabe`) em vez de cortar.
 */
function Valor({ cor, children }: { cor: string; children: string }) {
  return (
    <p
      className="tv-num whitespace-nowrap leading-none"
      style={{ fontSize: tamanhoQueCabe(ESCALA.cartao, children, FOLGA_VALOR), color: cor, textShadow: brilho(cor) }}
    >
      {children}
    </p>
  )
}
