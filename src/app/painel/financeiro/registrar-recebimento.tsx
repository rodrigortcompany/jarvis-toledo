'use client'

// O BOTÃO QUE FALTAVA NO FINANCEIRO.
//
// 🔴 Rodrigo, 19/08/2026: "o financeiro tem que liberar somente mediante
// pagamento — e vai liberar isso como, onde? Está faltando algum botão, algum
// campo pra colocar o valor e confirmar recebimento. Sem isso acaba bagunçando
// o nosso ERP."
//
// Até aqui a fila de liberação só oferecia "Liberar mesmo assim", que é o
// caminho de EXCEÇÃO do dono — liberar confiando no cliente, sem ter recebido.
// Como o caminho normal não existia, a exceção virou rotina: todo pedido saía
// pelo botão vermelho, e o log perdeu a capacidade de distinguir "liberado
// porque o dinheiro entrou" de "liberado na confiança".
//
// Aqui é o caminho normal. O financeiro informa o que ENTROU — valor, data, como
// e em qual conta — e quem libera é o dinheiro: `registrarPagamento` grava no
// ledger, joga no caixa e, se o recebido cobre a entrada acordada na venda,
// dispara a produção sozinho (`liberaComORecebimento` em domain/pagamento).
//
// ⚠️ O CAMPO NASCE VAZIO, de propósito. Preencher com o valor combinado
// transformaria a conferência num clique de confirmação, e o caixa passaria a
// acreditar em dinheiro que ninguém viu cair. O financeiro digita olhando o
// comprovante — a mesma regra que já está escrita em `conferirEntrada`.

import { useEffect, useId, useState } from 'react'
import { registrarPagamento } from '@/app/painel/pedidos/actions'
import { Btn, Input, Label, Select, cls } from '@/components/ui'
import { FORMAS } from '@/domain/forma-pagamento'

export interface ContaBancaria {
  id: string
  nome: string
}

export function RegistrarRecebimento({
  pedidoId,
  documento,
  cliente,
  total,
  pago,
  entradaCombinada,
  contas,
  variante = 'principal',
}: {
  pedidoId: string
  /** "ORC 10076/26" — o que a pessoa vê na fila. */
  documento: string
  cliente: string
  total: number
  pago: number
  /** Entrada acordada na venda. `null` quando a venda não registrou condição. */
  entradaCombinada: number | null
  contas: ContaBancaria[]
  /** `discreta` na tabela de contas a receber, onde a linha já é densa. */
  variante?: 'principal' | 'discreta'
}) {
  const [aberto, setAberto] = useState(false)
  const [valor, setValor] = useState('')
  const tituloId = useId()

  useEffect(() => {
    if (!aberto) return
    const aoTeclar = (e: KeyboardEvent) => e.key === 'Escape' && setAberto(false)
    document.addEventListener('keydown', aoTeclar)
    const anterior = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', aoTeclar)
      document.body.style.overflow = anterior
    }
  }, [aberto])

  const saldo = Math.max(0, Math.round((total - pago) * 100) / 100)
  const faltaDaEntrada =
    entradaCombinada != null && entradaCombinada > 0
      ? Math.max(0, Math.round((entradaCombinada - pago) * 100) / 100)
      : 0

  const digitado = Number(valor.replace(',', '.'))
  const valorValido = Number.isFinite(digitado) && digitado > 0
  const passaDoSaldo = valorValido && total > 0 && digitado > saldo + 0.005
  // O que este valor VAI causar, dito antes de clicar. Liberar manda cortar
  // bobina: é irreversível, e ninguém deve descobrir depois.
  const vaiLiberar =
    valorValido &&
    !passaDoSaldo &&
    (pago + digitado + 0.005 >= total || (entradaCombinada != null && entradaCombinada > 0 && pago + digitado + 0.005 >= entradaCombinada))

  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        className={cls(
          'rounded-lg px-3 py-1.5 text-xs font-bold transition',
          variante === 'principal'
            ? 'bg-verde text-white shadow-sm hover:bg-verde-escuro'
            : 'border border-verde/40 bg-white text-verde-escuro hover:bg-verde-claro',
        )}
      >
        Confirmar recebimento
      </button>

      {aberto && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-grafite-950/55 p-4 text-left sm:items-center sm:p-6"
          onClick={() => setAberto(false)}
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={tituloId}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[92svh] w-full max-w-md flex-col overflow-hidden rounded-xl bg-white shadow-[0_10px_24px_-6px_rgba(26,94,46,0.55)]"
          >
            <div className="border-b border-gray-200/80 px-5 py-4">
              <h3 id={tituloId} className="text-base font-bold tracking-tight text-grafite">
                Confirmar recebimento
              </h3>
              <div className="mt-1 h-0.5 w-7 rounded-full bg-verde" />
              <p className="mt-2 text-sm leading-relaxed text-gray-600">
                {documento} · {cliente}
              </p>
            </div>

            <form action={registrarPagamento} className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              <input type="hidden" name="pedido_id" value={pedidoId} />

              {/* O acordo da venda ao lado do saldo: é a régua que decide se
                  este recebimento libera a produção ou não. */}
              <dl className="mb-4 grid grid-cols-3 gap-3 rounded-lg border border-gray-200 bg-gray-50/70 px-3 py-2.5 text-center">
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-wide text-gray-500">Total</dt>
                  <dd className="mt-0.5 text-sm font-bold tnum text-grafite">{reais(total)}</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-wide text-gray-500">Já pago</dt>
                  <dd className="mt-0.5 text-sm font-bold tnum text-verde-escuro">{reais(pago)}</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-wide text-gray-500">Saldo</dt>
                  <dd className={cls('mt-0.5 text-sm font-bold tnum', saldo > 0 ? 'text-red-700' : 'text-gray-400')}>
                    {saldo > 0 ? reais(saldo) : '—'}
                  </dd>
                </div>
              </dl>

              {faltaDaEntrada > 0 ? (
                <p className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  Entrada acordada na venda: <strong>{reais(entradaCombinada ?? 0)}</strong> — faltam{' '}
                  <strong>{reais(faltaDaEntrada)}</strong> para liberar a produção.
                </p>
              ) : entradaCombinada != null && entradaCombinada > 0 ? (
                <p className="mb-4 rounded-lg border border-verde/40 bg-verde-claro px-3 py-2 text-sm font-semibold text-verde-escuro">
                  Entrada acordada de {reais(entradaCombinada)} já recebida.
                </p>
              ) : (
                <p className="mb-4 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-600">
                  Esta venda não registrou entrada acordada — o recebimento entra no caixa, mas a liberação
                  continua sendo decisão de quem tem a permissão.
                </p>
              )}

              <label className="block">
                <Label>Valor recebido (R$)</Label>
                <Input
                  name="valor"
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  step="0.01"
                  value={valor}
                  onChange={(e) => setValor(e.target.value)}
                  placeholder="0,00"
                  autoFocus
                  required
                  aria-invalid={passaDoSaldo || undefined}
                  className={passaDoSaldo ? 'border-red-400 focus:border-red-500 focus:ring-red-400' : undefined}
                />
                {passaDoSaldo && (
                  <span className="mt-1 block text-[11px] font-semibold text-red-700">
                    Passa do saldo ({reais(saldo)}). Confira o valor no comprovante.
                  </span>
                )}
              </label>

              <div className="mt-3 grid grid-cols-2 gap-3">
                <label className="block">
                  <Label>Data</Label>
                  <Input name="data" type="date" defaultValue={hojeSP()} />
                </label>
                <label className="block">
                  <Label>Tipo</Label>
                  <Select name="tipo" defaultValue={faltaDaEntrada > 0 ? 'ENTRADA' : 'PARCELA'}>
                    <option value="ENTRADA">Entrada</option>
                    <option value="PARCELA">Parcela</option>
                  </Select>
                </label>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-3">
                <label className="block">
                  <Label>Como entrou</Label>
                  <Select name="forma" defaultValue="">
                    <option value="">—</option>
                    {FORMAS.map((f) => (
                      <option key={f.valor} value={f.valor}>
                        {f.rotulo}
                      </option>
                    ))}
                  </Select>
                </label>
                <label className="block">
                  <Label>Conta</Label>
                  <Select name="conta_bancaria_id" defaultValue="">
                    <option value="">Conta padrão</option>
                    {contas.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome}
                      </option>
                    ))}
                  </Select>
                </label>
              </div>

              <label className="mt-3 block">
                <Label>Observação (opcional)</Label>
                <Input name="observacoes" placeholder="Nº do comprovante, quem pagou…" />
              </label>

              {/* O AVISO DO QUE VAI ACONTECER. Liberar manda cortar bobina e não
                  tem volta — quem clica tem que saber antes, não depois. */}
              {vaiLiberar && (
                <p className="mt-4 rounded-lg border border-verde/50 bg-verde-claro px-3 py-2 text-sm font-semibold text-verde-escuro">
                  Com este valor a venda vira <strong>PEDIDO</strong> e entra na fila do PCP.
                </p>
              )}

              <div className="mt-5 flex items-center justify-end gap-2 border-t border-gray-200/80 pt-4">
                <Btn type="button" variante="fantasma" onClick={() => setAberto(false)}>
                  Cancelar
                </Btn>
                <Btn type="submit" disabled={!valorValido || passaDoSaldo}>
                  {vaiLiberar ? 'Confirmar e liberar' : 'Confirmar recebimento'}
                </Btn>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  )
}

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const reais = (n: number) => BRL.format(Number.isFinite(n) ? n : 0)

/** Hoje no fuso da fábrica — `new Date()` no client pega o fuso do computador. */
function hojeSP(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}
