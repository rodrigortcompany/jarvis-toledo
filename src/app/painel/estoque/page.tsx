// Estoque MP — PLANO 3.6 (Fase 1): saldos com mínimos e status BAIXO/OK
// (paridade print 088), custo médio × referência, movimentação manual
// (ENTRADA/AJUSTE), consumo teórico por período e histórico de movimentações.

import { redirect } from 'next/navigation'
import { db, exigirTelaDaRota, fmtData, fmtNum } from '@/lib/data'
import { Badge, Btn, Card, Input, Kpi, Label, PageHeader, Select, Tabela, Td, Th, Vazio } from '@/components/ui'
import { BtnSubmit } from '@/components/btn-submit'
import { registrarMovimentacao } from '@/app/painel/estoque/actions'
import { ORIGENS_FISCAIS, ROTULO_ORIGEM_FISCAL } from '@/domain/origem-fiscal'
import {
  custoEfetivo,
  dataURLValida,
  deltaEstoque,
  diaSP,
  fimDiaSPISO,
  inicioDiaSPISO,
  inicioMesSP,
  normalizarConsumoCalculado,
  statusEstoque,
  type TipoMovimentacao,
} from '@/app/painel/estoque/apoio'

interface MaterialRow {
  id: string
  nome: string
  categoria: string
  unidade: string
  custo_medio: number | null
  custo_referencia: number | null
  estoque_atual: number
  min_bobinas: number | null
  min_kg: number | null
  ativo: boolean
}

interface MovRow {
  id: string
  tipo: TipoMovimentacao
  qtd: number
  ref: string | null
  ts: string
  origem_fiscal: 'COM_NOTA' | 'SEM_NOTA' | null
  material: { nome: string; unidade: string } | null
  usuario: { nome: string } | null
}

const CATEGORIA_LABEL: Record<string, string> = {
  BOBINA: 'Bobina',
  ISOLANTE: 'Isolante',
  COLA: 'Cola',
  FILME: 'Filme',
  OUTRO: 'Outro',
}

const MOV_BADGE: Record<TipoMovimentacao, { label: string; v: 'verde' | 'azul' | 'amarelo' }> = {
  ENTRADA: { label: 'ENTRADA', v: 'verde' },
  CONSUMO: { label: 'CONSUMO', v: 'azul' },
  AJUSTE: { label: 'AJUSTE', v: 'amarelo' },
}

/** Quantidade sem ruído: inteiro sem casas, fração com 2. */
function fmtQtd(n: number): string {
  return fmtNum(n, Number.isInteger(n) ? 0 : 2)
}

export default async function EstoquePage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string; ok?: string; de?: string; ate?: string }>
}) {
  // try/catch obrigatório: sem ele o AcessoNegado sobe como erro e a pessoa vê
  // uma PÁGINA EM BRANCO em vez de "sem acesso" (achado testando com a vendedora).
  try {
    await exigirTelaDaRota('pcp')
  } catch {
    redirect('/sem-acesso')
  }
  const sp = await searchParams
  const de = dataURLValida(sp.de, inicioMesSP())
  const ate = dataURLValida(sp.ate, diaSP())

  const [rMateriais, rMovs, rOps, rBaixas] = await Promise.all([
    db().from('toledo_materiais').select('*').order('categoria').order('nome'),
    db()
      .from('toledo_movimentacao_estoque')
      .select(
        'id, tipo, qtd, ref, ts, origem_fiscal, material:toledo_materiais(nome, unidade), usuario:toledo_profiles(nome)',
      )
      .order('ts', { ascending: false })
      .limit(50),
    db()
      .from('toledo_ordens_producao')
      .select('id, finalizado_ts, consumo_calculado')
      .eq('status', 'FINALIZADO')
      .gte('finalizado_ts', inicioDiaSPISO(de))
      .lte('finalizado_ts', fimDiaSPISO(ate)),
    db()
      .from('toledo_movimentacao_estoque')
      .select('material_id, qtd')
      .eq('tipo', 'CONSUMO')
      // Só a baixa de PRODUÇÃO se compara com o calculado das OPs. A saída de
      // parafuso (ref SAIDA:, 15/09/2026) não tem OP e apareceria como divergência.
      .like('ref', 'OP:%')
      .gte('ts', inicioDiaSPISO(de))
      .lte('ts', fimDiaSPISO(ate)),
  ])
  if (rMateriais.error) throw new Error(`Erro ao carregar materiais: ${rMateriais.error.message}`)
  if (rMovs.error) throw new Error(`Erro ao carregar movimentações: ${rMovs.error.message}`)
  if (rOps.error) throw new Error(`Erro ao carregar OPs finalizadas: ${rOps.error.message}`)
  if (rBaixas.error) throw new Error(`Erro ao carregar baixas: ${rBaixas.error.message}`)

  const materiais = (rMateriais.data ?? []) as unknown as MaterialRow[]
  const movs = (rMovs.data ?? []) as unknown as MovRow[]
  const ativos = materiais.filter((m) => m.ativo)
  const porId = new Map(materiais.map((m) => [m.id, m]))

  // ── Consumo teórico do período: calculado (OPs FINALIZADAS) × baixado (movs CONSUMO) ──
  const calculado = new Map<string, number>()
  for (const op of rOps.data ?? []) {
    for (const c of normalizarConsumoCalculado(op.consumo_calculado)) {
      calculado.set(c.material_id, (calculado.get(c.material_id) ?? 0) + c.qtd)
    }
  }
  const baixado = new Map<string, number>()
  for (const b of rBaixas.data ?? []) {
    const id = String(b.material_id)
    baixado.set(id, (baixado.get(id) ?? 0) + Number(b.qtd))
  }
  const idsConsumo = [...new Set([...calculado.keys(), ...baixado.keys()])]
  const linhasConsumo = idsConsumo
    .map((id) => {
      const mat = porId.get(id)
      const calc = calculado.get(id) ?? 0
      const bx = baixado.get(id) ?? 0
      const custoUn = mat ? custoEfetivo(mat).valor : null
      return {
        id,
        nome: mat?.nome ?? '(material removido)',
        unidade: mat?.unidade ?? '',
        calculado: calc,
        baixado: bx,
        custo: custoUn != null ? calc * custoUn : null,
      }
    })
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
  const custoTotalPeriodo = linhasConsumo.reduce((s, l) => s + (l.custo ?? 0), 0)

  const nBaixos = ativos.filter((m) => statusEstoque(m) === 'BAIXO').length

  return (
    <div>
      <PageHeader
        titulo="Estoque MP"
        sub="Bobinas, isolantes e insumos — saldo, mínimo, status e movimentações"
        acoes={
          <a href="/painel/estoque/capacidade" className="inline-block rounded-lg bg-verde px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-verde-escuro">
            📦 Capacidade de produção
          </a>
        }
      />

      {sp.erro && (
        <div className="mb-4 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">{sp.erro}</div>
      )}
      {sp.ok && (
        <div className="mb-4 rounded-xl border border-green-300 bg-green-50 px-4 py-3 text-sm text-green-800">{sp.ok}</div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <Kpi titulo="Materiais ativos" valor={String(ativos.length)} />
        <Kpi
          titulo="Estoque baixo"
          valor={String(nBaixos)}
          sub={nBaixos > 0 ? 'abaixo do mínimo — repor' : 'tudo acima do mínimo'}
          v={nBaixos > 0 ? 'vermelho' : 'verde'}
        />
        <Kpi
          titulo="Consumo no período (R$)"
          valor={fmtNum(custoTotalPeriodo)}
          sub={`${fmtData(`${de}T12:00:00-03:00`)} a ${fmtData(`${ate}T12:00:00-03:00`)} · custo teórico`}
        />
      </div>

      {/* ── Materiais (paridade print 088) ── */}
      <h2 className="text-sm font-bold uppercase tracking-wide text-gray-500 mb-2">Materiais</h2>
      {ativos.length === 0 ? (
        <Card>
          <Vazio msg="Nenhum material cadastrado — cadastre em Cadastros → Materiais." />
        </Card>
      ) : (
        <Tabela className="mb-8">
          <thead>
            <tr>
              <Th>Material</Th>
              <Th>Categoria</Th>
              <Th className="text-right">Estoque atual</Th>
              <Th className="text-right">Mínimo</Th>
              <Th>Status</Th>
              <Th className="text-right">Custo médio (R$)</Th>
              <Th className="text-right">Custo ref. (R$)</Th>
            </tr>
          </thead>
          <tbody>
            {ativos.map((m) => {
              const st = statusEstoque(m)
              const custo = custoEfetivo(m)
              return (
                <tr key={m.id}>
                  <Td className="font-medium">{m.nome}</Td>
                  <Td>{CATEGORIA_LABEL[m.categoria] ?? m.categoria}</Td>
                  <Td className="text-right whitespace-nowrap">
                    {fmtQtd(Number(m.estoque_atual))} <span className="text-gray-400">{m.unidade}</span>
                  </Td>
                  <Td className="text-right whitespace-nowrap text-gray-500">
                    {m.min_kg != null
                      ? `${fmtQtd(Number(m.min_kg))} kg`
                      : m.min_bobinas != null
                        ? `${fmtQtd(Number(m.min_bobinas))} bobinas`
                        : '—'}
                  </Td>
                  <Td>
                    {st === 'BAIXO' && <Badge v="vermelho">BAIXO</Badge>}
                    {st === 'OK' && <Badge v="verde">OK</Badge>}
                    {st === 'SEM_MINIMO' && <Badge v="cinza">SEM MÍNIMO</Badge>}
                  </Td>
                  <Td className="text-right">{m.custo_medio != null ? fmtNum(Number(m.custo_medio)) : '—'}</Td>
                  <Td className="text-right whitespace-nowrap">
                    {m.custo_referencia != null ? fmtNum(Number(m.custo_referencia)) : '—'}{' '}
                    {custo.origem === 'REFERENCIA' && custo.valor != null && (
                      <Badge v="amarelo" className="ml-1">
                        EM USO
                      </Badge>
                    )}
                  </Td>
                </tr>
              )
            })}
          </tbody>
        </Tabela>
      )}

      {/* ── Movimentação manual ── */}
      <Card className="p-5 mb-8">
        <h2 className="text-sm font-bold uppercase tracking-wide text-gray-500 mb-3">Movimentação manual</h2>
        <form action={registrarMovimentacao} className="grid grid-cols-1 md:grid-cols-7 gap-3 items-end">
          <label className="md:col-span-2 block">
            <Label>Material</Label>
            <Select name="material_id" required defaultValue="">
              <option value="" disabled>
                Escolha o material…
              </option>
              {ativos.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nome} ({m.unidade})
                </option>
              ))}
            </Select>
          </label>
          <label className="block">
            <Label>Tipo</Label>
            <Select name="tipo" defaultValue="ENTRADA">
              <option value="ENTRADA">ENTRADA</option>
              <option value="AJUSTE">AJUSTE (±)</option>
            </Select>
          </label>
          <label className="block">
            <Label>Quantidade</Label>
            <Input name="qtd" inputMode="decimal" placeholder="ex.: 5000" required />
          </label>
          <label className="block">
            <Label>Custo unit. (R$)</Label>
            <Input name="custo_unitario" inputMode="decimal" placeholder="só ENTRADA" />
          </label>
          <label className="block">
            <Label>Origem fiscal</Label>
            <Select name="origem_fiscal" defaultValue="">
              <option value="" disabled>
                Obrigatório em ENTRADA…
              </option>
              {ORIGENS_FISCAIS.map((o) => (
                <option key={o} value={o}>
                  {ROTULO_ORIGEM_FISCAL[o]}
                </option>
              ))}
            </Select>
          </label>
          <label className="block">
            <Label>Ref (NF / motivo)</Label>
            <Input name="ref" placeholder="NF 1234 / recontagem" />
          </label>
          <div className="md:col-span-7 flex items-center justify-between gap-4 flex-wrap">
            <p className="text-xs text-gray-500">
              ENTRADA soma no saldo (custo unitário recalcula o custo médio) e exige a origem fiscal — com nota ou
              sem nota, para separar os dois estoques do DRE. AJUSTE aplica a diferença — negativo reduz — e exige
              motivo. A baixa por produção (CONSUMO) é automática quando a OP finaliza no Kanban.
            </p>
            {/* Trava no pending: o saldo é ler-somar-gravar, então dois cliques
                inseriam duas movimentações e gravavam o MESMO saldo final —
                Estoque dizia 600 e Produção interna (que soma as movimentações)
                dizia 700, e é ela que decide a compra de bobina. */}
            <BtnSubmit pendingText="Lançando…">Lançar movimentação</BtnSubmit>
          </div>
        </form>
      </Card>

      {/* ── Consumo teórico por período ── */}
      <Card className="p-5 mb-8">
        <div className="flex items-end justify-between gap-4 flex-wrap mb-4">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wide text-gray-500">Consumo teórico por período</h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Soma do consumo calculado das OPs FINALIZADAS × baixa efetiva no estoque (movimentações CONSUMO).
            </p>
          </div>
          <form method="get" action="/painel/estoque" className="flex items-end gap-2">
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
        {linhasConsumo.length === 0 ? (
          <Vazio msg="Nenhuma OP finalizada no período — sem consumo para mostrar." />
        ) : (
          <Tabela>
            <thead>
              <tr>
                <Th>Material</Th>
                <Th className="text-right">Consumo calculado</Th>
                <Th className="text-right">Baixado no estoque</Th>
                <Th className="text-right">Diferença</Th>
                <Th className="text-right">Custo estimado (R$)</Th>
              </tr>
            </thead>
            <tbody>
              {linhasConsumo.map((l) => {
                const dif = l.calculado - l.baixado
                return (
                  <tr key={l.id}>
                    <Td className="font-medium">{l.nome}</Td>
                    <Td className="text-right whitespace-nowrap">
                      {fmtQtd(l.calculado)} <span className="text-gray-400">{l.unidade}</span>
                    </Td>
                    <Td className="text-right whitespace-nowrap">
                      {fmtQtd(l.baixado)} <span className="text-gray-400">{l.unidade}</span>
                    </Td>
                    <Td className="text-right">
                      {Math.abs(dif) < 0.005 ? (
                        <span className="text-gray-400">—</span>
                      ) : (
                        <Badge v="amarelo">{fmtQtd(dif)}</Badge>
                      )}
                    </Td>
                    <Td className="text-right">{l.custo != null ? fmtNum(l.custo) : '—'}</Td>
                  </tr>
                )
              })}
              <tr>
                <Td className="font-bold">TOTAL</Td>
                <Td />
                <Td />
                <Td />
                <Td className="text-right font-bold">{fmtNum(custoTotalPeriodo)}</Td>
              </tr>
            </tbody>
          </Tabela>
        )}
      </Card>

      {/* ── Histórico ── */}
      <h2 className="text-sm font-bold uppercase tracking-wide text-gray-500 mb-2">
        Histórico de movimentações <span className="normal-case font-normal text-gray-400">(últimas 50)</span>
      </h2>
      {movs.length === 0 ? (
        <Card>
          <Vazio msg="Nenhuma movimentação lançada ainda." />
        </Card>
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Data</Th>
              <Th>Material</Th>
              <Th>Tipo</Th>
              <Th className="text-right">Qtd</Th>
              <Th>Origem fiscal</Th>
              <Th>Ref</Th>
              <Th>Usuário</Th>
            </tr>
          </thead>
          <tbody>
            {movs.map((mv) => {
              const d = deltaEstoque(mv.tipo, Number(mv.qtd))
              const b = MOV_BADGE[mv.tipo]
              return (
                <tr key={mv.id}>
                  <Td className="whitespace-nowrap">{fmtData(mv.ts, true)}</Td>
                  <Td className="font-medium">{mv.material?.nome ?? '—'}</Td>
                  <Td>
                    <Badge v={b.v}>{b.label}</Badge>
                  </Td>
                  <Td className={`text-right whitespace-nowrap ${d < 0 ? 'text-red-700' : 'text-green-700'}`}>
                    {d > 0 ? '+' : ''}
                    {fmtQtd(d)} <span className="text-gray-400">{mv.material?.unidade ?? ''}</span>
                  </Td>
                  <Td className="text-gray-500">
                    {mv.origem_fiscal ? ROTULO_ORIGEM_FISCAL[mv.origem_fiscal] : '—'}
                  </Td>
                  <Td className="text-gray-500">{mv.ref ?? '—'}</Td>
                  <Td className="text-gray-500">{mv.usuario?.nome ?? '—'}</Td>
                </tr>
              )
            })}
          </tbody>
        </Tabela>
      )}
    </div>
  )
}
