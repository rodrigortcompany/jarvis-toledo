// Financeiro → Contas a Pagar (lista + agenda + lançamento). O maior buraco do
// financeiro atual: o lado que SAI. Status exibido e agenda derivam do domínio.

import Link from 'next/link'
import { db, fmtNum } from '@/lib/data'
import { Badge, Btn, Card, Input, Kpi, Label, PageHeader, Select, Tabela, Td, Textarea, Th, Vazio, type BadgeVariante } from '@/components/ui'
import { guardFinanceiro } from '@/app/painel/financeiro/shared'
import { diaSP } from '@/app/painel/estoque/apoio'
import { rotuloGrupo, type GrupoConta } from '@/domain/plano-contas'
import {
  saldoAPagar,
  statusTitulo,
  totalEmAberto,
  resumoAgenda,
  type StatusTituloArmazenado,
  type TituloResumo,
} from '@/domain/conta-pagar'
import { criarTitulo } from './actions'

interface TituloRow {
  id: string
  descricao: string
  valor: number | string
  vencimento: string
  competencia: string | null
  status: StatusTituloArmazenado
  origem: string
  fornecedor_id: string | null
  conta_id: string | null
  centro_custo_id: string | null
}

const BADGE_STATUS: Record<string, BadgeVariante> = {
  VENCIDO: 'vermelho',
  ABERTO: 'amarelo',
  PARCIAL: 'azul',
  PAGO: 'verde',
  CANCELADO: 'cinza',
}
const ROTULO_STATUS: Record<string, string> = {
  VENCIDO: 'Vencido',
  ABERTO: 'Aberto',
  PARCIAL: 'Parcial',
  PAGO: 'Pago',
  CANCELADO: 'Cancelado',
}
const reais = (v: number) => `R$ ${fmtNum(v, 2)}`
function dataBR(ymd: string | null): string {
  if (!ymd) return '—'
  const [y, m, d] = ymd.split('-')
  return `${d}/${m}/${y}`
}

export default async function ContasAPagarPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string; ok?: string }>
}) {
  await guardFinanceiro()
  const sp = await searchParams
  const hoje = diaSP()

  const [titulosRes, fornRes, contasRes, centrosRes] = await Promise.all([
    db()
      .from('toledo_fin_titulos_pagar')
      .select('id, descricao, valor, vencimento, competencia, status, origem, fornecedor_id, conta_id, centro_custo_id')
      .order('vencimento', { ascending: true })
      .limit(1000),
    db().from('toledo_fin_fornecedores').select('id, razao_social, nome_fantasia').eq('ativo', true).order('razao_social'),
    db().from('toledo_fin_plano_contas').select('id, nome, grupo, tipo, ativo').order('ordem'),
    db().from('toledo_fin_centro_custo').select('id, nome, ativo').order('nome'),
  ])
  const titulos = (titulosRes.data ?? []) as unknown as TituloRow[]
  const fornecedores = (fornRes.data ?? []) as unknown as { id: string; razao_social: string; nome_fantasia: string | null }[]
  const contas = (contasRes.data ?? []) as unknown as { id: string; nome: string; grupo: GrupoConta; tipo: string; ativo: boolean }[]
  const centros = (centrosRes.data ?? []) as unknown as { id: string; nome: string; ativo: boolean }[]

  // Baixas por título → saldo/status.
  const ids = titulos.map((t) => t.id)
  const { data: baixasData } = ids.length
    ? await db().from('toledo_fin_pagamentos').select('titulo_id, valor').in('titulo_id', ids)
    : { data: [] as { titulo_id: string; valor: number }[] }
  const pagoPorTitulo = new Map<string, number>()
  for (const b of (baixasData ?? []) as { titulo_id: string; valor: number }[]) {
    pagoPorTitulo.set(b.titulo_id, (pagoPorTitulo.get(b.titulo_id) ?? 0) + Number(b.valor))
  }
  const fornMap = new Map(fornecedores.map((f) => [f.id, f.nome_fantasia || f.razao_social]))
  const contaMap = new Map(contas.map((c) => [c.id, c.nome]))
  const centroMap = new Map(centros.map((c) => [c.id, c.nome]))

  const resumoLista: TituloResumo[] = titulos.map((t) => ({
    vencimento: t.vencimento,
    saldo: saldoAPagar(pagoPorTitulo.get(t.id) ?? 0, Number(t.valor)),
    armazenado: t.status,
  }))
  const totalAberto = totalEmAberto(resumoLista)
  const agenda = resumoAgenda(resumoLista, hoje)
  const emAberto = resumoLista.filter((t) => t.armazenado === 'ABERTO' || t.armazenado === 'PARCIAL').length

  const contasLancaveis = contas.filter((c) => c.ativo && c.tipo === 'ANALITICA')
  const centrosAtivos = centros.filter((c) => c.ativo)

  return (
    <div>
      <PageHeader titulo="Contas a pagar" sub="O que a fábrica deve — fornecedores, boletos, despesas e impostos" />

      {sp.erro && <Card className="mb-4 border-red-300 bg-red-50 p-3 text-sm text-red-800">{sp.erro}</Card>}
      {sp.ok && <Card className="mb-4 border-verde/40 bg-verde-claro p-3 text-sm text-verde-escuro">{sp.ok}</Card>}

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi titulo="A pagar em aberto" valor={reais(totalAberto)} sub={`${emAberto} título${emAberto === 1 ? '' : 's'}`} v="laranja" />
        <Kpi titulo="Vencido" valor={reais(agenda.VENCIDO.valor)} sub={`${agenda.VENCIDO.n} atrasado${agenda.VENCIDO.n === 1 ? '' : 's'}`} v={agenda.VENCIDO.valor > 0 ? 'vermelho' : 'cinza'} />
        <Kpi titulo="Vence em 7 dias" valor={reais(agenda.HOJE.valor + agenda.ATE_7D.valor)} sub="a programar" v="amarelo" />
        <Kpi titulo="Próximos 30 dias" valor={reais(agenda.ATE_30D.valor)} sub="depois da semana" v="cinza" />
      </div>

      <Card className="mb-6 p-4">
        <details>
          <summary className="cursor-pointer select-none font-bold text-grafite">＋ Lançar título a pagar</summary>
          <form action={criarTitulo} className="mt-4 grid gap-3 border-t border-gray-100 pt-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label>Descrição *</Label>
              <Input name="descricao" placeholder="Ex.: Bobina de aço galvalume — NF 12345" required />
            </div>
            <div>
              <Label>Fornecedor</Label>
              <Select name="fornecedor_id" defaultValue="">
                <option value="">— sem fornecedor —</option>
                {fornecedores.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.nome_fantasia || f.razao_social}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Origem</Label>
              <Select name="origem" defaultValue="DESPESA">
                <option value="NF">Nota fiscal</option>
                <option value="BOLETO">Boleto</option>
                <option value="DESPESA">Despesa</option>
                <option value="IMPOSTO">Imposto/guia</option>
                <option value="COMISSAO">Comissão</option>
                <option value="OUTRO">Outro</option>
              </Select>
            </div>
            <div>
              <Label>Conta (plano de contas)</Label>
              <Select name="conta_id" defaultValue="">
                <option value="">— sem classificação —</option>
                {contasLancaveis.map((c) => (
                  <option key={c.id} value={c.id}>
                    {rotuloGrupo(c.grupo)} › {c.nome}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Centro de custo</Label>
              <Select name="centro_custo_id" defaultValue="">
                <option value="">— sem centro —</option>
                {centrosAtivos.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Vencimento *</Label>
              <Input type="date" name="vencimento" required />
            </div>
            <div>
              <Label>Competência (opcional)</Label>
              <Input type="date" name="competencia" />
            </div>
            <div>
              <Label>Valor (R$) *</Label>
              <Input name="valor" inputMode="decimal" placeholder="0,00" required />
            </div>
            <div className="sm:col-span-2">
              <Label>Observações</Label>
              <Textarea name="observacoes" />
            </div>
            <div className="sm:col-span-2 flex justify-end">
              <Btn type="submit">Lançar título</Btn>
            </div>
          </form>
        </details>
      </Card>

      {titulos.length === 0 ? (
        <Card>
          <Vazio msg="Nenhum título a pagar. Lance a primeira conta acima (bobina de aço, energia, boleto de fornecedor) para montar a agenda de pagamentos." />
        </Card>
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Vencimento</Th>
              <Th>Título</Th>
              <Th>Classificação</Th>
              <Th className="text-right">Valor</Th>
              <Th className="text-right">Saldo</Th>
              <Th>Status</Th>
              <Th className="text-right">Ação</Th>
            </tr>
          </thead>
          <tbody>
            {titulos.map((t) => {
              const pago = pagoPorTitulo.get(t.id) ?? 0
              const saldo = saldoAPagar(pago, Number(t.valor))
              const st = statusTitulo(t.status, t.vencimento, hoje)
              return (
                <tr key={t.id} className={t.status === 'CANCELADO' ? 'opacity-50' : ''}>
                  <Td className="tnum whitespace-nowrap text-gray-600">{dataBR(t.vencimento)}</Td>
                  <Td className="font-medium text-grafite">
                    <div>{t.descricao}</div>
                    {t.fornecedor_id && fornMap.get(t.fornecedor_id) && (
                      <div className="text-xs text-gray-400">{fornMap.get(t.fornecedor_id)}</div>
                    )}
                  </Td>
                  <Td className="text-xs text-gray-500">
                    {t.conta_id && contaMap.get(t.conta_id) ? contaMap.get(t.conta_id) : '—'}
                    {t.centro_custo_id && centroMap.get(t.centro_custo_id) ? ` · ${centroMap.get(t.centro_custo_id)}` : ''}
                  </Td>
                  <Td className="tnum text-right text-gray-700">{reais(Number(t.valor))}</Td>
                  <Td className="tnum text-right font-semibold text-grafite">{reais(saldo)}</Td>
                  <Td>
                    <Badge v={BADGE_STATUS[st] ?? 'cinza'}>{ROTULO_STATUS[st] ?? st}</Badge>
                  </Td>
                  <Td className="text-right">
                    <Link
                      href={`/painel/financeiro/a-pagar/${t.id}`}
                      className="inline-block rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 transition hover:bg-gray-50"
                    >
                      Abrir
                    </Link>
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
