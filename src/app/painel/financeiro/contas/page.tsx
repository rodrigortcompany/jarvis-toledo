// Financeiro → Tesouraria (contas + saldo consolidado). Destino das baixas de AP.

import Link from 'next/link'
import { db, fmtNum } from '@/lib/data'
import { Badge, Btn, Card, Input, Kpi, Label, PageHeader, Select, Tabela, Td, Th, Vazio } from '@/components/ui'
import { guardFinanceiro } from '@/app/painel/financeiro/shared'
import { diaSP } from '@/app/painel/estoque/apoio'
import { saldoConta, saldoConsolidado, type MovimentoCaixa } from '@/domain/tesouraria'
import { criarConta, toggleConta } from './actions'

const reais = (v: number) => `R$ ${fmtNum(v, 2)}`
const ROTULO_TIPO: Record<string, string> = { CORRENTE: 'Corrente', POUPANCA: 'Poupança', CAIXA: 'Caixa' }

interface ContaRow {
  id: string
  nome: string
  banco: string | null
  tipo: string
  saldo_inicial: number | string
  ativo: boolean
}

export default async function TesourariaPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string; ok?: string }>
}) {
  await guardFinanceiro()
  const sp = await searchParams

  const [contasRes, movRes] = await Promise.all([
    db().from('toledo_fin_contas_bancarias').select('id, nome, banco, tipo, saldo_inicial, ativo').order('ativo', { ascending: false }).order('nome'),
    db().from('toledo_fin_movimentos_caixa').select('conta_bancaria_id, tipo, valor'),
  ])
  const contas = (contasRes.data ?? []) as unknown as ContaRow[]
  const movs = (movRes.data ?? []) as unknown as { conta_bancaria_id: string; tipo: 'ENTRADA' | 'SAIDA'; valor: number }[]

  const movPorConta = new Map<string, MovimentoCaixa[]>()
  for (const m of movs) {
    const lista = movPorConta.get(m.conta_bancaria_id) ?? []
    lista.push({ tipo: m.tipo, valor: Number(m.valor) })
    movPorConta.set(m.conta_bancaria_id, lista)
  }
  const saldoDe = (c: ContaRow) => saldoConta(Number(c.saldo_inicial), movPorConta.get(c.id) ?? [])
  const consolidado = saldoConsolidado(contas.filter((c) => c.ativo).map(saldoDe))
  const ativas = contas.filter((c) => c.ativo).length

  return (
    <div>
      <PageHeader titulo="Tesouraria" sub="Contas bancárias e caixa — o saldo real da empresa" />

      {sp.erro && <Card className="mb-4 border-red-300 bg-red-50 p-3 text-sm text-red-800">{sp.erro}</Card>}
      {sp.ok && <Card className="mb-4 border-verde/40 bg-verde-claro p-3 text-sm text-verde-escuro">{sp.ok}</Card>}

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Kpi titulo="Saldo consolidado" valor={reais(consolidado)} sub="contas ativas" v={consolidado >= 0 ? 'verde' : 'vermelho'} />
        <Kpi titulo="Contas" valor={String(ativas)} sub="ativas" />
      </div>

      <Card className="mb-6 p-4">
        {/* 🔴 SEM NENHUMA CONTA, O FORMULÁRIO ABRE SOZINHO.
            Fechado por padrão, a tela vazia mostrava só um "＋ Nova conta"
            colapsado sobre uma tabela sem linhas — e parecia que o sistema não
            tinha cadastro de banco. O Rodrigo pediu "precisamos conseguir
            cadastrar bancos" com a tela pronta e funcionando (13/08/2026).
            Esconder a única ação possível de uma tela vazia é esconder a tela. */}
        <details open={contas.length === 0}>
          <summary className="cursor-pointer select-none font-bold text-grafite">＋ Nova conta</summary>
          <form action={criarConta} className="mt-4 grid gap-3 border-t border-gray-100 pt-4 sm:grid-cols-2">
            <div>
              <Label>Nome *</Label>
              <Input name="nome" placeholder="Ex.: Sicoob — Conta principal" required />
            </div>
            <div>
              <Label>Banco</Label>
              <Input name="banco" placeholder="Sicoob" />
            </div>
            <div>
              <Label>Tipo</Label>
              <Select name="tipo" defaultValue="CORRENTE">
                <option value="CORRENTE">Corrente</option>
                <option value="POUPANCA">Poupança</option>
                <option value="CAIXA">Caixa (dinheiro)</option>
              </Select>
            </div>
            <div>
              <Label>Saldo inicial (R$)</Label>
              <Input name="saldo_inicial" inputMode="decimal" placeholder="0,00" />
            </div>
            <div>
              <Label>Data do saldo inicial</Label>
              <Input type="date" name="data_saldo_inicial" defaultValue={diaSP()} />
            </div>
            <div className="flex items-end justify-end sm:col-span-2">
              <Btn type="submit">Cadastrar conta</Btn>
            </div>
          </form>
        </details>
      </Card>

      {contas.length === 0 ? (
        <Card>
          <Vazio msg="Nenhuma conta ainda. Cadastre suas contas bancárias e o caixa com o saldo inicial de hoje — as baixas do Contas a Pagar passam a debitar aqui." />
        </Card>
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Conta</Th>
              <Th>Banco</Th>
              <Th>Tipo</Th>
              <Th className="text-right">Saldo atual</Th>
              <Th className="text-right">Ação</Th>
            </tr>
          </thead>
          <tbody>
            {contas.length === 0 && (
              <tr>
                <Td className="text-center text-sm text-gray-400" colSpan={5}>
                  Nenhuma conta cadastrada ainda. Cadastre a primeira acima — sem ela, o financeiro não consegue
                  registrar em qual banco o PIX ou a transferência caiu.
                </Td>
              </tr>
            )}
            {contas.map((c) => {
              const saldo = saldoDe(c)
              return (
                <tr key={c.id} className={c.ativo ? '' : 'opacity-60'}>
                  <Td className="font-medium text-grafite">{c.nome}</Td>
                  <Td className="text-gray-600">{c.banco ?? '—'}</Td>
                  <Td>
                    <Badge v="cinza">{ROTULO_TIPO[c.tipo] ?? c.tipo}</Badge>
                  </Td>
                  <Td className={`tnum text-right font-semibold ${saldo >= 0 ? 'text-grafite' : 'text-red-700'}`}>{reais(saldo)}</Td>
                  <Td className="text-right">
                    <div className="flex items-center justify-end gap-2">
                      <Link
                        href={`/painel/financeiro/contas/${c.id}`}
                        className="inline-block rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 transition hover:bg-gray-50"
                      >
                        Extrato
                      </Link>
                      <form action={toggleConta}>
                        <input type="hidden" name="id" value={c.id} />
                        <input type="hidden" name="ativar" value={c.ativo ? '0' : '1'} />
                        <button className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-600 transition hover:bg-gray-50">
                          {c.ativo ? 'Desativar' : 'Reativar'}
                        </button>
                      </form>
                    </div>
                  </Td>
                </tr>
              )
            })}
          </tbody>
        </Tabela>
      )}
    </div>
  )
}
