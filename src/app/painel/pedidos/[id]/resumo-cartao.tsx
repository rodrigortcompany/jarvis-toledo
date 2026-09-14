// A CONDIÇÃO DO CARTÃO COMBINADA NO ORÇAMENTO, NA TELA DE QUEM RECEBE.
//
// Rodrigo, 11/09/2026, no bloco Pagamento: "mas cadê as x do cartão?". Antes
// isto morava só no quadro de Liberação e sumia depois de liberar — justo
// quando o link do cartão cai (D+2) e o financeiro vai conferir o extrato.
//
// 🔴 OS TRÊS VALORES SÃO DIFERENTES DE PROPÓSITO. No cartão entram DOIS
// lançamentos, e o segundo não é nenhum dos números da venda: é o link (saldo
// + juro) MENOS a retenção da operadora. O juro cobrado do cliente e a
// retenção se parecem e não batem — ela incide sobre o valor já com juro.
// Conferir por um deles faria o financeiro achar divergência onde não há.
//
// Valores CONGELADOS na venda (migrations 064/066). Server-safe: sem hooks.

import { dividirNoLink } from '@/domain/taxa-cartao'

const reais = (v: number) => `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const pct = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export interface CondicaoCartaoDaVenda {
  parcelas: number
  taxaPct: number
  entrada: number
  /** Juro cobrado do comprador (`cartao_acrescimo`). */
  acrescimo: number
  /** O que vai no link: saldo + juro. */
  saldoNoLink: number
  /** O que a operadora retém (`cartao_retencao`), congelado na venda. */
  retencao: number
}

export function ResumoCartao({ c }: { c: CondicaoCartaoDaVenda }) {
  const { valorParcela, ultimaParcela } = dividirNoLink(c.saldoNoLink, c.parcelas)
  const temLink = c.saldoNoLink > 0
  // 🔴 A PORCENTAGEM DA RETENÇÃO SAI DOS NÚMEROS CONGELADOS, não de `taxaPct`.
  // Desde 14/09/2026 `cartao_taxa_pct` guarda o juro do COMPRADOR (tabela da
  // Toledo), e a retenção usa o CET da operadora: "Retenção (5,10%): − R$ 497,33"
  // faria o financeiro conferir pela taxa errada. Retenção ÷ link dá a taxa que
  // foi de fato aplicada — em venda antiga e nova.
  const retencaoPct = temLink ? (c.retencao / c.saldoNoLink) * 100 : 0
  return (
    <div className="mb-3 rounded-lg border border-verde/30 bg-verde-claro/60 p-3 text-sm">
      <p className="font-semibold text-verde-escuro">Combinado no orçamento: cartão em {c.parcelas}x</p>
      <ul className="mt-1.5 space-y-0.5 text-grafite tabular-nums">
        <li>
          PIX de entrada: <b>{reais(c.entrada)}</b>
        </li>
        {temLink ? (
          <>
            <li>
              Link cobrado do cliente:{' '}
              <b>
                {reais(c.saldoNoLink)} em {c.parcelas}x de {reais(valorParcela)}
              </b>
              {ultimaParcela !== valorParcela ? ` (a última de ${reais(ultimaParcela)})` : ''} — inclui{' '}
              {reais(c.acrescimo)} de juro
            </li>
            <li className="text-amber-900">
              Retenção da operadora ({pct(retencaoPct)}%): <b>− {reais(c.retencao)}</b>
            </li>
            <li>
              No extrato, em D+2: <b>{reais(c.saldoNoLink - c.retencao)}</b>
            </li>
          </>
        ) : (
          <li>Sem saldo no link — a entrada quitou a venda.</li>
        )}
      </ul>
      {temLink && (
        <p className="mt-1.5 text-xs text-grafite/70">
          O juro do parcelamento é do comprador. A retenção incide sobre o valor já com juro
          {c.retencao > c.acrescimo ? ' e fica maior que ele' : ''} — por isso o depósito não bate com nenhum dos outros
          números.
        </p>
      )}
    </div>
  )
}
