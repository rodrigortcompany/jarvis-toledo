'use client'

/**
 * A CONDIÇÃO DE CARTÃO, DENTRO DO ORÇAMENTO.
 *
 * 🔴 PEDIDO DO RODRIGO (31/08/2026): "pega o valor que está no orçamento; se
 * dentro do orçamento for selecionado que vai ser no cartão de crédito, aí
 * aumenta, pergunta em quantas vezes vai ser, se vai ter uma entrada ou não vai
 * ter entrada, e daí calcula também a questão das taxas."
 *
 * ─── POR QUE AQUI, E NÃO SÓ NO GANHO ────────────────────────────────────────
 *
 * A pergunta "quanto fica em 5x?" acontece DURANTE a negociação, não depois de
 * fechar. Enquanto a condição só existia no modal de Ganho, a vendedora tinha
 * que fazer a conta por fora para responder ao cliente — e o número que ela
 * dissesse no WhatsApp não era o que o sistema calcularia depois.
 *
 * Definida aqui, ela sai no orçamento impresso e o Ganho apenas confirma o que
 * já foi combinado.
 *
 * ⚠️ UMA CONDIÇÃO SÓ, EM UM LUGAR SÓ. O modal de Ganho lê o que está gravado
 * aqui em vez de perguntar de novo. Dois controles para a mesma coisa é
 * exatamente como as duas telas de painel comercial começaram — e custou uma
 * fusão. Ver `filtros-antes-do-deploy.md`, "Dois filtros na mesma tela".
 *
 * ⚠️ NÃO MEXE NO `valor_total` DO PEDIDO. O juro é condição de PAGAMENTO, e o
 * total da venda alimenta receita, CMV e a base da nota. O impresso mostra os
 * dois valores — à vista e no cartão — que é como o cliente decide.
 */

import { useState } from 'react'
import { Card, Input, Label } from '@/components/ui'
import { BtnSubmit } from '@/components/btn-submit'
import { salvarCondicaoCartao } from '@/app/painel/crm/actions'
import { CamposCartao } from '@/app/painel/crm/campos-cartao'
import { AVISO_CARTAO_SEM_PAPEL, ENTRADA_PADRAO_PCT, cartaoAceitaTabela, condicaoCartao } from '@/domain/taxa-cartao'
import type { TabelaPreco } from '@/domain/tabela-preco'

const brl = (v: number) => `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export interface CondicaoCartaoGravada {
  parcelas: number | null
  entrada: number | null
}

export function CondicaoCartaoOrcamento({
  negocioId,
  total,
  tabela,
  inicial,
  custoTotal,
  totalCheio,
  entradaPctPadrao = ENTRADA_PADRAO_PCT,
}: {
  negocioId: string
  /** Total do orçamento à vista — a base sobre a qual o juro é calculado. */
  total: number
  /** A tabela do orçamento. 🔴 Cartão é sempre com papel: em SEM_NF o bloco não oferece a condição. */
  tabela: TabelaPreco
  inicial: CondicaoCartaoGravada
  custoTotal?: number | null
  totalCheio?: number | null
  /** A entrada que ligar o cartão sugere, em % — a da proposta (`entradaDaProposta`). Padrão da casa sem ela. */
  entradaPctPadrao?: number
}) {
  const [noCartao, setNoCartao] = useState(inicial.parcelas != null)
  const [parcelas, setParcelas] = useState<number | null>(inicial.parcelas)
  // "se vai ter uma entrada ou não vai ter entrada" — é pergunta, não regra
  // fixa. A entrada da proposta (30% por padrão, 14/09/2026) é a sugestão, mas
  // venda sem entrada existe e precisa caber.
  const [comEntrada, setComEntrada] = useState((inicial.entrada ?? 0) > 0)
  const [entradaTxt, setEntradaTxt] = useState(
    inicial.entrada != null && inicial.entrada > 0 ? inicial.entrada.toFixed(2) : '',
  )

  const entradaNum = entradaTxt.trim() === '' ? 0 : Number(entradaTxt.replace(',', '.'))
  const entradaValida = Number.isFinite(entradaNum) && entradaNum >= 0 && entradaNum <= total
  const entradaEfetiva = comEntrada && entradaValida ? entradaNum : 0
  const cond = noCartao && parcelas != null ? condicaoCartao({
    total,
    parcelas,
    entradaPct: total > 0 ? (entradaEfetiva / total) * 100 : 0,
  }) : null

  function ligarCartao(ligado: boolean) {
    setNoCartao(ligado)
    if (!ligado) return
    // Ao ligar, traz a entrada da proposta (30% por padrão, 14/09/2026) — só se
    // o campo ainda estiver vazio, para não apagar o que a vendedora já digitou.
    if (entradaTxt.trim() === '' && total > 0) {
      setComEntrada(true)
      setEntradaTxt((Math.round(((total * entradaPctPadrao) / 100) * 100) / 100).toFixed(2))
    }
  }

  // 🔴 CARTÃO É SEMPRE COM PAPEL (Kaique, call de 18/08/2026). Em orçamento sem
  // papel o bloco não monta conta nenhuma — só diz a regra e o que fazer.
  // Mostrar os campos e barrar só no salvar deixaria a vendedora dizer ao
  // cliente quanto fica em 5x antes de descobrir que a condição não vale.
  if (!cartaoAceitaTabela(tabela)) {
    return (
      <Card className="p-4">
        <p>
          <span className="text-sm font-semibold uppercase tracking-wide text-gray-500">Cartão de crédito</span>
          <span className="ml-2 text-xs text-gray-400">só com papel</span>
        </p>
        <p className="mt-1.5 text-sm leading-snug text-grafite/80">{AVISO_CARTAO_SEM_PAPEL}</p>
      </Card>
    )
  }

  return (
    <Card className="p-4">
      <details open={noCartao}>
        <summary className="cursor-pointer list-none">
          <span className="text-sm font-semibold uppercase tracking-wide text-gray-500">Cartão de crédito</span>
          <span className="ml-2 text-xs text-gray-400">
            {cond
              ? `${cond.parcelas}x · cliente paga ${brl(cond.totalCliente)}`
              : noCartao
                ? 'falta escolher o parcelamento'
                : 'não é no cartão'}
          </span>
        </summary>

        <form action={salvarCondicaoCartao} className="mt-3 space-y-3">
          <input type="hidden" name="negocio_id" value={negocioId} />
          {/* O que o servidor grava. Ele refaz a conta a partir destes dois —
              valor de dinheiro calculado no navegador não é gravado. */}
          <input type="hidden" name="no_cartao" value={noCartao ? '1' : '0'} />
          <input type="hidden" name="cartao_parcelas" value={parcelas ?? ''} />
          <input type="hidden" name="entrada_valor" value={comEntrada ? entradaNum || 0 : 0} />

          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={noCartao}
              onChange={(e) => ligarCartao(e.target.checked)}
              className="h-4 w-4 accent-[var(--color-verde)]"
            />
            <span className="text-sm font-semibold text-grafite">Esta venda vai ser paga no cartão</span>
          </label>

          {noCartao && (
            <>
              <div className="rounded-lg border border-gray-200 bg-gray-50/60 p-3">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={comEntrada}
                    onChange={(e) => setComEntrada(e.target.checked)}
                    className="h-4 w-4 accent-[var(--color-verde)]"
                  />
                  <span className="text-sm font-medium text-grafite">Vai ter entrada em PIX</span>
                </label>

                {comEntrada && (
                  <label className="mt-2 block">
                    <Label>Valor da entrada</Label>
                    <Input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      value={entradaTxt}
                      onChange={(e) => setEntradaTxt(e.target.value)}
                      placeholder="0,00"
                    />
                    <span className="mt-1 block text-[11px] text-gray-400">
                      Entrada da proposta: {entradaPctPadrao.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}% ={' '}
                      {brl(Math.round(((total * entradaPctPadrao) / 100) * 100) / 100)}. Total do orçamento:{' '}
                      {brl(total)}.
                    </span>
                    {!entradaValida && (
                      <span className="mt-1 block text-[11px] font-semibold text-perigo">
                        A entrada não pode passar do total do orçamento.
                      </span>
                    )}
                  </label>
                )}

                {!comEntrada && (
                  <p className="mt-1.5 text-[11px] leading-snug text-gray-500">
                    Sem entrada: o valor inteiro vai no link do cartão, e o juro incide sobre ele todo.
                  </p>
                )}
              </div>

              <CamposCartao
                total={total}
                entrada={entradaEfetiva}
                parcelas={parcelas}
                onParcelas={setParcelas}
                custoTotal={custoTotal}
                totalCheio={totalCheio}
              />
            </>
          )}

          <div className="flex justify-end">
            <BtnSubmit pendingText="Salvando…">Salvar condição</BtnSubmit>
          </div>
        </form>
      </details>
    </Card>
  )
}
