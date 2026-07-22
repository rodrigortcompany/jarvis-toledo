// Financeiro → Tesouraria → extrato da conta (movimentos + ajuste manual).

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { db, fmtNum } from '@/lib/data'
import { Badge, Btn, Card, Input, Kpi, Label, PageHeader, Select, Tabela, Td, Th, Textarea, Vazio, type BadgeVariante } from '@/components/ui'
import { guardFinanceiro } from '@/app/painel/financeiro/shared'
import { diaSP } from '@/app/painel/estoque/apoio'
import { saldoConta, totaisMovimento, type MovimentoCaixa } from '@/domain/tesouraria'
import { lancarAjuste } from '../actions'

const reais = (v: number) => `R$ ${fmtNum(v, 2)}`
function dataBR(ymd: string | null): string {
  if (!ymd) return '—'
  const [y, m, d] = ymd.split('-')
  return `${d}/${m}/${y}`
}
const ORIGEM: Record<string, { rotulo: string; v: BadgeVariante }> = {
  AP: { rotulo: 'Pagamento', v: 'laranja' },
  AR: { rotulo: 'Recebimento', v: 'verde' },
  AJUSTE: { rotulo: 'Ajuste', v: 'cinza' },
  TRANSFERENCIA: { rotulo: 'Transferência', v: 'azul' },
}

interface Mov {
  id: string
  tipo: 'ENTRADA' | 'SAIDA'
  valor: number
  data: string
  origem_tipo: string
  descricao: string | null
}

export default async function ExtratoContaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ erro?: string; ok?: string }>
}) {
  await guardFinanceiro()
  const { id } = await params
  const sp = await searchParams

  const { data: conta } = await db()
    .from('toledo_fin_contas_bancarias')
    .select('id, nome, banco, tipo, saldo_inicial, data_saldo_inicial')
    .eq('id', id)
    .maybeSingle()
  if (!conta) notFound()

  const { data: movData } = await db()
    .from('toledo_fin_movimentos_caixa')
    .select('id, tipo, valor, data, origem_tipo, descricao')
    .eq('conta_bancaria_id', id)
    .order('data', { ascending: false })
    .order('created_at', { ascending: false })
  const movimentos = (movData ?? []) as unknown as Mov[]

  const movDom: MovimentoCaixa[] = movimentos.map((m) => ({ tipo: m.tipo, valor: Number(m.valor) }))
  const saldo = saldoConta(Number(conta.saldo_inicial), movDom)
  const { entradas, saidas } = totaisMovimento(movDom)

  return (
    <div>
      <PageHeader
        titulo={conta.nome}
        sub={conta.banco ?? 'Conta'}
        acoes={
          <Link href="/painel/financeiro/contas" className="text-sm text-gray-500 underline hover:text-gray-700">
            ← Voltar
          </Link>
        }
      />

      {sp.erro && <Card className="mb-4 border-red-300 bg-red-50 p-3 text-sm text-red-800">{sp.erro}</Card>}
      {sp.ok && <Card className="mb-4 border-verde/40 bg-verde-claro p-3 text-sm text-verde-escuro">{sp.ok}</Card>}

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi titulo="Saldo atual" valor={reais(saldo)} sub="inicial + movimentos" v={saldo >= 0 ? 'verde' : 'vermelho'} />
        <Kpi titulo="Saldo inicial" valor={reais(Number(conta.saldo_inicial))} sub={dataBR(conta.data_saldo_inicial)} />
        <Kpi titulo="Entradas" valor={reais(entradas)} sub="total do razão" v="verde" />
        <Kpi titulo="Saídas" valor={reais(saidas)} sub="total do razão" v="laranja" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card className="p-4">
            <h3 className="mb-3 font-bold text-grafite">Extrato</h3>
            {movimentos.length === 0 ? (
              <Vazio msg="Sem movimentos ainda. As baixas de Contas a Pagar aparecem aqui; use o ajuste ao lado para lançamentos manuais." />
            ) : (
              <Tabela>
                <thead>
                  <tr>
                    <Th>Data</Th>
                    <Th>Origem</Th>
                    <Th>Descrição</Th>
                    <Th className="text-right">Valor</Th>
                  </tr>
                </thead>
                <tbody>
                  {movimentos.map((m) => {
                    const o = ORIGEM[m.origem_tipo] ?? { rotulo: m.origem_tipo, v: 'cinza' as BadgeVariante }
                    const entrada = m.tipo === 'ENTRADA'
                    return (
                      <tr key={m.id}>
                        <Td className="tnum whitespace-nowrap text-gray-600">{dataBR(m.data)}</Td>
                        <Td>
                          <Badge v={o.v}>{o.rotulo}</Badge>
                        </Td>
                        <Td className="text-gray-600">{m.descricao ?? '—'}</Td>
                        <Td className={`tnum text-right font-semibold ${entrada ? 'text-verde-escuro' : 'text-red-700'}`}>
                          {entrada ? '+' : '−'} {reais(Number(m.valor))}
                        </Td>
                      </tr>
                    )
                  })}
                </tbody>
              </Tabela>
            )}
          </Card>
        </div>

        <div>
          <Card className="p-4">
            <h3 className="mb-3 font-bold text-grafite">Ajuste manual</h3>
            <form action={lancarAjuste} className="space-y-2">
              <input type="hidden" name="conta_bancaria_id" value={conta.id} />
              <div>
                <Label>Tipo</Label>
                <Select name="tipo" defaultValue="ENTRADA">
                  <option value="ENTRADA">Entrada (+)</option>
                  <option value="SAIDA">Saída (−)</option>
                </Select>
              </div>
              <div>
                <Label>Valor (R$)</Label>
                <Input name="valor" inputMode="decimal" placeholder="0,00" required />
              </div>
              <div>
                <Label>Data</Label>
                <Input type="date" name="data" defaultValue={diaSP()} />
              </div>
              <div>
                <Label>Descrição</Label>
                <Textarea name="descricao" placeholder="Ex.: aporte do sócio, tarifa bancária" />
              </div>
              <div className="flex justify-end">
                <Btn type="submit">Lançar</Btn>
              </div>
            </form>
          </Card>
        </div>
      </div>
    </div>
  )
}
