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
 * COM PAPEL, A NOTA MANDA (Rodrigo, 15/09/2026): CEP obrigatório só com papel,
 * e o cadastro do cliente — nome, CPF ou CNPJ, inscrição estadual "se tiver",
 * endereço — completo antes de fechar. Sem papel o bloco nem aparece. Endereço
 * que puxa pelo CEP e digitação sem sentido barrada: `campos-endereco`.
 *
 * ⚠️ O BOTÃO NÃO SAI DA TELA. O rodapé é `sticky`: com o endereço, o formulário
 * passa da altura do notebook, e ação que só aparece rolando é ação que a
 * vendedora não acha (o defeito de 19/08 na janela de editar produto).
 */

import { useEffect, useState, type FormEvent } from 'react'
import { Btn, Input, Label, Obrigatorio, Select, Textarea, cls } from '@/components/ui'
import { CamposCartao } from '@/app/painel/crm/campos-cartao'
import { CamposEndereco, ENDERECO_VAZIO } from '@/app/painel/crm/campos-endereco'
import { dadosParaGanho } from '@/app/painel/crm/actions'
import { validarFechamento } from '@/domain/fechamento-venda'
import { FORMAS, type FormaPagamento } from '@/domain/forma-pagamento'
import { AVISO_CARTAO_SEM_PAPEL, ENTRADA_PADRAO_PCT, cartaoAceitaTabela } from '@/domain/taxa-cartao'
import { validarDataPrevista, validarEntregaDoGanho, validarMeiosDoGanho, type EntregaDoGanho, type ResultadoAcordo } from '@/domain/acordo-do-ganho'
import { hojeSP } from '@/domain/kanban'
import { mascararDocumento, tipoDoDocumento, validarCadastroParaNota, type CadastroParaNota } from '@/domain/cadastro-do-cliente'
import { comNfDe, type TabelaPreco } from '@/domain/tabela-preco'
import { limparDigitacao } from '@/domain/texto-sem-sentido'

const reais = (n: number) => `R$ ${new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number.isFinite(n) ? n : 0)}`

export interface DadosDoGanho {
  /** Meio do SALDO (ou da entrada, quando ela é o pagamento inteiro). */
  forma_pagamento: FormaPagamento
  entrada_valor: number
  cartao_parcelas: number | null
  entrada_forma: FormaPagamento | null
  obs_pagamento: string | null
  entrega: EntregaDoGanho
  /** Só com papel; sem papel vai `null` e o servidor nem olha. */
  cliente: CadastroParaNota | null
  /** O prazo combinado, em ISO — vira a Data Prevista da folha de produção. */
  data_prevista: string
}

const CADASTRO_VAZIO = { nome: '', documento: '', inscricaoEstadual: '', semInscricaoEstadual: false, email: '' }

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
  const comPapel = comNfDe(tabela)
  const combinadoNoCartao = inicial.parcelas != null && cartaoLiberado

  const [entradaTxt, setEntradaTxt] = useState(inicial.entrada != null && inicial.entrada > 0 ? inicial.entrada.toFixed(2) : '')
  // ⚠️ COMEÇAM VAZIOS, salvo o que o orçamento já disse: meio pré-marcado deixa
  // confirmar sem a vendedora escolher (mesma regra do motivo de perda).
  const [entradaForma, setEntradaForma] = useState<FormaPagamento | ''>(combinadoNoCartao ? 'PIX' : '')
  const [saldoForma, setSaldoForma] = useState<FormaPagamento | ''>(combinadoNoCartao ? 'CARTAO' : '')
  const [parcelas, setParcelas] = useState<number | null>(combinadoNoCartao ? inicial.parcelas : null)
  const [obs, setObs] = useState('')
  const [modoEntrega, setModoEntrega] = useState<'ENTREGA' | 'RETIRA' | ''>('')
  const [dataPrevista, setDataPrevista] = useState('')
  const hoje = hojeSP()
  const [endereco, setEndereco] = useState(ENDERECO_VAZIO)
  const [cepEntregaInexistente, setCepEntregaInexistente] = useState(false)
  const [cadastroCli, setCadastroCli] = useState(CADASTRO_VAZIO)
  const [mesmoDaEntrega, setMesmoDaEntrega] = useState(true)
  const [enderecoCli, setEnderecoCli] = useState(ENDERECO_VAZIO)
  const [cepClienteInexistente, setCepClienteInexistente] = useState(false)

  // O que o sistema já conhece (pedido e cliente) — para confirmar.
  // Só preenche o que está VAZIO: a vendedora pode ter começado a digitar.
  useEffect(() => {
    let vivo = true
    const vazio = (o: Record<string, unknown>) => !Object.values(o).some((v) => typeof v === 'string' && v.trim())
    dadosParaGanho(negocioId).then((r) => {
      if (!vivo) return
      if (r.endereco) setEndereco((atual) => (vazio(atual) ? { ...ENDERECO_VAZIO, ...r.endereco } : atual))
      if (r.retira != null) setModoEntrega((atual) => atual || (r.retira ? 'RETIRA' : 'ENTREGA'))
      const prazoGravado = r.dataPrevista
      if (prazoGravado) setDataPrevista((atual) => atual || prazoGravado)
      const c = r.cliente
      if (c) {
        setCadastroCli((atual) =>
          vazio(atual)
            ? { nome: c.nome, documento: mascararDocumento(c.documento), inscricaoEstadual: c.inscricaoEstadual, semInscricaoEstadual: c.semInscricaoEstadual, email: c.email }
            : atual,
        )
        const doCadastro = c.endereco
        if (doCadastro) {
          setEnderecoCli((atual) => (vazio(atual) ? { ...ENDERECO_VAZIO, ...doCadastro } : atual))
          setMesmoDaEntrega(false)
        }
      }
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

  const tipoDoc = tipoDoDocumento(cadastroCli.documento)
  const usaEnderecoDaEntrega = modoEntrega === 'ENTREGA' && mesmoDaEntrega
  const cadastro: CadastroParaNota = {
    nome: cadastroCli.nome,
    documento: cadastroCli.documento,
    inscricaoEstadual: cadastroCli.inscricaoEstadual || null,
    semInscricaoEstadual: cadastroCli.semInscricaoEstadual,
    email: cadastroCli.email || null,
    endereco: usaEnderecoDaEntrega
      ? null
      : { cep: enderecoCli.cep, logradouro: enderecoCli.logradouro, numero: enderecoCli.numero, complemento: enderecoCli.complemento, bairro: enderecoCli.bairro, cidade: enderecoCli.cidade, uf: enderecoCli.uf },
  }
  const falha = (motivo: string): ResultadoAcordo => ({ ok: false, motivo })

  const regras: ResultadoAcordo[] = [
    validarFechamento({
      forma_pagamento: formaPrincipal || null,
      entrada_valor: entradaEhNumero ? entradaNum : -1,
      valor_total: total,
      cartao_parcelas: formaPrincipal === 'CARTAO' ? parcelas : null,
      tabela,
    }),
    validarMeiosDoGanho({ total, entrada, entradaForma: temEntrada ? entradaForma || null : null, saldoForma: temSaldo ? saldoForma || null : null }),
    // O prazo vem logo depois de escolher como a mercadoria sai.
    entrega ? validarDataPrevista(dataPrevista, hoje) : validarEntregaDoGanho(null),
    validarEntregaDoGanho(entrega, { exigeCep: comPapel }),
    modoEntrega === 'ENTREGA' && cepEntregaInexistente ? falha('CEP da entrega não encontrado — confira os números.') : { ok: true },
    ...(comPapel
      ? [
          validarCadastroParaNota(cadastro, entrega),
          !usaEnderecoDaEntrega && cepClienteInexistente ? falha('CEP do cliente não encontrado — confira os números.') : ({ ok: true } as const),
        ]
      : []),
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

  function mudarCadastro(nome: keyof typeof CADASTRO_VAZIO, valor: string | boolean) {
    setCadastroCli((c) => ({ ...c, [nome]: valor }))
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
      cliente: comPapel ? cadastro : null,
      data_prevista: dataPrevista,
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
        <p className="mt-0.5 text-[11px] text-gray-500">
          Campos com <span className="font-bold text-grafite">*</span> são obrigatórios.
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
              <Label>
                Meio da entrada
                <Obrigatorio />
              </Label>
              <Select aria-required="true" value={entradaForma} onChange={(e) => setEntradaForma(e.target.value as FormaPagamento | '')}>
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
              <Obrigatorio />
            </Label>
            <Select aria-required="true" value={saldoForma} onChange={(e) => trocarSaldoForma(e.target.value as FormaPagamento | '')}>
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
        <legend className="text-[11px] font-bold uppercase tracking-wide text-verde-escuro">
          Entrega
          <Obrigatorio />
        </legend>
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

        {/* PRAZO (Rodrigo, 15/09/2026): "Adicionar PRAZO/PREVISÃO na tela de GANHO,
            esse prazo deve sair na folha de Produção como Data Prevista". */}
        <label className="mt-3 block sm:w-1/2">
          <Label>
            {modoEntrega === 'RETIRA' ? 'Data prevista de retirada' : modoEntrega === 'ENTREGA' ? 'Data prevista de entrega' : 'Data prevista'}
            <Obrigatorio />
          </Label>
          <Input type="date" min={hoje} value={dataPrevista} onChange={(e) => setDataPrevista(e.target.value)} aria-required="true" className="tnum" />
        </label>

        {modoEntrega === 'ENTREGA' && (
          <CamposEndereco prefixo="entrega" valor={endereco} onChange={setEndereco} exigeCep={comPapel} comReferencia onCepInexistente={setCepEntregaInexistente} />
        )}
      </fieldset>

      {/* ── CLIENTE (só com papel) ────────────────────────────────────── */}
      {comPapel && (
        <fieldset className="mt-5 border-t border-gray-100 pt-4">
          <legend className="text-[11px] font-bold uppercase tracking-wide text-verde-escuro">Cadastro do cliente para a nota</legend>
          <div className="mt-3 grid grid-cols-6 gap-3">
            {/* Documento e inscrição lado a lado; o nome numa linha inteira, porque
                razão social é longa ("11.222.333/0001-81" não cabia em 1/3 da janela). */}
            <label className="col-span-6 block sm:col-span-3">
              <Label>
                CPF ou CNPJ
                <Obrigatorio />
              </Label>
              <Input
                aria-required="true"
                value={cadastroCli.documento}
                onChange={(e) => mudarCadastro('documento', mascararDocumento(e.target.value))}
                inputMode={/[A-Za-z]/.test(cadastroCli.documento) ? 'text' : 'numeric'}
                placeholder="000.000.000-00"
                maxLength={18}
                autoComplete="off"
                className="tnum"
              />
            </label>
            {tipoDoc === 'PJ' && (
              <div className="col-span-6 sm:col-span-3">
                <label className="block">
                  <Label>
                    Inscrição estadual
                    {!cadastroCli.semInscricaoEstadual && <Obrigatorio />}
                  </Label>
                  <Input
                    aria-required={!cadastroCli.semInscricaoEstadual}
                    value={cadastroCli.semInscricaoEstadual ? '' : cadastroCli.inscricaoEstadual}
                    onChange={(e) => mudarCadastro('inscricaoEstadual', e.target.value.toUpperCase().replace(/[^0-9P.\-/ ]/g, ''))}
                    disabled={cadastroCli.semInscricaoEstadual}
                    inputMode="numeric"
                    maxLength={20}
                    placeholder={cadastroCli.semInscricaoEstadual ? 'A empresa não tem' : 'Só os números'}
                    className="tnum"
                  />
                </label>
                <label className="mt-1.5 flex items-center gap-2 text-sm text-grafite">
                  <input
                    type="checkbox"
                    className="size-4 accent-verde"
                    checked={cadastroCli.semInscricaoEstadual}
                    onChange={(e) => {
                      mudarCadastro('semInscricaoEstadual', e.target.checked)
                      if (e.target.checked) mudarCadastro('inscricaoEstadual', '')
                    }}
                  />
                  A empresa não tem inscrição estadual
                </label>
              </div>
            )}
            <label className="col-span-6 block">
              <Label>
                {tipoDoc === 'PJ' ? 'Razão social' : tipoDoc === 'PF' ? 'Nome completo' : 'Nome completo ou razão social'}
                <Obrigatorio />
              </Label>
              <Input aria-required="true" value={cadastroCli.nome} onChange={(e) => mudarCadastro('nome', limparDigitacao(e.target.value))} maxLength={120} autoComplete="off" />
            </label>
            <label className="col-span-6 block">
              <Label>
                E-mail <span className="font-normal text-gray-500">(opcional)</span>
              </Label>
              <Input type="email" value={cadastroCli.email} onChange={(e) => mudarCadastro('email', e.target.value.trim())} maxLength={120} autoComplete="off" />
            </label>
          </div>

          <div className="mt-4">
            <span className="block text-sm font-medium text-gray-700">
              Endereço do cliente
              <Obrigatorio />
            </span>
            {modoEntrega === 'ENTREGA' && (
              <label className="mt-1 flex items-center gap-2 text-sm text-grafite">
                <input type="checkbox" className="size-4 accent-verde" checked={mesmoDaEntrega} onChange={(e) => setMesmoDaEntrega(e.target.checked)} />
                O mesmo da entrega
              </label>
            )}
            {!usaEnderecoDaEntrega && (
              <CamposEndereco prefixo="cliente" valor={enderecoCli} onChange={setEnderecoCli} exigeCep comReferencia={false} onCepInexistente={setCepClienteInexistente} />
            )}
          </div>
        </fieldset>
      )}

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
