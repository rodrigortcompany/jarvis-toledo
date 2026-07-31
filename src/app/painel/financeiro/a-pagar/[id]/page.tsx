// Financeiro → Contas a Pagar → detalhe do título (baixas + registrar baixa).

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { db, fmtNum } from '@/lib/data'
import { Badge, Btn, Card, Input, Label, PageHeader, Select, Tabela, Td, Th, Vazio, type BadgeVariante } from '@/components/ui'
import { BtnSubmit } from '@/components/btn-submit'
import { guardFinanceiro } from '@/app/painel/financeiro/shared'
import { diaSP } from '@/app/painel/estoque/apoio'
import { somaBaixas, saldoAPagar, statusTitulo, estaEmAberto } from '@/domain/conta-pagar'
import { registrarBaixaTitulo, cancelarTitulo, estornarBaixa } from '../actions'

const reais = (v: number) => `R$ ${fmtNum(v, 2)}`
function dataBR(ymd: string | null): string {
  if (!ymd) return '—'
  const [y, m, d] = ymd.split('-')
  return `${d}/${m}/${y}`
}
const BADGE_STATUS: Record<string, BadgeVariante> = { VENCIDO: 'vermelho', ABERTO: 'amarelo', PARCIAL: 'azul', PAGO: 'verde', CANCELADO: 'cinza' }
const ROTULO_STATUS: Record<string, string> = { VENCIDO: 'Vencido', ABERTO: 'Aberto', PARCIAL: 'Parcial', PAGO: 'Pago', CANCELADO: 'Cancelado' }

interface Baixa {
  id: string
  valor: number
  data: string
  forma: string | null
  observacoes: string | null
}

export default async function TituloPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ erro?: string; ok?: string }>
}) {
  await guardFinanceiro()
  const { id } = await params
  const sp = await searchParams
  const hoje = diaSP()

  const { data: t } = await db()
    .from('toledo_fin_titulos_pagar')
    .select('id, descricao, valor, vencimento, competencia, status, origem, observacoes, fornecedor_id, conta_id, centro_custo_id')
    .eq('id', id)
    .maybeSingle()
  if (!t) notFound()

  const [fornR, contaR, centroR, baixasR, contasBanR] = await Promise.all([
    t.fornecedor_id ? db().from('toledo_fin_fornecedores').select('razao_social, nome_fantasia').eq('id', t.fornecedor_id).maybeSingle() : Promise.resolve({ data: null }),
    t.conta_id ? db().from('toledo_fin_plano_contas').select('nome').eq('id', t.conta_id).maybeSingle() : Promise.resolve({ data: null }),
    t.centro_custo_id ? db().from('toledo_fin_centro_custo').select('nome').eq('id', t.centro_custo_id).maybeSingle() : Promise.resolve({ data: null }),
    db().from('toledo_fin_pagamentos').select('id, valor, data, forma, observacoes').eq('titulo_id', id).order('data', { ascending: true }),
    db().from('toledo_fin_contas_bancarias').select('id, nome, banco').eq('ativo', true).order('nome'),
  ])

  const baixas = (baixasR.data ?? []) as unknown as Baixa[]
  const total = Number(t.valor)
  const pago = somaBaixas(baixas.map((b) => ({ valor: Number(b.valor) })))
  const saldo = saldoAPagar(pago, total)
  const st = statusTitulo(t.status, t.vencimento, hoje)
  const contasBancarias = (contasBanR.data ?? []) as unknown as { id: string; nome: string; banco: string | null }[]
  const podeBaixar = estaEmAberto(t.status)
  const forn = fornR.data as { razao_social: string; nome_fantasia: string | null } | null
  const fornNome = forn ? forn.nome_fantasia || forn.razao_social : null
  const contaNome = (contaR.data as { nome: string } | null)?.nome ?? null
  const centroNome = (centroR.data as { nome: string } | null)?.nome ?? null

  return (
    <div>
      <PageHeader
        titulo={t.descricao}
        sub={fornNome ?? 'Título a pagar'}
        acoes={
          <Link href="/painel/financeiro/a-pagar" className="text-sm text-gray-500 underline hover:text-gray-700">
            ← Voltar
          </Link>
        }
      />

      {sp.erro && <Card className="mb-4 border-red-300 bg-red-50 p-3 text-sm text-red-800">{sp.erro}</Card>}
      {sp.ok && <Card className="mb-4 border-verde/40 bg-verde-claro p-3 text-sm text-verde-escuro">{sp.ok}</Card>}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card className="p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <Badge v={BADGE_STATUS[st] ?? 'cinza'}>{ROTULO_STATUS[st] ?? st}</Badge>
              <span className="text-xs text-gray-400">Vence em {dataBR(t.vencimento)}</span>
            </div>
            <div className="grid grid-cols-3 gap-3 text-sm">
              <div>
                <p className="text-xs text-gray-500">Valor</p>
                <p className="text-lg font-bold text-grafite">{reais(total)}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Pago</p>
                <p className="text-lg font-bold text-verde-escuro">{reais(pago)}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Saldo</p>
                <p className="text-lg font-bold text-grafite">{reais(saldo)}</p>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-gray-100 pt-3 text-sm sm:grid-cols-3">
              <div><span className="text-gray-500">Competência:</span> {dataBR(t.competencia)}</div>
              <div><span className="text-gray-500">Origem:</span> {t.origem}</div>
              <div><span className="text-gray-500">Conta:</span> {contaNome ?? '—'}</div>
              <div><span className="text-gray-500">Centro:</span> {centroNome ?? '—'}</div>
            </div>
            {t.observacoes && <p className="mt-3 border-t border-gray-100 pt-3 text-sm text-gray-600">{t.observacoes}</p>}
          </Card>

          <Card className="p-4">
            <h3 className="mb-3 font-bold text-grafite">Baixas</h3>
            {baixas.length === 0 ? (
              <Vazio msg="Nenhuma baixa registrada ainda." />
            ) : (
              <Tabela>
                <thead>
                  <tr>
                    <Th>Data</Th>
                    <Th>Forma</Th>
                    <Th>Observação</Th>
                    <Th className="text-right">Valor</Th>
                    <Th></Th>
                  </tr>
                </thead>
                <tbody>
                  {baixas.map((b) => (
                    <tr key={b.id}>
                      <Td className="tnum whitespace-nowrap text-gray-600">{dataBR(b.data)}</Td>
                      <Td className="text-gray-600">{b.forma ?? '—'}</Td>
                      <Td className="text-gray-500">{b.observacoes ?? '—'}</Td>
                      <Td className="tnum text-right font-semibold text-grafite">{reais(Number(b.valor))}</Td>
                      <Td className="text-right">
                        <form action={estornarBaixa}>
                          <input type="hidden" name="baixa_id" value={b.id} />
                          <input type="hidden" name="titulo_id" value={t.id} />
                          <button className="text-xs text-gray-400 underline hover:text-red-700">estornar</button>
                        </form>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Tabela>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          {podeBaixar ? (
            <Card className="p-4">
              <h3 className="mb-3 font-bold text-grafite">Registrar baixa</h3>
              <form action={registrarBaixaTitulo} className="space-y-2">
                <input type="hidden" name="titulo_id" value={t.id} />
                <div>
                  <Label>Valor (R$)</Label>
                  <Input name="valor" defaultValue={saldo > 0 ? saldo.toFixed(2).replace('.', ',') : ''} inputMode="decimal" required />
                </div>
                <div>
                  <Label>Data do pagamento</Label>
                  <Input type="date" name="data" defaultValue={hoje} />
                </div>
                <div>
                  <Label>Conta / caixa</Label>
                  <Select name="conta_bancaria_id" defaultValue={contasBancarias[0]?.id ?? ''}>
                    {contasBancarias.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome}
                        {c.banco ? ` · ${c.banco}` : ''}
                      </option>
                    ))}
                    <option value="">— não movimentar caixa —</option>
                  </Select>
                  {contasBancarias.length === 0 && (
                    <p className="mt-1 text-xs text-gray-400">Cadastre contas na Tesouraria para o pagamento debitar o caixa.</p>
                  )}
                </div>
                <div>
                  <Label>Forma</Label>
                  <Select name="forma" defaultValue="">
                    <option value="">—</option>
                    <option value="PIX">PIX</option>
                    <option value="BOLETO">Boleto</option>
                    <option value="TRANSFERENCIA">Transferência</option>
                    <option value="DINHEIRO">Dinheiro</option>
                    <option value="CHEQUE">Cheque</option>
                  </Select>
                </div>
                <div className="flex justify-end pt-1">
                  {/* BtnSubmit trava no pending: a validação de saldo é
                      ler-depois-inserir, então dois cliques seguidos passavam
                      os dois e o fornecedor saía pago em dobro — duas saídas
                      de caixa reais. */}
                  <BtnSubmit pendingText="Registrando…">Registrar baixa</BtnSubmit>
                </div>
              </form>
            </Card>
          ) : (
            <Card className="p-4 text-sm text-gray-500">
              Título {(ROTULO_STATUS[st] ?? st).toLowerCase()} — sem saldo a baixar.
            </Card>
          )}

          {t.status !== 'CANCELADO' && t.status !== 'PAGO' && baixas.length === 0 && (
            <Card className="p-4">
              <form action={cancelarTitulo}>
                <input type="hidden" name="titulo_id" value={t.id} />
                <Btn type="submit" variante="perigo" className="w-full">Cancelar título</Btn>
              </form>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
