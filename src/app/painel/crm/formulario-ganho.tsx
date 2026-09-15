'use client'

/**
 * O FORMULÁRIO DO GANHO — o mesmo no quadro do funil e na tela do negócio.
 *
 * Rodrigo, 15/09/2026: "No pedido, precisa estar como ficou acordado o
 * pagamento, endereço completo da entrega (com referência), e valor total,
 * meios de pagamentos... assim que arrastar pra dentro da etapa GANHO, precisa
 * solicitar todas essas informações, pq dali pra frente já tem que ter todos os
 * dados."
 *
 * Decisões dele: entrada e saldo com meios SEPARADOS, mais uma observação do
 * combinado; entrega com endereço completo e referência, OU cliente retira.
 *
 * ⚠️ UM COMPONENTE, DUAS PORTAS. Eram dois modais com a mesma pergunta escrita
 * duas vezes; a primeira regra que mudasse num só deixaria o quadro fechando
 * venda que a tela do negócio recusa. As regras vêm do domínio
 * (`fechamento-venda`, `acordo-do-ganho`) — as mesmas que o servidor aplica.
 *
 * ⚠️ O BOTÃO NÃO SAI DA TELA. O rodapé é `sticky`: com o endereço, o formulário
 * passa da altura do notebook, e ação que só aparece rolando é ação que a
 * vendedora não acha (o defeito de 19/08 na janela de editar produto).
 */

import { useEffect, useState, type FormEvent } from 'react'
import { Btn, Input, Label, Select, Textarea, cls } from '@/components/ui'
import { CamposCartao } from '@/app/painel/crm/campos-cartao'
import { enderecoParaGanho } from '@/app/painel/crm/actions'
import { validarFechamento } from '@/domain/fechamento-venda'
import { FORMAS, type FormaPagamento } from '@/domain/forma-pagamento'
import { AVISO_CARTAO_SEM_PAPEL, ENTRADA_PADRAO_PCT, cartaoAceitaTabela } from '@/domain/taxa-cartao'
import { UFS, validarEntregaDoGanho, validarMeiosDoGanho, type EntregaDoGanho } from '@/domain/acordo-do-ganho'
import type { TabelaPreco } from '@/domain/tabela-preco'

const reais = (n: number) => `R$ ${new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number.isFinite(n) ? n : 0)}`

export interface DadosDoGanho {
  /** Meio do SALDO (ou da entrada, quando ela é o pagamento inteiro). */
  forma_pagamento: FormaPagamento
  entrada_valor: number
  cartao_parcelas: number | null
  entrada_forma: FormaPagamento | null
  obs_pagamento: string | null
  entrega: EntregaDoGanho
}

const ENDERECO_VAZIO = { cep: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '', referencia: '' }

export function FormularioGanho({
  negocioId,
  total,
  tabela,
  inicial,
  custoTotal,
  totalCheio,
  pendente,
  erro = null,
  onVoltar,
  onConfirmar,
}: {
  negocioId: string
  /** Total do orçamento. */
  total: number
  /** A tabela do orçamento — cartão é sempre com papel. */
  tabela: TabelaPreco
  /** O que a vendedora já combinou no orçamento: o Ganho abre nessa condição. */
  inicial: { parcelas: number | null; entrada: number | null; entradaPctProposta?: number }
  /** Custo e preço cheio dos itens — só a tela do negócio tem; o quadro passa `undefined`. */
  custoTotal?: number | null
  totalCheio?: number | null
  pendente: boolean
  /**
   * Recusa do servidor. O modal NÃO fecha antes da resposta: com endereço
   * digitado, fechar e mostrar o erro lá fora faria a vendedora redigitar tudo.
   */
  erro?: string | null
  onVoltar: () => void
  onConfirmar: (dados: DadosDoGanho) => void
}) {
  const cartaoLiberado = cartaoAceitaTabela(tabela)
  const combinadoNoCartao = inicial.parcelas != null && cartaoLiberado

  const [entradaTxt, setEntradaTxt] = useState(inicial.entrada != null && inicial.entrada > 0 ? inicial.entrada.toFixed(2) : '')
  // ⚠️ COMEÇAM VAZIOS, salvo o que o orçamento já disse: meio pré-marcado deixa
  // confirmar sem a vendedora escolher (mesma regra do motivo de perda).
  const [entradaForma, setEntradaForma] = useState<FormaPagamento | ''>(combinadoNoCartao ? 'PIX' : '')
  const [saldoForma, setSaldoForma] = useState<FormaPagamento | ''>(combinadoNoCartao ? 'CARTAO' : '')
  const [parcelas, setParcelas] = useState<number | null>(combinadoNoCartao ? inicial.parcelas : null)
  const [obs, setObs] = useState('')
  const [modoEntrega, setModoEntrega] = useState<'ENTREGA' | 'RETIRA' | ''>('')
  const [endereco, setEndereco] = useState(ENDERECO_VAZIO)

  // O endereço que o sistema já conhece (pedido ou cliente) — para confirmar.
  // Só preenche o que está VAZIO: a vendedora pode ter começado a digitar.
  useEffect(() => {
    let vivo = true
    enderecoParaGanho(negocioId).then((r) => {
      if (!vivo) return
      if (r.endereco) setEndereco((atual) => (Object.values(atual).some((v) => v.trim()) ? atual : { ...ENDERECO_VAZIO, ...r.endereco }))
      if (r.retira != null) setModoEntrega((atual) => atual || (r.retira ? 'RETIRA' : 'ENTREGA'))
    })
    return () => {
      vivo = false
    }
  }, [negocioId])

  const entradaNum = entradaTxt.trim() === '' ? 0 : Number(entradaTxt.replace(',', '.'))
  const entradaEhNumero = Number.isFinite(entradaNum)
  const entrada = entradaEhNumero ? entradaNum : 0
  const saldo = Math.round((total - entrada) * 100) / 100
  const temEntrada = entrada > 0
  const temSaldo = saldo > 0

  // O meio que liga a condição de cartão é o do SALDO; pago tudo na entrada, o
  // da entrada responde pelos dois.
  const formaPrincipal: FormaPagamento | '' = temSaldo ? saldoForma : entradaForma
  const entrega: EntregaDoGanho | null =
    modoEntrega === 'RETIRA' ? { retira: true } : modoEntrega === 'ENTREGA' ? { retira: false, endereco } : null

  const regras = [
    validarFechamento({
      forma_pagamento: formaPrincipal || null,
      entrada_valor: entradaEhNumero ? entradaNum : -1,
      valor_total: total,
      cartao_parcelas: formaPrincipal === 'CARTAO' ? parcelas : null,
      tabela,
    }),
    validarMeiosDoGanho({ total, entrada, entradaForma: temEntrada ? entradaForma || null : null, saldoForma: temSaldo ? saldoForma || null : null }),
    validarEntregaDoGanho(entrega),
  ]
  const falta = regras.find((r) => !r.ok)

  function trocarSaldoForma(nova: FormaPagamento | '') {
    setSaldoForma(nova)
    if (nova !== 'CARTAO') {
      setParcelas(null)
      return
    }
    // Cartão traz a entrada da PROPOSTA quando o campo está vazio — a mesma que o
    // papel mostrou ao cliente (ver a nota longa em `painel-negocio`).
    if (entradaTxt.trim() === '' && total > 0) {
      const pct = inicial.entradaPctProposta ?? ENTRADA_PADRAO_PCT
      setEntradaTxt((Math.round(((total * pct) / 100) * 100) / 100).toFixed(2))
      if (!entradaForma) setEntradaForma('PIX')
    }
  }

  function campo(nome: keyof typeof ENDERECO_VAZIO, valor: string) {
    setEndereco((e) => ({ ...e, [nome]: valor }))
  }

  function confirmar(ev: FormEvent) {
    ev.preventDefault()
    if (falta || !formaPrincipal || !entrega) return
    onConfirmar({
      forma_pagamento: formaPrincipal,
      entrada_valor: entrada,
      cartao_parcelas: formaPrincipal === 'CARTAO' ? parcelas : null,
      entrada_forma: temEntrada ? (entradaForma || null) : null,
      obs_pagamento: obs.trim() || null,
      entrega,
    })
  }

  const opcoesMeio = (permitirCartao: boolean) =>
    FORMAS.map((f) => {
      const barrada = f.valor === 'CARTAO' && !permitirCartao
      return (
        <option key={f.valor} value={f.valor} disabled={barrada}>
          {barrada ? `${f.rotulo} — só com papel` : f.rotulo}
        </option>
      )
    })

  return (
    <form onSubmit={confirmar} aria-label="Dados do Ganho">
      {/* ── PAGAMENTO ─────────────────────────────────────────────────── */}
      <fieldset>
        <legend className="text-[11px] font-bold uppercase tracking-wide text-verde-escuro">Pagamento</legend>
        <p className="mt-1 text-sm text-gray-600">
          Valor total do pedido: <strong className="text-grafite">{reais(total)}</strong>
        </p>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block">
            <Label>Entrada (R$)</Label>
            <Input
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={entradaTxt}
              onChange={(e) => setEntradaTxt(e.target.value)}
              placeholder="0,00"
            />
          </label>
          {temEntrada && (
            <label className="block">
              <Label>Meio da entrada</Label>
              <Select value={entradaForma} onChange={(e) => setEntradaForma(e.target.value as FormaPagamento | '')}>
                <option value="">Escolha…</option>
                {opcoesMeio(cartaoLiberado)}
              </Select>
            </label>
          )}
        </div>
        {entradaEhNumero && entrada > total && (
          <p className="mt-1 text-[11px] font-semibold text-perigo">A entrada passa do total do pedido.</p>
        )}

        {temSaldo && (
          <label className="mt-3 block">
            <Label>
              Meio do saldo · <span className="font-normal normal-case">{reais(saldo)}</span>
            </Label>
            <Select value={saldoForma} onChange={(e) => trocarSaldoForma(e.target.value as FormaPagamento | '')}>
              <option value="">Escolha…</option>
              {opcoesMeio(cartaoLiberado)}
            </Select>
            {!cartaoLiberado && <span className="mt-1 block text-[11px] text-gray-500">{AVISO_CARTAO_SEM_PAPEL}</span>}
          </label>
        )}

        {formaPrincipal === 'CARTAO' && (
          <CamposCartao total={total} entrada={entrada} parcelas={parcelas} onParcelas={setParcelas} custoTotal={custoTotal} totalCheio={totalCheio} />
        )}

        <label className="mt-3 block">
          <Label>Combinado do pagamento (opcional)</Label>
          <Textarea value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: saldo na entrega, PIX na conta do Itaú" className="min-h-16" />
        </label>
      </fieldset>

      {/* ── ENTREGA ───────────────────────────────────────────────────── */}
      <fieldset className="mt-5 border-t border-gray-100 pt-4">
        <legend className="text-[11px] font-bold uppercase tracking-wide text-verde-escuro">Entrega</legend>
        <div className="mt-2 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Como a mercadoria sai">
          {(
            [
              ['ENTREGA', 'Entregar no endereço'],
              ['RETIRA', 'Cliente retira na fábrica'],
            ] as const
          ).map(([valor, rotulo]) => (
            <button
              key={valor}
              type="button"
              role="radio"
              aria-checked={modoEntrega === valor}
              onClick={() => setModoEntrega(valor)}
              className={cls(
                'rounded-lg border px-3 py-2 text-sm font-semibold transition',
                modoEntrega === valor ? 'border-verde bg-verde text-white' : 'border-gray-300 bg-white text-grafite hover:bg-gray-50',
              )}
            >
              {rotulo}
            </button>
          ))}
        </div>

        {modoEntrega === 'ENTREGA' && (
          <div className="mt-3 grid grid-cols-6 gap-3">
            <label className="col-span-6 block sm:col-span-2">
              <Label>CEP</Label>
              <Input inputMode="numeric" value={endereco.cep} onChange={(e) => campo('cep', e.target.value)} placeholder="00000-000" autoComplete="postal-code" />
            </label>
            <label className="col-span-6 block sm:col-span-4">
              <Label>Rua</Label>
              <Input value={endereco.logradouro} onChange={(e) => campo('logradouro', e.target.value)} autoComplete="address-line1" />
            </label>
            <label className="col-span-2 block">
              <Label>Número</Label>
              <Input value={endereco.numero} onChange={(e) => campo('numero', e.target.value)} placeholder="ou s/n" />
            </label>
            <label className="col-span-4 block">
              <Label>Complemento (opcional)</Label>
              <Input value={endereco.complemento} onChange={(e) => campo('complemento', e.target.value)} />
            </label>
            <label className="col-span-6 block sm:col-span-3">
              <Label>Bairro</Label>
              <Input value={endereco.bairro} onChange={(e) => campo('bairro', e.target.value)} />
            </label>
            <label className="col-span-4 block sm:col-span-2">
              <Label>Cidade</Label>
              <Input value={endereco.cidade} onChange={(e) => campo('cidade', e.target.value)} autoComplete="address-level2" />
            </label>
            <label className="col-span-2 block sm:col-span-1">
              <Label>UF</Label>
              <Select value={endereco.uf.toUpperCase()} onChange={(e) => campo('uf', e.target.value)}>
                <option value="">—</option>
                {UFS.map((uf) => (
                  <option key={uf} value={uf}>
                    {uf}
                  </option>
                ))}
              </Select>
            </label>
            <label className="col-span-6 block">
              <Label>Ponto de referência</Label>
              <Input value={endereco.referencia} onChange={(e) => campo('referencia', e.target.value)} placeholder="Ex.: portão azul ao lado do mercado" />
            </label>
          </div>
        )}
      </fieldset>

      {/* Rodapé firme: o que falta e o botão, sempre à vista. A sombra branca de 1rem
          cobre o respiro de baixo da janela: o `sticky` para ANTES do padding, e sem
          ela os campos rolavam visíveis por baixo do rodapé (medido no navegador). */}
      <div className="sticky bottom-0 -mx-1 mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-gray-100 bg-white px-1 pb-1 pt-3 shadow-[0_1rem_0_0_#fff]">
        {erro && (
          <p className="w-full rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-800" role="alert">
            {erro}
          </p>
        )}
        {!erro && falta && !falta.ok && (
          <p className="w-full text-[11px] font-semibold text-gray-600" role="status">
            Falta: {falta.motivo}
          </p>
        )}
        <Btn type="button" variante="fantasma" onClick={onVoltar}>
          Voltar
        </Btn>
        <Btn type="submit" disabled={pendente || Boolean(falta)}>
          {pendente ? 'Confirmando…' : 'Confirmar Ganho'}
        </Btn>
      </div>
    </form>
  )
}
