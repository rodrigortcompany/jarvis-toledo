'use client'

/**
 * A ENTRADA E O PARCELAMENTO DA PROPOSTA — o que sai em TODO orçamento.
 *
 * 🔴 PEDIDO DO RODRIGO (14/09/2026): "em todos os orçamentos vim por padrão a
 * entrada com trinta por cento ... esse valor pode ser alterado no orçamento
 * também ... às vezes pode ser dez, vinte, trinta e cinquenta por cento ... e o
 * restante já vim puxando as parcelas do cartão ... e abaixo ... pagar à vista
 * no PIX ... o valor total porém sem juros".
 *
 * A vendedora escolhe o PERCENTUAL e vê, antes de imprimir, exatamente o que o
 * papel vai mostrar: a entrada, o saldo em 3, 6, 9 e 12x e o saldo no PIX. A
 * prévia é a MESMA conta do impresso (`opcoesDePagamento`) — número que ela
 * falar no WhatsApp tem que ser o do papel.
 *
 * ⚠️ UMA ENTRADA SÓ NO PAPEL. Com condição de cartão combinada (o bloco logo
 * abaixo), a entrada dela manda (`entradaDaProposta`), e este bloco diz isso em
 * vez de oferecer um segundo campo que o impresso ignoraria.
 */

import { useState } from 'react'
import { Card, Input, Label } from '@/components/ui'
import { BtnSubmit } from '@/components/btn-submit'
import { salvarEntradaProposta } from '@/app/painel/crm/actions'
import {
  ENTRADA_PADRAO_PCT,
  cartaoAceitaTabela,
  formatarPct,
  interpretarEntradaPct,
  opcoesDePagamento,
} from '@/domain/taxa-cartao'
import type { TabelaPreco } from '@/domain/tabela-preco'
import { rotuloDoSaldo } from '@/app/orcamento/[id]/bloco-pagamento'

const brl = (v: number) => `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** Os atalhos que o Rodrigo citou, e o padrão da casa entre eles. */
const ATALHOS = [10, 20, 30, 50]

export function EntradaProposta({
  negocioId,
  total,
  tabela,
  entradaPctGravada,
  entradaDaCondicaoPct,
  temItens = true,
}: {
  negocioId: string
  /** Total do orçamento à vista. */
  total: number
  tabela: TabelaPreco
  /** `orc_entrada_pct` — `null` usa o padrão da casa. */
  entradaPctGravada: number | null
  /** Entrada da condição de cartão combinada, em %; `null` quando não há condição. */
  entradaDaCondicaoPct: number | null
  /** Sem itens anexados o impresso não mostra bloco de pagamento — a prévia também não. */
  temItens?: boolean
}) {
  const [texto, setTexto] = useState(entradaPctGravada != null ? formatarPct(entradaPctGravada) : '')
  const lido = interpretarEntradaPct(texto)
  const combinada = entradaDaCondicaoPct != null
  const pctEfetivo = combinada ? entradaDaCondicaoPct : lido.ok ? (lido.pct ?? ENTRADA_PADRAO_PCT) : null
  const opcoes =
    pctEfetivo != null && temItens
      ? opcoesDePagamento({ total, entradaPct: pctEfetivo, aceitaCartao: cartaoAceitaTabela(tabela) })
      : null
  // 🔴 A prévia muda no clique; o papel, só depois de salvar. Sem este aviso, o
  // atalho de 50% mostrava a conta nova e o impresso saía com a antiga.
  const pctGravadoEfetivo = entradaPctGravada ?? ENTRADA_PADRAO_PCT
  const naoSalvo = !combinada && lido.ok && (lido.pct ?? ENTRADA_PADRAO_PCT) !== pctGravadoEfetivo

  return (
    <Card className="p-4">
      <details open>
        <summary className="cursor-pointer list-none">
          <span className="text-sm font-semibold uppercase tracking-wide text-gray-500">Entrada e parcelamento</span>
          <span className="ml-2 text-xs text-gray-400">
            {pctEfetivo != null ? `${formatarPct(pctEfetivo)}% de entrada` : 'entrada inválida'}
            {combinada ? ' · da condição de cartão' : entradaPctGravada == null ? ' · padrão da casa' : ''} · sai em todo
            orçamento
          </span>
        </summary>

        {combinada ? (
          <p className="mt-3 rounded-lg border border-verde/25 bg-verde-claro/50 p-3 text-sm leading-snug text-grafite">
            A condição de cartão combinada abaixo define a entrada desta proposta:{' '}
            <strong>{formatarPct(entradaDaCondicaoPct)}%</strong>. Para voltar a escolher aqui, desmarque o cartão.
          </p>
        ) : (
          <form action={salvarEntradaProposta} className="mt-3 space-y-3">
            <input type="hidden" name="negocio_id" value={negocioId} />
            <div className="flex flex-wrap items-end gap-3">
              <label className="block w-32">
                <Label>Entrada (%)</Label>
                <Input
                  name="orc_entrada_pct"
                  inputMode="decimal"
                  value={texto}
                  onChange={(e) => setTexto(e.target.value)}
                  placeholder={String(ENTRADA_PADRAO_PCT)}
                  aria-invalid={!lido.ok}
                />
              </label>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Atalhos de entrada">
                {ATALHOS.map((p) => {
                  const ativo = pctEfetivo === p
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setTexto(p === ENTRADA_PADRAO_PCT ? '' : String(p))}
                      aria-pressed={ativo}
                      className={`rounded-lg border px-3 py-1.5 text-sm font-semibold tabular-nums transition ${
                        ativo ? 'border-verde bg-verde text-white' : 'border-gray-300 bg-white text-grafite hover:bg-gray-50'
                      }`}
                    >
                      {p}%
                    </button>
                  )
                })}
              </div>
            </div>
            {!lido.ok && <p className="text-[11px] font-semibold text-perigo">{lido.motivo}</p>}
            {naoSalvo && (
              <p className="text-[11px] font-semibold text-amber-800" role="status">
                Ainda não salvo: o orçamento impresso continua com {formatarPct(pctGravadoEfetivo)}% de entrada.
              </p>
            )}
            <p className="text-[11px] leading-snug text-gray-400">
              Em branco usa o padrão da casa ({ENTRADA_PADRAO_PCT}%). Guardado em percentual: continua certo se os itens do
              orçamento mudarem.
            </p>
            <div className="flex justify-end">
              <BtnSubmit pendingText="Salvando…">Salvar entrada</BtnSubmit>
            </div>
          </form>
        )}

        {/* A PRÉVIA DO PAPEL — a mesma conta do orçamento impresso. */}
        {opcoes ? (
          <dl className="mt-3 space-y-1 border-t border-gray-100 pt-3 text-sm tabular-nums" aria-label="Prévia das opções de pagamento">
            <Linha rotulo={`Entrada em PIX (${formatarPct(opcoes.entradaPct)}%)`} valor={brl(opcoes.entrada)} />
            {/* Mesmo rótulo do papel (Rodrigo, 15/09/2026: "Saldo em até 12x: xxxxxxx"). */}
            <Linha rotulo={rotuloDoSaldo(opcoes)} valor={brl(opcoes.saldo)} forte />
            {opcoes.cartao.map((c) => (
              <Linha
                key={c.parcelas}
                rotulo={`Saldo em ${c.parcelas}x · juros de ${formatarPct(c.taxaPct)}%`}
                valor={`${c.parcelas}x de ${brl(c.valorParcela)}`}
              />
            ))}
            <Linha rotulo="Saldo à vista no PIX · sem juros" valor={brl(opcoes.pix.saldo)} forte />
            {!cartaoAceitaTabela(tabela) && (
              <div className="pt-1 text-[11px] leading-snug text-gray-400">
                Orçamento sem papel: o impresso não oferece cartão.
              </div>
            )}
          </dl>
        ) : (
          (total <= 0 || !temItens) && (
            <p className="mt-3 border-t border-gray-100 pt-3 text-[11px] text-gray-400">
              Anexe os produtos para ver as opções de pagamento.
            </p>
          )
        )}
      </details>
    </Card>
  )
}

function Linha({ rotulo, valor, forte }: { rotulo: string; valor: string; forte?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className={forte ? 'font-semibold text-grafite' : 'text-grafite/75'}>{rotulo}</dt>
      <dd className={forte ? 'font-semibold text-grafite' : 'text-grafite'}>{valor}</dd>
    </div>
  )
}
