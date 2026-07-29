// Relatórios — dashboard essencial da Fase 1 (PLANO 3.7): cards HOJE / 7 DIAS /
// MÊS (m² finalizados + pedidos), produção por tipo de telha e por máquina no
// período, e placeholder "No galpão" (Fase 3). m² é a moeda universal.
// Exportação Excel/PDF: fase futura — registrada em IDEIAS_FUTURAS.md.

import { redirect } from 'next/navigation'
import { db, exigirTelaDaRota, fmtData, fmtNum } from '@/lib/data'
import { Badge, Btn, Card, Input, Kpi, Label, PageHeader, Tabela, Td, Th, Vazio } from '@/components/ui'
import {
  dataURLValida,
  desde,
  diaSP,
  fimDiaSPISO,
  inicioDiaSPISO,
  inicioMesSP,
  maisAntigaISO,
  porMaquina,
  porTipo,
  resumo,
  type OpFinalizada,
  type ResumoCard,
} from '@/app/painel/relatorios/apoio'

const SELECT_OP =
  'id, pedido_id, finalizado_ts, maquina:toledo_maquinas(nome), toledo_op_itens(item:toledo_itens_pedido(area_m2, produto:toledo_produtos(tipo), toledo_medidas(quantidade)))'

interface RawOP {
  id: string
  pedido_id: string
  finalizado_ts: string
  maquina: { nome: string } | null
  toledo_op_itens: {
    item: {
      area_m2: number
      produto: { tipo: string } | null
      toledo_medidas: { quantidade: number }[]
    } | null
  }[]
}

function mapearOPs(rows: RawOP[]): OpFinalizada[] {
  return rows.map((r) => ({
    pedido_id: r.pedido_id,
    finalizado_ts: r.finalizado_ts,
    maquina_nome: r.maquina?.nome ?? null,
    itens: (r.toledo_op_itens ?? []).flatMap((oi) =>
      oi.item
        ? [
            {
              area_m2: Number(oi.item.area_m2) || 0,
              tipo: oi.item.produto?.tipo ?? 'OUTRO',
              telhas: (oi.item.toledo_medidas ?? []).reduce((s, m) => s + (Number(m.quantidade) || 0), 0),
            },
          ]
        : [],
    ),
  }))
}

function subCard(r: ResumoCard): string {
  return `${r.pedidos} ${r.pedidos === 1 ? 'pedido' : 'pedidos'} · ${r.telhas} telhas`
}

export default async function RelatoriosPage({
  searchParams,
}: {
  searchParams: Promise<{ de?: string; ate?: string }>
}) {
  // try/catch obrigatório: sem ele o AcessoNegado sobe como erro e a pessoa vê
  // uma PÁGINA EM BRANCO em vez de "sem acesso" (achado testando com a vendedora).
  try {
    await exigirTelaDaRota('pcp', 'financeiro')
  } catch {
    redirect('/sem-acesso')
  }
  const sp = await searchParams
  const de = dataURLValida(sp.de, inicioMesSP())
  const ate = dataURLValida(sp.ate, diaSP())

  // Janela dos cards fixos (hoje / 7 dias / mês) — uma busca só, do início mais antigo.
  const baseCardsISO = maisAntigaISO(inicioDiaSPISO(diaSP(-6)), inicioDiaSPISO(inicioMesSP()))

  const [rCards, rPeriodo] = await Promise.all([
    db().from('toledo_ordens_producao').select(SELECT_OP).eq('status', 'FINALIZADO').gte('finalizado_ts', baseCardsISO),
    db()
      .from('toledo_ordens_producao')
      .select(SELECT_OP)
      .eq('status', 'FINALIZADO')
      .gte('finalizado_ts', inicioDiaSPISO(de))
      .lte('finalizado_ts', fimDiaSPISO(ate)),
  ])
  if (rCards.error) throw new Error(`Erro ao carregar produção recente: ${rCards.error.message}`)
  if (rPeriodo.error) throw new Error(`Erro ao carregar produção do período: ${rPeriodo.error.message}`)

  const opsCards = mapearOPs((rCards.data ?? []) as unknown as RawOP[])
  const opsPeriodo = mapearOPs((rPeriodo.data ?? []) as unknown as RawOP[])

  const hoje = resumo(desde(opsCards, inicioDiaSPISO(diaSP())))
  const dias7 = resumo(desde(opsCards, inicioDiaSPISO(diaSP(-6))))
  const mes = resumo(desde(opsCards, inicioDiaSPISO(inicioMesSP())))

  const totalPeriodo = resumo(opsPeriodo)
  const linhasTipo = porTipo(opsPeriodo)
  const linhasMaquina = porMaquina(opsPeriodo)

  return (
    <div>
      <PageHeader titulo="Relatórios" sub="Produção finalizada — m² e pedidos (dashboard essencial da Fase 1)" />

      {/* ── Cards fixos ── */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
        <Kpi titulo="Hoje" valor={`${fmtNum(hoje.m2)} m²`} sub={subCard(hoje)} v="verde" />
        <Kpi titulo="Últimos 7 dias" valor={`${fmtNum(dias7.m2)} m²`} sub={subCard(dias7)} v="azul" />
        <Kpi titulo="Mês atual" valor={`${fmtNum(mes.m2)} m²`} sub={subCard(mes)} v="roxo" />
      </div>

      {/* ── Filtro de período ── */}
      <Card className="p-5 mb-6">
        <div className="flex items-end justify-between gap-4 flex-wrap">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wide text-gray-500">Período das tabelas</h2>
            <p className="text-xs text-gray-500 mt-0.5">
              {fmtData(`${de}T12:00:00-03:00`)} a {fmtData(`${ate}T12:00:00-03:00`)} ·{' '}
              {`${fmtNum(totalPeriodo.m2)} m² · ${totalPeriodo.pedidos} pedidos · ${totalPeriodo.telhas} telhas`}
            </p>
          </div>
          <form method="get" action="/painel/relatorios" className="flex items-end gap-2">
            <label className="block">
              <Label>De</Label>
              <Input type="date" name="de" defaultValue={de} />
            </label>
            <label className="block">
              <Label>Até</Label>
              <Input type="date" name="ate" defaultValue={ate} />
            </label>
            <Btn variante="fantasma">Filtrar</Btn>
          </form>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        {/* ── Por tipo de telha ── */}
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wide text-gray-500 mb-2">Por tipo de telha</h2>
          {linhasTipo.length === 0 ? (
            <Card>
              <Vazio msg="Nenhuma OP finalizada no período." />
            </Card>
          ) : (
            <Tabela>
              <thead>
                <tr>
                  <Th>Tipo</Th>
                  <Th className="text-right">Pedidos</Th>
                  <Th className="text-right">Telhas</Th>
                  <Th className="text-right">m²</Th>
                  <Th className="text-right">% m²</Th>
                </tr>
              </thead>
              <tbody>
                {linhasTipo.map((l) => (
                  <tr key={l.tipo}>
                    <Td className="font-medium">{l.label}</Td>
                    <Td className="text-right">{l.pedidos}</Td>
                    <Td className="text-right">{l.telhas}</Td>
                    <Td className="text-right font-semibold">{fmtNum(l.m2)}</Td>
                    <Td className="text-right text-gray-500">
                      {totalPeriodo.m2 > 0 ? `${fmtNum((l.m2 / totalPeriodo.m2) * 100, 0)}%` : '—'}
                    </Td>
                  </tr>
                ))}
                <tr>
                  <Td className="font-bold">TOTAL</Td>
                  <Td className="text-right font-bold">{totalPeriodo.pedidos}</Td>
                  <Td className="text-right font-bold">{totalPeriodo.telhas}</Td>
                  <Td className="text-right font-bold">{fmtNum(totalPeriodo.m2)}</Td>
                  <Td />
                </tr>
              </tbody>
            </Tabela>
          )}
        </div>

        {/* ── Por máquina ── */}
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wide text-gray-500 mb-2">Produção por máquina</h2>
          {linhasMaquina.length === 0 ? (
            <Card>
              <Vazio msg="Nenhuma OP finalizada no período." />
            </Card>
          ) : (
            <Tabela>
              <thead>
                <tr>
                  <Th>Máquina</Th>
                  <Th className="text-right">OPs</Th>
                  <Th className="text-right">Pedidos</Th>
                  <Th className="text-right">m²</Th>
                </tr>
              </thead>
              <tbody>
                {linhasMaquina.map((l) => (
                  <tr key={l.maquina}>
                    <Td className="font-medium">{l.maquina}</Td>
                    <Td className="text-right">{l.ops}</Td>
                    <Td className="text-right">{l.pedidos}</Td>
                    <Td className="text-right font-semibold">{fmtNum(l.m2)}</Td>
                  </tr>
                ))}
              </tbody>
            </Tabela>
          )}
        </div>
      </div>

      {/* ── No galpão (F3) ── */}
      <Card className="p-5 mb-4">
        <div className="flex items-center gap-2 mb-1">
          <h2 className="text-sm font-bold uppercase tracking-wide text-gray-500">No galpão</h2>
          <Badge v="cinza">FASE 3</Badge>
        </div>
        <p className="text-sm text-gray-500">
          Produzido, ainda não entregue, pago/não pago — chega com o módulo Logística (dor nº 7 do PLANO: &quot;saber o
          que tenho no galpão que já foi produzido, que já foi pago&quot;).
        </p>
      </Card>

      <p className="text-xs text-gray-400">
        Exportação Excel/PDF das tabelas: fase futura (registrada em IDEIAS_FUTURAS.md).
      </p>
    </div>
  )
}
