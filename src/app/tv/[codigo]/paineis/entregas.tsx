'use client'

import type { DadosTv } from '@/app/api/tv/[codigo]/payload'
import { Cartao, FraseDeEstado, MEDIDA, MolduraPainel, Numero, Rotulo, brilho, corDoResultado, inteiro } from '@/app/tv/[codigo]/paineis/base'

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
 * O neon é do "entregues no mês", o resultado do período — como o m² produzido
 * no painel de produção — e só quando há entrega.
 */
export function PainelEntregas({ d }: { d: NonNullable<DadosTv['entregas']> }) {
  return (
    <MolduraPainel chave="ENTREGAS">
      <div
        className="grid h-full min-h-0 grid-cols-3 grid-rows-[minmax(0,1.15fr)_minmax(0,1fr)]"
        style={{ gap: MEDIDA.espaco }}
      >
        <Numero rotulo="Cargas em rota agora" valor={inteiro(d.emRota)} cor={corDoResultado(d.emRota)} />
        <Numero
          rotulo="Prontos para carregar"
          valor={inteiro(d.prontosParaCarregar)}
          cor={corDoResultado(d.prontosParaCarregar)}
          apoio={d.prontosParaCarregar === 1 ? 'pedido com a produção terminada, sem carga' : 'pedidos com a produção terminada, sem carga'}
        />
        <Numero rotulo="Cargas entregues no mês" valor={inteiro(d.entreguesNoMes)} cor={corDoResultado(d.entreguesNoMes)} />

        <Cartao className="col-span-3">
          <Rotulo>Cargas previstas para hoje</Rotulo>
          {d.previstasHoje > 0 ? (
            <div className="flex min-h-0 flex-1 items-center" style={{ gap: MEDIDA.respiro }}>
              <p className="tv-num shrink-0 leading-none" style={{ fontSize: MEDIDA.destaque, color: 'var(--tv-verde)', textShadow: brilho('var(--tv-verde)') }}>
                {inteiro(d.previstasHoje)}
              </p>
              <p className="min-w-0 font-bold leading-tight" style={{ fontSize: MEDIDA.apoio, color: 'var(--tv-suave)' }}>
                {d.previstasHoje === 1 ? 'ainda não entregue' : 'ainda não entregues'}
              </p>
            </div>
          ) : (
            // 🔴 COM PALAVRAS: um "0" sozinho no cartão de baixo, a 6 metros,
            // lê como número que não carregou. Neutro de propósito — dia sem
            // entrega marcada não é bom nem ruim.
            <FraseDeEstado bom={false}>Nenhuma prevista para hoje</FraseDeEstado>
          )}
        </Cartao>
      </div>
    </MolduraPainel>
  )
}
