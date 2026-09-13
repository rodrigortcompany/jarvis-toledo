'use client'

import type { DadosTv } from '@/app/api/tv/[codigo]/payload'
import { Cartao, MEDIDA, MolduraPainel, Numero, Rotulo, inteiro } from '@/app/tv/[codigo]/paineis/base'

/**
 * Entregas: três números de cartão em cima, o dia de hoje embaixo.
 *
 * A UNIDADE ESTÁ ESCRITA em cada número — "cargas" em rota, previstas e
 * entregues (a mesma unidade da tela de Romaneios), "pedidos" prontos para
 * carregar. Sem ela, "2 em rota" e "5 prontos" parecem a mesma coisa contada
 * duas vezes.
 *
 * 🔴 "Prontos para carregar" é a MESMA conta da tela de Carregamento
 * (`domain/carga.pedidosProntosParaCarregar`). Era "aguardando carga", que
 * contava pedido liberado ainda na máquina — a TV dizia 1 e o Carregamento, 0.
 *
 * O ouro é do "entregues no mês", o resultado do período — como o m² produzido
 * no painel de produção.
 */
export function PainelEntregas({ d }: { d: NonNullable<DadosTv['entregas']> }) {
  return (
    <MolduraPainel chave="ENTREGAS">
      <div
        className="grid h-full min-h-0 grid-cols-3 grid-rows-[minmax(0,1.15fr)_minmax(0,1fr)]"
        style={{ gap: MEDIDA.espaco }}
      >
        <Numero
          rotulo="Em rota agora"
          valor={inteiro(d.emRota)}
          apoio={d.emRota === 1 ? 'carga a caminho do cliente' : 'cargas a caminho do cliente'}
        />
        <Numero
          rotulo="Prontos para carregar"
          valor={inteiro(d.prontosParaCarregar)}
          apoio={d.prontosParaCarregar === 1 ? 'pedido com a produção terminada, sem carga' : 'pedidos com a produção terminada, sem carga'}
        />
        <Numero
          rotulo="Entregues no mês"
          valor={inteiro(d.entreguesNoMes)}
          cor="var(--tv-ouro)"
          apoio={d.entreguesNoMes === 1 ? 'carga entregue' : 'cargas entregues'}
        />

        <Cartao className="col-span-3">
          <Rotulo>Previstas para hoje</Rotulo>
          {d.previstasHoje > 0 ? (
            <div className="flex min-h-0 flex-1 items-center" style={{ gap: MEDIDA.respiro }}>
              <p className="shrink-0 font-extrabold leading-none" style={{ fontSize: MEDIDA.destaque, color: 'var(--tv-texto)' }}>
                {inteiro(d.previstasHoje)}
              </p>
              <p className="min-w-0 font-bold leading-tight" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-suave)' }}>
                {d.previstasHoje === 1 ? 'carga marcada para hoje, ainda não entregue' : 'cargas marcadas para hoje, ainda não entregues'}
              </p>
            </div>
          ) : (
            // 🔴 COM PALAVRAS: um "0" sozinho no cartão de baixo, a 6 metros,
            // lê como número que não carregou. Neutro de propósito — dia sem
            // entrega marcada não é bom nem ruim.
            <p className="flex min-h-0 flex-1 items-center font-extrabold leading-tight" style={{ fontSize: MEDIDA.destaque, color: 'var(--tv-texto)' }}>
              Nenhuma prevista para hoje
            </p>
          )}
        </Cartao>
      </div>
    </MolduraPainel>
  )
}
