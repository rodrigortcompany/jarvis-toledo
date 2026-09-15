'use client'

/**
 * OS CAMPOS DE CARTÃO DO MODAL DE GANHO — em quantas vezes, e quanto isso custa
 * à TOLEDO.
 *
 * Aparece só quando a vendedora escolhe **Cartão**. Mostra, antes de confirmar,
 * as duas metades da condição: o que o cliente paga (entrada em PIX + saldo
 * parcelado, somando o preço da venda) e o que a Toledo recebe depois da
 * retenção da operadora.
 *
 * 🔴 O JURO ENTRA NO PREÇO DO CLIENTE, E A RETENÇÃO É OUTRO NÚMERO. Desde
 * 31/08/2026 o juro do parcelamento é do comprador (Kaique: "isso acrescenta no
 * preço"); desde 14/09/2026 ele vem da tabela da Toledo (3x 5,1% · 6x 10,2% ·
 * 9x 15,3% · 12x 20,4%), e a retenção da operadora, do CET da Pagar.me. Por
 * isso o bloco do cliente e o bloco da Toledo são visualmente separados: são
 * dinheiros diferentes, e juntá-los numa coluna só é como um vira o outro por
 * engano. *
 * 🔴 UM COMPONENTE, DOIS MODAIS. O Ganho existe em duas telas — o modal do
 * kanban (`board.tsx`) e o do painel do negócio (`[id]/painel-negocio.tsx`) — e
 * as duas já carregavam cópias quase idênticas do formulário. Duplicar a conta
 * do cartão faria as duas telas divergirem no dia em que a taxa mudasse.
 *
 * ⚠️ ESTE COMPONENTE NÃO GRAVA NADA. O servidor refaz a conta em `moverEtapa`
 * antes de escrever: valor de dinheiro que chega pelo navegador é palpite do
 * cliente sobre o próprio preço. O que sobe é só a escolha do parcelamento.
 */

import { Label, Obrigatorio, Select } from '@/components/ui'
import { FAIXA_DE_PARCELAS, PARCELAS_OFERECIDAS, condicaoCartao, rotuloParcelamento, ENTRADA_PADRAO_PCT } from '@/domain/taxa-cartao'
import { margemDoCartao } from '@/domain/margem-do-cartao'

const brl = (v: number) => `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const pct = (v: number) => `${v.toFixed(2).replace('.', ',')}%`

export function CamposCartao({
  total,
  entrada,
  parcelas,
  onParcelas,
  custoTotal,
  totalCheio,
}: {
  /** Total do orçamento, na tabela COM NOTA. É o que o cliente paga. */
  total: number
  /** A entrada digitada no campo acima (a parte que vai em PIX). */
  entrada: number
  /** `null` enquanto a vendedora não escolheu. */
  parcelas: number | null
  onParcelas: (p: number | null) => void
  /**
   * Soma do custo congelado dos itens. `null` quando não dá para saber — e o
   * kanban passa `undefined` porque lá os produtos nem foram carregados.
   *
   * ⚠️ A AUSÊNCIA NÃO É SILENCIOSA. Sem custo o bloco de margem não some: ele
   * diz que não dá para afirmar. E a rede de verdade está no servidor
   * (`moverEtapa`), que tem o dado nas duas portas do Ganho.
   */
  custoTotal?: number | null
  /** Soma dos preços de TABELA, para medir o abatimento total. */
  totalCheio?: number | null
}) {
  const entradaPct = total > 0 ? (entrada / total) * 100 : 0
  const cond = parcelas != null ? condicaoCartao({ total, parcelas, entradaPct }) : null
  // Só faz sentido medir margem quando há uma condição calculada.
  const margem =
    cond && custoTotal !== undefined
      ? margemDoCartao({
          totalVenda: total,
          liquidoRecebido: cond.liquidoTotal,
          custoTotal: custoTotal,
          totalCheio: totalCheio ?? null,
        })
      : null

  return (
    <div className="mt-3 rounded-xl border border-verde/25 bg-verde-claro/50 p-3">
      <p className="text-[11px] font-bold uppercase tracking-wide text-verde-escuro">Condição do cartão</p>
      <p className="mt-1 text-[11px] leading-snug text-grafite/75">
        Regra da casa: <strong>{ENTRADA_PADRAO_PCT}% de entrada em PIX</strong> na conta da Toledo, saldo no link{' '}
        {FAIXA_DE_PARCELAS}. O juro do
        parcelamento <strong>acrescenta no preço</strong> e é por conta do comprador — incide só sobre o saldo, porque
        a entrada não passa pela operadora.
      </p>

      <label className="mt-3 block">
        <Label>
          Em quantas vezes o saldo
          <Obrigatorio />
        </Label>
        <Select
          aria-required="true"
          value={parcelas ?? ''}
          onChange={(e) => onParcelas(e.target.value === '' ? null : Number(e.target.value))}
        >
          <option value="">Escolha o parcelamento…</option>
          {/* ⚠️ SÓ AS PARCELAS DA TABELA (Rodrigo, 14/09/2026): de 3 a 12x. A
              operadora aceita qualquer número de vezes, mas oferecer o que a
              casa não tabelou é convite a montar um link com juro inventado. */}
          {PARCELAS_OFERECIDAS.map((t) => (
            <option key={t.parcelas} value={t.parcelas}>
              {rotuloParcelamento(t.parcelas)}
            </option>
          ))}
        </Select>
      </label>

      {/* 🔴 ESCOLHEU E NÃO APARECEU NADA É PIOR QUE APARECER ERRADO.
          `condicaoCartao` devolve null quando a entrada passa do total — e aí o
          quadro sumiria em silêncio logo depois de a vendedora escolher o
          parcelamento, parecendo travamento. O botão Confirmar já está bloqueado
          nesse caso; aqui a tela DIZ por quê. */}
      {parcelas != null && !cond && (
        <p className="mt-3 border-t border-verde/20 pt-3 text-[11px] leading-snug text-grafite/75">
          Ajuste a entrada para calcular o cartão — ela não pode passar do total do orçamento.
        </p>
      )}

      {cond && (
        <>
          {/* ── O QUE O CLIENTE PAGA ─────────────────────────────────────── */}
          <dl className="mt-3 space-y-1.5 border-t border-verde/20 pt-3 text-sm tabular-nums">
            <div className="pb-0.5 text-[11px] font-bold uppercase tracking-wide text-grafite/60">
              O cliente paga
            </div>
            <Linha rotulo={`Entrada em PIX (${cond.entradaPct.toFixed(0)}%)`} valor={brl(cond.entrada)} />
            <Linha rotulo="Saldo do produto" valor={brl(cond.saldoBase)} />
            <Linha
              rotulo={`Juro do parcelamento (${pct(cond.taxaPct)})`}
              valor={`+ ${brl(cond.acrescimoDoCliente)}`}
              tom="atencao"
            />
            <div className="mt-2 border-t border-verde/20 pt-2">
              <Linha rotulo={`No link, em ${cond.parcelas}x`} valor={brl(cond.saldoNoLink)} destaque />
            </div>
            {/* ⚠️ `div`, não `p` solto: dentro de <dl> só valem dt, dd e div. */}
            {cond.parcelas > 1 && cond.saldoNoLink > 0 && (
              <div className="text-[11px] text-grafite/70">
                {cond.parcelas}× de {brl(cond.valorParcela)}
                {cond.ultimaParcela !== cond.valorParcela && ` (última de ${brl(cond.ultimaParcela)})`}
              </div>
            )}
            <div className="mt-1.5 border-t border-verde/20 pt-1.5">
              <Linha rotulo="Total do cliente" valor={brl(cond.totalCliente)} destaque />
            </div>
          </dl>

          {/* ── O QUE A TOLEDO RECEBE ────────────────────────────────────────
              🔴 A RETENÇÃO NÃO É O JURO. A operadora cobra sobre o valor PASSADO
              no cartão, que já inclui o juro — então ela retém mais do que foi
              repassado. Mostrar só o juro faria parecer que a conta fecha
              redonda, e ela não fecha: sobra um resíduo por venda. */}
          <dl className="mt-3 space-y-1.5 rounded-lg border border-ouro-escuro/40 bg-ouro/20 p-2.5 text-sm tabular-nums">
            <div className="pb-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-900">
              A Toledo recebe
            </div>
            <Linha rotulo="Entrada em PIX (integral)" valor={brl(cond.entrada)} />
            <Linha
              rotulo={`Retenção da operadora (${pct(cond.cetOperadoraPct)} sobre ${brl(cond.saldoNoLink)})`}
              valor={`− ${brl(cond.retencaoDaOperadora)}`}
              tom="atencao"
            />
            <Linha rotulo="Cai do cartão, em D+2" valor={brl(cond.liquidoDoCartao)} />
            <div className="mt-1.5 border-t border-ouro-escuro/30 pt-1.5">
              <Linha rotulo="Líquido da venda" valor={brl(cond.liquidoTotal)} destaque />
            </div>
            {cond.residuoNaoRecomposto > 0 && (
              <div className="text-[11px] leading-snug text-amber-900">
                A retenção da operadora ({brl(cond.retencaoDaOperadora)}) é maior que o juro cobrado do cliente (
                {brl(cond.acrescimoDoCliente)}) nesta faixa. A venda de{' '}
                {brl(total)} entrega <strong>{brl(cond.liquidoTotal)}</strong> —{' '}
                {brl(cond.residuoNaoRecomposto)} a menos.
              </div>
            )}
          </dl>

          {/* ── A MARGEM DEPOIS DA TAXA ──────────────────────────────────────
              🔴 O desconto foi decidido no orçamento e o parcelamento aqui. As
              duas travas aprovaram cada uma no seu momento, e a taxa entra
              depois das duas — este bloco é o único lugar onde os dois números
              se encontram antes de alguém clicar em Confirmar.

              ⚠️ Não trava: vender no vermelho para não perder o cliente é
              decisão comercial legítima. O que não pode é ser tomada sem saber.
              A mesma escolha de `conferirEntrada`. */}
          {margem?.nivel === 'PREJUIZO' && (
            <div className="mt-3 rounded-lg border-2 border-perigo/60 bg-perigo/10 p-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wide text-perigo">
                Prejuízo nesta condição
              </p>
              <p className="mt-1 text-sm leading-snug text-grafite">
                A venda entrega <strong className="tabular-nums">{brl(margem.liquidoRecebido)}</strong> e o
                custo dos itens é <strong className="tabular-nums">{brl(margem.custoTotal!)}</strong> —
                faltam <strong className="tabular-nums">{brl(Math.abs(margem.sobra!))}</strong>.
              </p>
              {/* 🔴 SEM RECEITA DE "MENOS PARCELAS". Desde a tabela de 14/09/2026 o juro
                  cobrado sobe mais depressa que o CET da operadora: 3x come MAIS
                  margem que 12x. A dica que valia até então ("menos parcelas
                  resolvem") passou a mandar a vendedora para a faixa pior. */}
              {margem.descontoEfetivoPct != null &&
                margem.descontoDePrecoPct != null &&
                margem.descontoEfetivoPct > margem.descontoDePrecoPct && (
                  <p className="mt-1.5 text-[11px] leading-snug text-grafite/80">
                    O desconto de {pct(margem.descontoDePrecoPct)} vira{' '}
                    <strong>{pct(margem.descontoEfetivoPct)}</strong> de abatimento sobre a tabela quando a
                    retenção da operadora entra.
                  </p>
                )}
              <p className="mt-1.5 text-[11px] leading-snug text-grafite/80">
                Troque a faixa de parcelamento ou a entrada e confira de novo — o resultado muda com as duas.
              </p>
            </div>
          )}

          {margem?.nivel === 'OK' && margem.margemPct != null && (
            <div className="mt-3 flex items-baseline justify-between gap-3 border-t border-verde/20 pt-2 text-[11px] text-grafite/75">
              <span>Margem sobre o custo dos itens</span>
              <span className="font-semibold tabular-nums text-grafite">
                {pct(margem.margemPct)}
                {margem.perdaEmPontos != null && margem.perdaEmPontos > 0 && (
                  <span className="font-normal text-amber-800">
                    {' '}
                    (era {pct(margem.margemSemCartaoPct!)} sem o cartão)
                  </span>
                )}
              </span>
            </div>
          )}

          {/* 🔴 "NÃO SEI" DITO EM VOZ ALTA. Item sem custo congelado é venda
              anterior à migration 063. Omitir o bloco faria a ausência parecer
              aprovação — e é justamente a venda antiga, sem rastro de custo, a
              que ninguém conseguiria conferir depois. */}
          {margem?.nivel === 'INDETERMINADO' && (
            <p className="mt-3 border-t border-verde/20 pt-2 text-[11px] leading-snug text-grafite/75">
              Não dá para conferir a margem: algum item foi lançado antes de o sistema congelar custo.
              {margem.descontoEfetivoPct != null && (
                <> O abatimento sobre a tabela, com a taxa, fica em {pct(margem.descontoEfetivoPct)}.</>
              )}
            </p>
          )}
        </>
      )}
    </div>
  )
}

function Linha({
  rotulo,
  valor,
  destaque,
  tom,
}: {
  rotulo: string
  valor: string
  destaque?: boolean
  tom?: 'atencao'
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className={destaque ? 'font-bold text-grafite' : 'text-grafite/75'}>{rotulo}</dt>
      <dd
        className={
          destaque
            ? 'font-extrabold text-verde-escuro'
            : // ⚠️ `amber-800`, e não o `ouro-escuro` da marca: #e0a92e sobre fundo
              // claro dá ~2:1 de contraste e o valor da taxa é justamente o que
              // não pode passar despercebido. O ouro da marca é cor de SELO, para
              // fundo escuro — usá-lo aqui seria coerência de paleta comprada com
              // legibilidade. O projeto já usa a família amber nos avisos.
              tom === 'atencao'
              ? 'font-semibold text-amber-800'
              : 'font-semibold text-grafite'
        }
      >
        {valor}
      </dd>
    </div>
  )
}
